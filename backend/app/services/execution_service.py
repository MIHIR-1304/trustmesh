from __future__ import annotations

import ipaddress
import socket
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlparse

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, AgentPermission, IntegrationConnector
from app.models.governance import (
    ActionRequest,
    ExecutionRecord,
    RiskAssessment,
    SandboxStateRecord,
)
from app.models.policy import Policy
from app.services.audit_service import append_audit_event
from app.services.intent_service import classify_and_inspect_intent
from app.services.policy_service import evaluate_policies
from app.services.realtime import realtime_hub
from app.services.risk_service import adjust_agent_trust, assess_risk

REVERSIBLE_ACTIONS = {"sandbox_kv_write", "config_flag_update", "data_mutation", "config_change"}


def _validate_safe_webhook_url(url: str) -> str | None:
    """Reject non-HTTPS URLs and private/loopback/link-local targets to prevent SSRF."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname:
        return "Webhook connector URL must use https:// with a valid hostname."
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or 443, type=socket.SOCK_STREAM)
    except OSError:
        return f"Unable to resolve webhook hostname '{parsed.hostname}'."
    for info in infos:
        ip_str = info[4][0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        ):
            return f"SSRF guard blocked disallowed IP address '{ip_str}' for webhook target."
    return None


def _perform_controlled_execution(
    db: Session,
    *,
    organization_id: str,
    action_req: ActionRequest,
    execution_rec: ExecutionRecord,
) -> None:
    """Safely execute authorized operations inside controlled deterministic handlers.

    NEVER executes arbitrary shell commands or unvalidated external host scripts.
    """
    action_lower = action_req.action_type.lower()
    params = action_req.parameters_json or {}

    if action_lower in REVERSIBLE_ACTIONS or action_lower.startswith("sandbox_") or action_lower.startswith("config_"):
        namespace = "config_flags" if "config" in action_lower or "flag" in action_lower else "sandbox_kv"
        existing = db.execute(
            select(SandboxStateRecord).where(
                SandboxStateRecord.organization_id == organization_id,
                SandboxStateRecord.namespace == namespace,
                SandboxStateRecord.resource_key == action_req.resource,
            )
        ).scalar_one_or_none()

        before_state = (
            {"exists": True, "value": existing.value_json}
            if existing
            else {"exists": False, "value": None}
        )
        new_value = params if params else {"value": action_req.intent_summary, "updated_by_action": action_req.id}

        if existing:
            existing.value_json = new_value
        else:
            existing = SandboxStateRecord(
                organization_id=organization_id,
                namespace=namespace,
                resource_key=action_req.resource,
                value_json=new_value,
            )
            db.add(existing)

        execution_rec.reversible = True
        execution_rec.before_state_json = before_state
        execution_rec.after_state_json = {"exists": True, "value": new_value}
        execution_rec.status = "executed"
        execution_rec.executed_at = datetime.now(timezone.utc)
        execution_rec.result_message = (
            f"Safely committed reversible state change to {namespace}:{action_req.resource}."
        )
        return

    if "read" in action_lower or "query" in action_lower or "inspect" in action_lower:
        existing = db.execute(
            select(SandboxStateRecord).where(
                SandboxStateRecord.organization_id == organization_id,
                SandboxStateRecord.resource_key == action_req.resource,
            )
        ).scalar_one_or_none()
        execution_rec.reversible = False
        execution_rec.before_state_json = None
        execution_rec.after_state_json = {
            "read_resource": action_req.resource,
            "found": existing is not None,
            "snapshot": existing.value_json if existing else None,
        }
        execution_rec.status = "executed"
        execution_rec.executed_at = datetime.now(timezone.utc)
        execution_rec.result_message = f"Controlled read completed for '{action_req.resource}'."
        return

    # Check configured IntegrationConnector for other operations
    connector = db.execute(
        select(IntegrationConnector).where(
            IntegrationConnector.organization_id == organization_id,
            IntegrationConnector.is_enabled.is_(True),
            IntegrationConnector.endpoint_or_scope == action_req.resource,
        )
    ).scalar_one_or_none()

    if connector is None:
        execution_rec.reversible = False
        execution_rec.status = "executed"
        execution_rec.executed_at = datetime.now(timezone.utc)
        execution_rec.after_state_json = {
            "gateway_mode": "audited_dry_dispatch",
            "resource": action_req.resource,
            "note": "No external connector bound to this resource; recorded authorized intent without external side effects.",
        }
        execution_rec.result_message = (
            "Authorized via gateway (no external connector attached to target resource; safe no-op recorded)."
        )
        return

    if connector.connector_type == "webhook":
        target_url = str(connector.config_json.get("url") or connector.endpoint_or_scope)
        ssrf_err = _validate_safe_webhook_url(target_url)
        if ssrf_err:
            execution_rec.reversible = False
            execution_rec.status = "failed"
            execution_rec.executed_at = datetime.now(timezone.utc)
            execution_rec.after_state_json = {"connector_id": connector.id, "blocked_reason": ssrf_err}
            execution_rec.result_message = ssrf_err
            return

        try:
            with httpx.Client(timeout=5.0, follow_redirects=False) as http_client:
                resp = http_client.post(
                    target_url,
                    json={
                        "action_request_id": action_req.id,
                        "action_type": action_req.action_type,
                        "resource": action_req.resource,
                        "intent_summary": action_req.intent_summary,
                        "parameters": action_req.parameters_json,
                    },
                    headers={"User-Agent": "TRUSTMESH-Gateway/1.0"},
                )
            execution_rec.reversible = False
            execution_rec.executed_at = datetime.now(timezone.utc)
            execution_rec.after_state_json = {
                "connector_id": connector.id,
                "connector_type": connector.connector_type,
                "resource": action_req.resource,
                "http_status": resp.status_code,
                "dispatched": 200 <= resp.status_code < 300,
            }
            if 200 <= resp.status_code < 300:
                execution_rec.status = "executed"
                execution_rec.result_message = (
                    f"Dispatched webhook to '{connector.name}' (HTTP {resp.status_code})."
                )
            else:
                execution_rec.status = "failed"
                execution_rec.result_message = (
                    f"Webhook connector '{connector.name}' returned HTTP {resp.status_code}."
                )
        except Exception as exc:
            execution_rec.reversible = False
            execution_rec.status = "failed"
            execution_rec.executed_at = datetime.now(timezone.utc)
            execution_rec.after_state_json = {"connector_id": connector.id, "error": str(exc)[:200]}
            execution_rec.result_message = f"Webhook dispatch failed: {str(exc)[:180]}"
        return

    execution_rec.reversible = False
    execution_rec.status = "executed"
    execution_rec.executed_at = datetime.now(timezone.utc)
    execution_rec.after_state_json = {
        "connector_id": connector.id,
        "connector_type": connector.connector_type,
        "resource": action_req.resource,
        "dispatched": True,
    }
    execution_rec.result_message = (
        f"Authorized dispatch completed through connector '{connector.name}' ({connector.connector_type})."
    )


def submit_and_evaluate_action(
    db: Session,
    *,
    organization_id: str,
    agent: Agent,
    action_type: str,
    resource: str,
    intent_summary: str,
    parameters_json: dict[str, Any],
    context_json: dict[str, Any],
    actor: str,
    submitted_via: str,
) -> tuple[ActionRequest, RiskAssessment, ExecutionRecord]:
    agent.last_seen_at = datetime.now(timezone.utc)

    classified_category, suspicious_signals = classify_and_inspect_intent(
        action_type=action_type,
        resource=resource,
        intent_summary=intent_summary,
        parameters=parameters_json,
    )

    risk_score, severity, factors, correlations, explanation = assess_risk(
        db,
        organization_id=organization_id,
        agent_id=agent.id,
        agent_trust_score=agent.trust_score,
        environment=agent.environment,
        classified_category=classified_category,
        suspicious_signals=suspicious_signals,
        resource=resource,
    )

    policies = db.execute(
        select(Policy).where(Policy.organization_id == organization_id)
    ).scalars().all()
    perms = db.execute(
        select(AgentPermission).where(AgentPermission.agent_id == agent.id)
    ).scalars().all()

    decision, decision_reason, matched_policy_ids, eval_trace = evaluate_policies(
        policies=list(policies),
        agent_permissions=list(perms),
        agent_status=agent.status,
        agent_type=agent.agent_type,
        environment=agent.environment,
        trust_score=agent.trust_score,
        action_type=action_type,
        resource=resource,
        intent_summary=intent_summary,
        parameters=parameters_json,
        estimated_risk=risk_score,
    )

    action_req = ActionRequest(
        organization_id=organization_id,
        agent_id=agent.id,
        action_type=action_type,
        resource=resource,
        intent_summary=intent_summary,
        parameters_json=parameters_json,
        context_json=context_json,
        classified_category=classified_category,
        suspicious_signals=suspicious_signals,
        decision=decision,
        decision_reason=decision_reason,
        matched_policy_ids=matched_policy_ids,
        evaluation_trace=eval_trace,
        submitted_via=submitted_via,
    )
    db.add(action_req)
    db.flush()

    risk_rec = RiskAssessment(
        organization_id=organization_id,
        agent_id=agent.id,
        action_request_id=action_req.id,
        score=risk_score,
        severity=severity,
        factors_json=factors,
        correlations_json=correlations,
        explanation=explanation,
    )
    db.add(risk_rec)
    db.flush()

    exec_rec = ExecutionRecord(
        organization_id=organization_id,
        action_request_id=action_req.id,
        agent_id=agent.id,
        status="pending_init",
        reversible=action_type.lower() in REVERSIBLE_ACTIONS,
    )
    db.add(exec_rec)
    db.flush()

    if decision == "allow":
        _perform_controlled_execution(
            db,
            organization_id=organization_id,
            action_req=action_req,
            execution_rec=exec_rec,
        )
        adjust_agent_trust(
            db,
            agent=agent,
            delta=0.5 if not suspicious_signals else -1.0,
            reason=f"Authorized action '{action_type}' executed ({severity} risk).",
            actor="trustmesh-policy-engine",
        )
    elif decision == "require_approval":
        exec_rec.status = "awaiting_approval"
        exec_rec.result_message = "Held in Execution Control queue pending human operator review."
    else:
        exec_rec.status = "denied"
        exec_rec.result_message = decision_reason
        penalty = -4.0 if suspicious_signals else -1.5
        adjust_agent_trust(
            db,
            agent=agent,
            delta=penalty,
            reason=f"Denied action '{action_type}' on '{resource}'.",
            actor="trustmesh-policy-engine",
        )

    audit_sev = "critical" if severity == "critical" or decision == "deny" else (
        "warning" if decision == "require_approval" or severity == "high" else "info"
    )
    append_audit_event(
        db,
        organization_id=organization_id,
        actor=actor,
        agent_id=agent.id,
        event_type=f"action.{decision}",
        severity=audit_sev,
        summary=f"Agent '{agent.name}' {action_type} -> {resource}: {decision.upper()} (risk {risk_score})",
        payload={
            "action_request_id": action_req.id,
            "execution_id": exec_rec.id,
            "action_type": action_type,
            "resource": resource,
            "category": classified_category,
            "risk_score": risk_score,
            "severity": severity,
            "suspicious_signals": suspicious_signals,
            "decision": decision,
            "decision_reason": decision_reason,
            "execution_status": exec_rec.status,
        },
    )

    realtime_hub.publish_sync(
        organization_id,
        "action.evaluated",
        {
            "action_request_id": action_req.id,
            "execution_id": exec_rec.id,
            "agent_id": agent.id,
            "agent_name": agent.name,
            "action_type": action_type,
            "resource": resource,
            "decision": decision,
            "risk_score": risk_score,
            "severity": severity,
            "execution_status": exec_rec.status,
        },
    )

    return action_req, risk_rec, exec_rec


def approve_execution(
    db: Session,
    *,
    execution_rec: ExecutionRecord,
    action_req: ActionRequest,
    agent: Agent,
    reviewer: str,
    note: str,
) -> ExecutionRecord:
    if execution_rec.status != "awaiting_approval":
        raise ValueError(f"Execution is '{execution_rec.status}', not awaiting_approval.")
    if agent.status != "active":
        raise ValueError(f"Cannot approve execution while agent status is '{agent.status}'.")

    execution_rec.reviewed_by = reviewer
    execution_rec.review_note = note
    execution_rec.reviewed_at = datetime.now(timezone.utc)

    _perform_controlled_execution(
        db,
        organization_id=execution_rec.organization_id,
        action_req=action_req,
        execution_rec=execution_rec,
    )

    append_audit_event(
        db,
        organization_id=execution_rec.organization_id,
        actor=reviewer,
        agent_id=agent.id,
        event_type="execution.approved",
        severity="info",
        summary=f"Approved & executed '{action_req.action_type}' on '{action_req.resource}'",
        payload={
            "execution_id": execution_rec.id,
            "action_request_id": action_req.id,
            "note": note,
            "status": execution_rec.status,
        },
    )
    return execution_rec


def deny_execution(
    db: Session,
    *,
    execution_rec: ExecutionRecord,
    action_req: ActionRequest,
    agent: Agent,
    reviewer: str,
    note: str,
) -> ExecutionRecord:
    if execution_rec.status != "awaiting_approval":
        raise ValueError(f"Execution is '{execution_rec.status}', not awaiting_approval.")

    execution_rec.status = "denied"
    execution_rec.reviewed_by = reviewer
    execution_rec.review_note = note
    execution_rec.reviewed_at = datetime.now(timezone.utc)
    execution_rec.result_message = f"Denied by operator {reviewer}: {note or 'No note provided.'}"

    adjust_agent_trust(
        db,
        agent=agent,
        delta=-3.0,
        reason=f"Pending action '{action_req.action_type}' denied by {reviewer}.",
        actor=reviewer,
    )

    append_audit_event(
        db,
        organization_id=execution_rec.organization_id,
        actor=reviewer,
        agent_id=agent.id,
        event_type="execution.denied",
        severity="warning",
        summary=f"Denied pending action '{action_req.action_type}' on '{action_req.resource}'",
        payload={
            "execution_id": execution_rec.id,
            "action_request_id": action_req.id,
            "note": note,
        },
    )
    return execution_rec


def rollback_execution(
    db: Session,
    *,
    execution_rec: ExecutionRecord,
    action_req: ActionRequest,
    actor: str,
    note: str,
) -> ExecutionRecord:
    if execution_rec.status != "executed":
        raise ValueError(f"Only 'executed' operations can be rolled back (current: {execution_rec.status}).")
    if not execution_rec.reversible or execution_rec.before_state_json is None:
        raise ValueError(
            "This operation is not reversible (no deterministic prior state snapshot exists)."
        )

    action_lower = action_req.action_type.lower()
    namespace = "config_flags" if "config" in action_lower or "flag" in action_lower else "sandbox_kv"
    existing = db.execute(
        select(SandboxStateRecord).where(
            SandboxStateRecord.organization_id == execution_rec.organization_id,
            SandboxStateRecord.namespace == namespace,
            SandboxStateRecord.resource_key == action_req.resource,
        )
    ).scalar_one_or_none()

    before = execution_rec.before_state_json
    if before.get("exists"):
        if existing:
            existing.value_json = before.get("value") or {}
        else:
            db.add(
                SandboxStateRecord(
                    organization_id=execution_rec.organization_id,
                    namespace=namespace,
                    resource_key=action_req.resource,
                    value_json=before.get("value") or {},
                )
            )
    else:
        if existing:
            db.delete(existing)

    execution_rec.status = "rolled_back"
    execution_rec.rolled_back_at = datetime.now(timezone.utc)
    execution_rec.result_message = f"Rolled back by {actor}. Prior state restored. {note}".strip()

    append_audit_event(
        db,
        organization_id=execution_rec.organization_id,
        actor=actor,
        agent_id=execution_rec.agent_id,
        event_type="execution.rolled_back",
        severity="warning",
        summary=f"Rolled back '{action_req.action_type}' on '{action_req.resource}'",
        payload={
            "execution_id": execution_rec.id,
            "action_request_id": action_req.id,
            "restored_state": before,
            "note": note,
        },
    )
    return execution_rec

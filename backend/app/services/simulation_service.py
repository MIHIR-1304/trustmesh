from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, AgentPermission
from app.models.governance import SimulationRun
from app.models.policy import Policy
from app.services.audit_service import append_audit_event
from app.services.intent_service import classify_and_inspect_intent
from app.services.policy_service import detect_policy_conflicts, evaluate_policies
from app.services.risk_service import assess_risk


def _build_virtual_policy(org_id: str, raw: dict[str, Any], idx: int) -> Policy:
    return Policy(
        id=raw.get("id") or f"sim-override-{idx}",
        organization_id=org_id,
        name=raw.get("name") or f"Simulated Rule #{idx + 1}",
        description=raw.get("description") or "In-memory simulation override",
        effect=raw.get("effect", "deny"),
        priority=int(raw.get("priority", 50)),
        enabled=bool(raw.get("enabled", True)),
        version=1,
        agent_roles=list(raw.get("agent_roles") or []),
        environments=list(raw.get("environments") or []),
        actions=list(raw.get("actions") or ["*"]),
        resource_patterns=list(raw.get("resource_patterns") or ["*"]),
        conditions=dict(raw.get("conditions") or {}),
        created_by="simulation-lab",
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )


def run_isolated_simulation(
    db: Session,
    *,
    organization_id: str,
    scenario_id: str | None,
    agent: Agent | None,
    hypothetical_agent: dict[str, Any],
    action_type: str,
    resource: str,
    intent_summary: str,
    parameters_json: dict[str, Any],
    policy_overrides_json: list[dict[str, Any]],
    actor: str,
) -> SimulationRun:
    """Execute a strictly isolated policy & risk simulation.

    NEVER touches ExecutionRecord, SandboxStateRecord, or production connectors.
    """
    agent_status = (
        agent.status if agent else hypothetical_agent.get("status", "active")
    )
    agent_type = (
        agent.agent_type if agent else hypothetical_agent.get("agent_type", "autonomous_worker")
    )
    environment = (
        agent.environment if agent else hypothetical_agent.get("environment", "production")
    )
    trust_score = (
        float(agent.trust_score)
        if agent
        else float(hypothetical_agent.get("trust_score", 75.0))
    )

    category, suspicious_signals = classify_and_inspect_intent(
        action_type=action_type,
        resource=resource,
        intent_summary=intent_summary,
        parameters=parameters_json,
    )

    baseline_risk, baseline_sev, baseline_factors, _, _ = assess_risk(
        None,  # Pure isolated assessment without mutating DB
        organization_id=organization_id,
        agent_id=agent.id if agent else None,
        agent_trust_score=trust_score,
        environment=environment,
        classified_category=category,
        suspicious_signals=suspicious_signals,
        resource=resource,
    )

    org_policies = list(
        db.execute(select(Policy).where(Policy.organization_id == organization_id)).scalars().all()
    )
    perms = (
        list(
            db.execute(
                select(AgentPermission).where(AgentPermission.agent_id == agent.id)
            ).scalars().all()
        )
        if agent
        else []
    )

    base_decision, base_reason, _, base_trace = evaluate_policies(
        policies=org_policies,
        agent_permissions=perms,
        agent_status=agent_status,
        agent_type=agent_type,
        environment=environment,
        trust_score=trust_score,
        action_type=action_type,
        resource=resource,
        intent_summary=intent_summary,
        parameters=parameters_json,
        estimated_risk=baseline_risk,
    )

    # Apply overrides purely in memory
    simulated_policies: list[Policy] = []
    override_by_id = {ov["id"]: ov for ov in policy_overrides_json if ov.get("id")}
    for p in org_policies:
        if p.id in override_by_id:
            ov = override_by_id[p.id]
            simulated_policies.append(_build_virtual_policy(organization_id, {**ov, "id": p.id}, 0))
        else:
            simulated_policies.append(p)

    new_overrides = [ov for ov in policy_overrides_json if not ov.get("id")]
    for idx, ov in enumerate(new_overrides):
        simulated_policies.append(_build_virtual_policy(organization_id, ov, idx))

    sim_decision, sim_reason, _, sim_trace = evaluate_policies(
        policies=simulated_policies,
        agent_permissions=perms,
        agent_status=agent_status,
        agent_type=agent_type,
        environment=environment,
        trust_score=trust_score,
        action_type=action_type,
        resource=resource,
        intent_summary=intent_summary,
        parameters=parameters_json,
        estimated_risk=baseline_risk,
    )

    conflicts = [c.model_dump() for c in detect_policy_conflicts(simulated_policies)]

    delta_msg = (
        f"Outcome unchanged ({base_decision.upper()})"
        if base_decision == sim_decision
        else f"Decision shifted: {base_decision.upper()} -> {sim_decision.upper()}"
    )
    impact_summary = (
        f"[ISOLATED SIMULATION] {delta_msg}. Risk: {baseline_risk}/100 ({baseline_sev}). "
        f"Baseline: {base_reason} | Simulated: {sim_reason}"
    )

    execution_trace = [
        {"phase": "intent_classification", "category": category, "signals": suspicious_signals},
        {"phase": "risk_evaluation", "score": baseline_risk, "severity": baseline_sev, "factors": baseline_factors},
        {"phase": "baseline_policy_eval", "decision": base_decision, "steps": base_trace},
        {"phase": "simulated_policy_eval", "decision": sim_decision, "steps": sim_trace},
        {"phase": "isolation_guard", "production_side_effects": False, "connectors_invoked": 0},
    ]

    run = SimulationRun(
        organization_id=organization_id,
        scenario_id=scenario_id,
        baseline_decision=base_decision,
        simulated_decision=sim_decision,
        baseline_risk_score=baseline_risk,
        simulated_risk_score=baseline_risk,
        conflicts_detected=conflicts,
        impact_summary=impact_summary,
        execution_trace=execution_trace,
        isolated_environment=True,
        created_by=actor,
    )
    db.add(run)
    db.flush()

    append_audit_event(
        db,
        organization_id=organization_id,
        actor=actor,
        agent_id=agent.id if agent else None,
        event_type="simulation.executed",
        severity="info",
        summary=f"Isolated simulation '{action_type}' on '{resource}': {base_decision} -> {sim_decision}",
        payload={
            "simulation_run_id": run.id,
            "scenario_id": scenario_id,
            "baseline_decision": base_decision,
            "simulated_decision": sim_decision,
            "conflicts_count": len(conflicts),
            "isolated_environment": True,
        },
    )

    return run

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_session_and_user, require_roles
from app.core.database import get_db
from app.models.agent import Agent, AgentPermission
from app.models.auth import Organization, User, UserSession
from app.models.policy import Policy, PolicyVersion
from app.schemas.policy import (
    PolicyConflictOut,
    PolicyCreate,
    PolicyOut,
    PolicyUpdate,
    PolicyValidateRequest,
    PolicyVersionOut,
)
from app.services.audit_service import append_audit_event
from app.services.intent_service import classify_and_inspect_intent
from app.services.policy_service import (
    detect_policy_conflicts,
    evaluate_policies,
    snapshot_policy,
)
from app.services.risk_service import assess_risk

router = APIRouter(prefix="/policies", tags=["Policies"])


@router.get("", response_model=list[PolicyOut])
def list_policies(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    rows = db.execute(
        select(Policy)
        .where(Policy.organization_id == org.id)
        .order_by(Policy.priority.asc(), Policy.created_at.desc())
    ).scalars().all()
    return [PolicyOut.model_validate(r) for r in rows]


@router.post("", response_model=PolicyOut, status_code=status.HTTP_201_CREATED)
def create_policy(
    payload: PolicyCreate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    policy = Policy(
        organization_id=org.id,
        name=payload.name.strip(),
        description=payload.description,
        effect=payload.effect,
        priority=payload.priority,
        enabled=payload.enabled,
        version=1,
        agent_roles=payload.agent_roles,
        environments=payload.environments,
        actions=payload.actions,
        resource_patterns=payload.resource_patterns,
        conditions=payload.conditions.model_dump(exclude_none=True),
        created_by=user.email,
    )
    db.add(policy)
    db.flush()

    db.add(
        PolicyVersion(
            policy_id=policy.id,
            version_number=1,
            snapshot_json=snapshot_policy(policy),
            change_summary=payload.change_summary,
            changed_by=user.email,
        )
    )

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="policy.created",
        severity="info",
        summary=f"Created policy '{policy.name}' ({policy.effect}, priority {policy.priority})",
        payload={"policy_id": policy.id, "effect": policy.effect, "priority": policy.priority},
    )
    db.commit()
    db.refresh(policy)
    return PolicyOut.model_validate(policy)


@router.get("/conflicts", response_model=list[PolicyConflictOut])
def get_policy_conflicts(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    rows = db.execute(select(Policy).where(Policy.organization_id == org.id)).scalars().all()
    return detect_policy_conflicts(list(rows))


@router.post("/validate")
def validate_policy_decision(
    payload: PolicyValidateRequest,
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    policies = list(
        db.execute(select(Policy).where(Policy.organization_id == org.id)).scalars().all()
    )
    perms: list[AgentPermission] = []
    agent_status = "active"
    agent_type = payload.agent_type
    env = payload.environment
    trust = payload.trust_score

    if payload.agent_id:
        agent = db.execute(
            select(Agent).where(Agent.id == payload.agent_id, Agent.organization_id == org.id)
        ).scalar_one_or_none()
        if agent is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
        agent_status = agent.status
        agent_type = agent.agent_type
        env = agent.environment
        trust = agent.trust_score
        perms = list(
            db.execute(
                select(AgentPermission).where(AgentPermission.agent_id == agent.id)
            ).scalars().all()
        )

    cat, signals = classify_and_inspect_intent(
        action_type=payload.action_type,
        resource=payload.resource,
        intent_summary=payload.intent_summary,
        parameters=payload.parameters_json,
    )
    risk_score, severity, factors, _, explanation = assess_risk(
        None,
        organization_id=org.id,
        agent_id=payload.agent_id,
        agent_trust_score=trust,
        environment=env,
        classified_category=cat,
        suspicious_signals=signals,
        resource=payload.resource,
    )
    decision, reason, matched_ids, trace = evaluate_policies(
        policies=policies,
        agent_permissions=perms,
        agent_status=agent_status,
        agent_type=agent_type,
        environment=env,
        trust_score=trust,
        action_type=payload.action_type,
        resource=payload.resource,
        intent_summary=payload.intent_summary,
        parameters=payload.parameters_json,
        estimated_risk=risk_score,
    )
    return {
        "decision": decision,
        "reason": reason,
        "classified_category": cat,
        "suspicious_signals": signals,
        "risk_score": risk_score,
        "risk_severity": severity,
        "risk_factors": factors,
        "risk_explanation": explanation,
        "matched_policy_ids": matched_ids,
        "evaluation_trace": trace,
    }


@router.patch("/{policy_id}", response_model=PolicyOut)
def update_policy(
    policy_id: str,
    payload: PolicyUpdate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    policy = db.execute(
        select(Policy).where(Policy.id == policy_id, Policy.organization_id == org.id)
    ).scalar_one_or_none()
    if policy is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found.")

    updates = payload.model_dump(exclude_none=True, exclude={"change_summary"})
    if "conditions" in updates and payload.conditions is not None:
        updates["conditions"] = payload.conditions.model_dump(exclude_none=True)
    for k, v in updates.items():
        setattr(policy, k, v)
    policy.version += 1

    db.add(
        PolicyVersion(
            policy_id=policy.id,
            version_number=policy.version,
            snapshot_json=snapshot_policy(policy),
            change_summary=payload.change_summary,
            changed_by=user.email,
        )
    )

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="policy.updated",
        severity="info",
        summary=f"Updated policy '{policy.name}' to v{policy.version}",
        payload={"policy_id": policy.id, "version": policy.version, "summary": payload.change_summary},
    )
    db.commit()
    db.refresh(policy)
    return PolicyOut.model_validate(policy)


@router.delete("/{policy_id}")
def delete_policy(
    policy_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    policy = db.execute(
        select(Policy).where(Policy.id == policy_id, Policy.organization_id == org.id)
    ).scalar_one_or_none()
    if policy is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found.")
    name = policy.name
    db.delete(policy)
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="policy.deleted",
        severity="warning",
        summary=f"Deleted policy '{name}'",
        payload={"policy_id": policy_id, "name": name},
    )
    db.commit()
    return {"status": "deleted", "policy_id": policy_id}


@router.get("/{policy_id}/versions", response_model=list[PolicyVersionOut])
def list_policy_versions(
    policy_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    policy = db.execute(
        select(Policy).where(Policy.id == policy_id, Policy.organization_id == org.id)
    ).scalar_one_or_none()
    if policy is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found.")
    rows = db.execute(
        select(PolicyVersion)
        .where(PolicyVersion.policy_id == policy.id)
        .order_by(PolicyVersion.version_number.desc())
    ).scalars().all()
    return [PolicyVersionOut.model_validate(r) for r in rows]

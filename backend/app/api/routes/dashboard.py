from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_session_and_user
from app.core.database import get_db
from app.models.agent import Agent, IntegrationConnector
from app.models.auth import Organization, User, UserSession
from app.models.governance import (
    ActionRequest,
    AuditEvent,
    ExecutionRecord,
    RiskAssessment,
)
from app.models.policy import Policy

router = APIRouter(prefix="/dashboard", tags=["Command Center"])


@router.get("/overview")
def get_dashboard_overview(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    now = datetime.now(timezone.utc)

    agents = db.execute(select(Agent).where(Agent.organization_id == org.id)).scalars().all()
    policies = db.execute(select(Policy).where(Policy.organization_id == org.id)).scalars().all()
    connectors = db.execute(
        select(IntegrationConnector).where(IntegrationConnector.organization_id == org.id)
    ).scalars().all()
    actions = db.execute(
        select(ActionRequest)
        .where(ActionRequest.organization_id == org.id)
        .order_by(ActionRequest.created_at.desc())
    ).scalars().all()
    risks = db.execute(
        select(RiskAssessment).where(RiskAssessment.organization_id == org.id)
    ).scalars().all()
    executions = db.execute(
        select(ExecutionRecord).where(ExecutionRecord.organization_id == org.id)
    ).scalars().all()

    active_sessions = db.execute(
        select(func.count(UserSession.id))
        .join(User, User.id == UserSession.user_id)
        .where(
            User.organization_id == org.id,
            UserSession.revoked.is_(False),
            UserSession.expires_at > now,
        )
    ).scalar_one()

    critical_audit_count = db.execute(
        select(func.count(AuditEvent.id)).where(
            AuditEvent.organization_id == org.id,
            AuditEvent.severity == "critical",
        )
    ).scalar_one()

    total_audit_count = db.execute(
        select(func.count(AuditEvent.id)).where(AuditEvent.organization_id == org.id)
    ).scalar_one()

    registered_agents = len(agents)
    active_agents = sum(1 for a in agents if a.status == "active")
    quarantined_agents = sum(1 for a in agents if a.status == "quarantined")
    pending_approvals = sum(1 for e in executions if e.status == "awaiting_approval")

    risk_dist = Counter(r.severity for r in risks)
    decision_dist = Counter(a.decision for a in actions)

    # Honest security posture: null until at least 1 agent and 1 policy exist
    posture_score: float | None = None
    if registered_agents > 0 and len(policies) > 0:
        avg_trust = sum(a.trust_score for a in agents) / registered_agents
        enabled_policies_ratio = sum(1 for p in policies if p.enabled) / len(policies)
        critical_penalty = min(30.0, risk_dist.get("critical", 0) * 6.0)
        quarantine_penalty = min(20.0, quarantined_agents * 8.0)
        posture_score = max(
            0.0,
            min(
                100.0,
                round(
                    avg_trust * 0.65
                    + enabled_policies_ratio * 35.0
                    - critical_penalty
                    - quarantine_penalty,
                    1,
                ),
            ),
        )

    # Policy violation / decision trend grouped by day
    daily_buckets: dict[str, dict[str, int]] = defaultdict(
        lambda: {"allow": 0, "require_approval": 0, "deny": 0}
    )
    for act in reversed(actions[:200]):
        day_key = act.created_at.strftime("%Y-%m-%d")
        if act.decision in daily_buckets[day_key]:
            daily_buckets[day_key][act.decision] += 1

    trend_series = [
        {"date": day, **counts} for day, counts in sorted(daily_buckets.items())
    ]

    agent_name_map = {a.id: a.name for a in agents}
    risk_by_action = {r.action_request_id: r for r in risks}
    recent_decisions = [
        {
            "id": act.id,
            "agent_id": act.agent_id,
            "agent_name": agent_name_map.get(act.agent_id, "Unknown"),
            "action_type": act.action_type,
            "resource": act.resource,
            "decision": act.decision,
            "decision_reason": act.decision_reason,
            "risk_score": risk_by_action[act.id].score if act.id in risk_by_action else None,
            "severity": risk_by_action[act.id].severity if act.id in risk_by_action else None,
            "created_at": act.created_at.isoformat(),
        }
        for act in actions[:10]
    ]

    activity_timeline = [
        {
            "id": act.id,
            "agent_name": agent_name_map.get(act.agent_id, "Unknown"),
            "action_type": act.action_type,
            "category": act.classified_category,
            "decision": act.decision,
            "submitted_via": act.submitted_via,
            "created_at": act.created_at.isoformat(),
        }
        for act in actions[:12]
    ]

    return {
        "has_data": bool(registered_agents or policies or actions),
        "posture_score": posture_score,
        "counts": {
            "registered_agents": registered_agents,
            "active_agents": active_agents,
            "quarantined_agents": quarantined_agents,
            "active_operator_sessions": active_sessions,
            "configured_policies": len(policies),
            "enabled_policies": sum(1 for p in policies if p.enabled),
            "configured_connectors": len(connectors),
            "pending_approvals": pending_approvals,
            "critical_events": critical_audit_count,
            "total_actions_evaluated": len(actions),
            "total_audit_events": total_audit_count,
        },
        "risk_distribution": {
            "low": risk_dist.get("low", 0),
            "medium": risk_dist.get("medium", 0),
            "high": risk_dist.get("high", 0),
            "critical": risk_dist.get("critical", 0),
        },
        "decision_breakdown": {
            "allow": decision_dist.get("allow", 0),
            "require_approval": decision_dist.get("require_approval", 0),
            "deny": decision_dist.get("deny", 0),
        },
        "policy_violation_trends": trend_series,
        "recent_decisions": recent_decisions,
        "activity_timeline": activity_timeline,
        "onboarding": {
            "organization_configured": bool(org.name),
            "agent_registered": registered_agents > 0,
            "policy_created": len(policies) > 0,
            "connector_connected": len(connectors) > 0,
            "action_evaluated": len(actions) > 0,
            "onboarding_completed": org.onboarding_completed,
        },
    }

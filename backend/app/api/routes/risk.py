from __future__ import annotations

from collections import Counter

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_session_and_user
from app.core.database import get_db
from app.models.agent import Agent
from app.models.auth import Organization, User, UserSession
from app.models.governance import ActionRequest, RiskAssessment
from app.schemas.governance import RiskAssessmentOut

router = APIRouter(prefix="/risk", tags=["Risk Observatory"])


@router.get("/assessments", response_model=list[RiskAssessmentOut])
def list_risk_assessments(
    severity: str | None = Query(default=None),
    agent_id: str | None = Query(default=None),
    limit: int = Query(default=60, ge=1, le=200),
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    stmt = select(RiskAssessment).where(RiskAssessment.organization_id == org.id)
    if severity:
        stmt = stmt.where(RiskAssessment.severity == severity)
    if agent_id:
        stmt = stmt.where(RiskAssessment.agent_id == agent_id)
    rows = db.execute(stmt.order_by(RiskAssessment.created_at.desc()).limit(limit)).scalars().all()
    return [RiskAssessmentOut.model_validate(r) for r in rows]


@router.get("/summary")
def get_risk_summary(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    assessments = db.execute(
        select(RiskAssessment)
        .where(RiskAssessment.organization_id == org.id)
        .order_by(RiskAssessment.created_at.asc())
    ).scalars().all()
    agents = db.execute(select(Agent).where(Agent.organization_id == org.id)).scalars().all()
    actions = db.execute(
        select(ActionRequest).where(ActionRequest.organization_id == org.id)
    ).scalars().all()

    sev_counts = Counter(a.severity for a in assessments)
    avg_score = round(sum(a.score for a in assessments) / len(assessments), 1) if assessments else 0.0

    signal_counts: Counter[str] = Counter()
    for act in actions:
        for sig in act.suspicious_signals or []:
            signal_counts[sig] += 1

    agent_by_id = {ag.id: ag for ag in agents}
    agent_scores: dict[str, list[float]] = {}
    for ass in assessments:
        agent_scores.setdefault(ass.agent_id, []).append(ass.score)

    agent_profiles = []
    for ag in agents:
        scores = agent_scores.get(ag.id, [])
        agent_profiles.append(
            {
                "agent_id": ag.id,
                "name": ag.name,
                "status": ag.status,
                "environment": ag.environment,
                "trust_score": ag.trust_score,
                "evaluations_count": len(scores),
                "avg_risk_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
                "peak_risk_score": max(scores) if scores else 0.0,
            }
        )

    trend = [
        {
            "id": a.id,
            "score": a.score,
            "severity": a.severity,
            "created_at": a.created_at.isoformat(),
        }
        for a in assessments[-30:]
    ]

    return {
        "total_assessments": len(assessments),
        "average_risk_score": avg_score,
        "severity_distribution": {
            "low": sev_counts.get("low", 0),
            "medium": sev_counts.get("medium", 0),
            "high": sev_counts.get("high", 0),
            "critical": sev_counts.get("critical", 0),
        },
        "suspicious_patterns": [
            {"signal": k, "count": v} for k, v in signal_counts.most_common(10)
        ],
        "agent_profiles": agent_profiles,
        "trend": trend,
        "agents_map": {k: v.name for k, v in agent_by_id.items()},
    }

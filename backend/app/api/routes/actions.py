from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_authenticated_agent, get_current_session_and_user, require_roles
from app.core.database import get_db
from app.models.agent import Agent
from app.models.auth import Organization, User, UserSession
from app.models.governance import ActionRequest, ExecutionRecord, RiskAssessment
from app.schemas.governance import (
    ActionEvaluationResponse,
    ActionRequestOut,
    ActionSubmission,
    AgentGatewayActionSubmission,
    ExecutionRecordOut,
    RiskAssessmentOut,
)
from app.services.execution_service import submit_and_evaluate_action

router = APIRouter(tags=["Intent Intelligence & Agent Gateway"])


@router.post("/actions/evaluate", response_model=ActionEvaluationResponse, status_code=status.HTTP_201_CREATED)
def evaluate_console_action(
    payload: ActionSubmission,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent = db.execute(
        select(Agent).where(Agent.id == payload.agent_id, Agent.organization_id == org.id)
    ).scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")

    action_req, risk_rec, exec_rec = submit_and_evaluate_action(
        db,
        organization_id=org.id,
        agent=agent,
        action_type=payload.action_type.strip(),
        resource=payload.resource.strip(),
        intent_summary=payload.intent_summary.strip(),
        parameters_json=payload.parameters_json,
        context_json=payload.context_json,
        actor=user.email,
        submitted_via="console",
    )
    db.commit()
    db.refresh(action_req)
    db.refresh(risk_rec)
    db.refresh(exec_rec)
    return ActionEvaluationResponse(
        action_request=ActionRequestOut.model_validate(action_req),
        risk_assessment=RiskAssessmentOut.model_validate(risk_rec),
        execution_record=ExecutionRecordOut.model_validate(exec_rec),
    )


@router.post("/agent-gateway/act", response_model=ActionEvaluationResponse, status_code=status.HTTP_201_CREATED)
def evaluate_agent_gateway_action(
    payload: AgentGatewayActionSubmission,
    agent: Agent = Depends(get_authenticated_agent),
    db: Session = Depends(get_db),
):
    """Authenticated external agent gateway endpoint.

    NEVER TRUST AN ACTION JUST BECAUSE AN AUTHENTICATED AGENT REQUESTED IT.
    """
    action_req, risk_rec, exec_rec = submit_and_evaluate_action(
        db,
        organization_id=agent.organization_id,
        agent=agent,
        action_type=payload.action_type.strip(),
        resource=payload.resource.strip(),
        intent_summary=payload.intent_summary.strip(),
        parameters_json=payload.parameters_json,
        context_json=payload.context_json,
        actor=f"agent:{agent.slug}",
        submitted_via="agent_gateway",
    )
    db.commit()
    db.refresh(action_req)
    db.refresh(risk_rec)
    db.refresh(exec_rec)
    return ActionEvaluationResponse(
        action_request=ActionRequestOut.model_validate(action_req),
        risk_assessment=RiskAssessmentOut.model_validate(risk_rec),
        execution_record=ExecutionRecordOut.model_validate(exec_rec),
    )


@router.get("/actions", response_model=list[ActionRequestOut])
def list_actions(
    decision: str | None = Query(default=None),
    agent_id: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    stmt = select(ActionRequest).where(ActionRequest.organization_id == org.id)
    if decision:
        stmt = stmt.where(ActionRequest.decision == decision)
    if agent_id:
        stmt = stmt.where(ActionRequest.agent_id == agent_id)
    rows = db.execute(stmt.order_by(ActionRequest.created_at.desc()).limit(limit)).scalars().all()
    if search:
        q = search.lower().strip()
        rows = [
            r
            for r in rows
            if q in r.action_type.lower()
            or q in r.resource.lower()
            or q in r.intent_summary.lower()
            or q in r.classified_category.lower()
        ]
    return [ActionRequestOut.model_validate(r) for r in rows]


@router.get("/actions/{action_id}", response_model=ActionEvaluationResponse)
def get_action_detail(
    action_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    action_req = db.execute(
        select(ActionRequest).where(
            ActionRequest.id == action_id, ActionRequest.organization_id == org.id
        )
    ).scalar_one_or_none()
    if action_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Action request not found.")
    risk_rec = db.execute(
        select(RiskAssessment).where(RiskAssessment.action_request_id == action_req.id)
    ).scalar_one()
    exec_rec = db.execute(
        select(ExecutionRecord).where(ExecutionRecord.action_request_id == action_req.id)
    ).scalar_one()
    return ActionEvaluationResponse(
        action_request=ActionRequestOut.model_validate(action_req),
        risk_assessment=RiskAssessmentOut.model_validate(risk_rec),
        execution_record=ExecutionRecordOut.model_validate(exec_rec),
    )

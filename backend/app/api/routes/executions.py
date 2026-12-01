from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_session_and_user, require_roles
from app.core.database import get_db
from app.models.agent import Agent
from app.models.auth import Organization, User, UserSession
from app.models.governance import ActionRequest, ExecutionRecord, SandboxStateRecord
from app.schemas.governance import ExecutionDecisionInput, ExecutionRecordOut
from app.services.execution_service import (
    approve_execution,
    deny_execution,
    rollback_execution,
)

router = APIRouter(prefix="/executions", tags=["Execution Control"])


@router.get("")
def list_executions(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=60, ge=1, le=200),
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    stmt = select(ExecutionRecord).where(ExecutionRecord.organization_id == org.id)
    if status_filter:
        stmt = stmt.where(ExecutionRecord.status == status_filter)
    records = db.execute(stmt.order_by(ExecutionRecord.created_at.desc()).limit(limit)).scalars().all()

    action_ids = [r.action_request_id for r in records]
    agent_ids = [r.agent_id for r in records]
    actions = (
        {
            a.id: a
            for a in db.execute(
                select(ActionRequest).where(ActionRequest.id.in_(action_ids))
            ).scalars().all()
        }
        if action_ids
        else {}
    )
    agents = (
        {
            ag.id: ag
            for ag in db.execute(select(Agent).where(Agent.id.in_(agent_ids))).scalars().all()
        }
        if agent_ids
        else {}
    )

    items = []
    for rec in records:
        act = actions.get(rec.action_request_id)
        ag = agents.get(rec.agent_id)
        items.append(
            {
                "execution": ExecutionRecordOut.model_validate(rec),
                "action_type": act.action_type if act else None,
                "resource": act.resource if act else None,
                "intent_summary": act.intent_summary if act else None,
                "agent_name": ag.name if ag else None,
                "agent_status": ag.status if ag else None,
            }
        )
    return items


@router.get("/sandbox-state")
def list_sandbox_state(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    rows = db.execute(
        select(SandboxStateRecord)
        .where(SandboxStateRecord.organization_id == org.id)
        .order_by(SandboxStateRecord.updated_at.desc())
    ).scalars().all()
    return [
        {
            "id": r.id,
            "namespace": r.namespace,
            "resource_key": r.resource_key,
            "value_json": r.value_json,
            "updated_at": r.updated_at.isoformat(),
        }
        for r in rows
    ]


def _load_execution_bundle(
    db: Session, org_id: str, execution_id: str
) -> tuple[ExecutionRecord, ActionRequest, Agent]:
    rec = db.execute(
        select(ExecutionRecord).where(
            ExecutionRecord.id == execution_id, ExecutionRecord.organization_id == org_id
        )
    ).scalar_one_or_none()
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Execution record not found.")
    act = db.execute(select(ActionRequest).where(ActionRequest.id == rec.action_request_id)).scalar_one()
    ag = db.execute(select(Agent).where(Agent.id == rec.agent_id)).scalar_one()
    return rec, act, ag


@router.post("/{execution_id}/approve", response_model=ExecutionRecordOut)
def approve_pending_execution(
    execution_id: str,
    payload: ExecutionDecisionInput,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    rec, act, ag = _load_execution_bundle(db, org.id, execution_id)
    try:
        updated = approve_execution(
            db,
            execution_rec=rec,
            action_req=act,
            agent=ag,
            reviewer=user.email,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    db.commit()
    db.refresh(updated)
    return ExecutionRecordOut.model_validate(updated)


@router.post("/{execution_id}/deny", response_model=ExecutionRecordOut)
def deny_pending_execution(
    execution_id: str,
    payload: ExecutionDecisionInput,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    rec, act, ag = _load_execution_bundle(db, org.id, execution_id)
    try:
        updated = deny_execution(
            db,
            execution_rec=rec,
            action_req=act,
            agent=ag,
            reviewer=user.email,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    db.commit()
    db.refresh(updated)
    return ExecutionRecordOut.model_validate(updated)


@router.post("/{execution_id}/rollback", response_model=ExecutionRecordOut)
def rollback_executed_operation(
    execution_id: str,
    payload: ExecutionDecisionInput,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    rec, act, _ = _load_execution_bundle(db, org.id, execution_id)
    try:
        updated = rollback_execution(
            db,
            execution_rec=rec,
            action_req=act,
            actor=user.email,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    db.commit()
    db.refresh(updated)
    return ExecutionRecordOut.model_validate(updated)

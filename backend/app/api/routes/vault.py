from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_session_and_user, require_roles
from app.core.database import get_db
from app.models.auth import Organization, User, UserSession
from app.models.governance import AuditEvent
from app.schemas.governance import AuditEventOut, AuditVerifyResponse
from app.services.audit_service import export_audit_csv, verify_audit_chain

router = APIRouter(prefix="/vault", tags=["Evidence Vault"])


@router.get("/events", response_model=list[AuditEventOut])
def list_audit_events(
    search: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    agent_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    stmt = select(AuditEvent).where(AuditEvent.organization_id == org.id)
    if event_type:
        stmt = stmt.where(AuditEvent.event_type == event_type)
    if severity:
        stmt = stmt.where(AuditEvent.severity == severity)
    if agent_id:
        stmt = stmt.where(AuditEvent.agent_id == agent_id)
    rows = db.execute(
        stmt.order_by(AuditEvent.sequence_num.desc()).offset(offset).limit(limit)
    ).scalars().all()
    if search:
        q = search.lower().strip()
        rows = [
            r
            for r in rows
            if q in r.summary.lower()
            or q in r.actor.lower()
            or q in r.event_type.lower()
            or q in r.event_hash.lower()
        ]
    return [AuditEventOut.model_validate(r) for r in rows]


@router.get("/verify", response_model=AuditVerifyResponse)
def verify_vault_integrity(
    ctx: tuple[User, Organization, UserSession] = Depends(
        require_roles("admin", "security_operator", "auditor", "viewer")
    ),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    return verify_audit_chain(db, org.id)


@router.get("/export")
def export_vault(
    format: str = Query(default="json", pattern="^(json|csv)$"),
    ctx: tuple[User, Organization, UserSession] = Depends(
        require_roles("admin", "security_operator", "auditor")
    ),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    events = db.execute(
        select(AuditEvent)
        .where(AuditEvent.organization_id == org.id)
        .order_by(AuditEvent.sequence_num.asc())
    ).scalars().all()

    if format == "csv":
        csv_text = export_audit_csv(list(events))
        return PlainTextResponse(
            content=csv_text,
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="trustmesh-evidence-vault.csv"'},
        )

    integrity = verify_audit_chain(db, org.id)
    return {
        "organization_id": org.id,
        "organization_name": org.name,
        "integrity": integrity.model_dump(),
        "events": [AuditEventOut.model_validate(e).model_dump() for e in events],
    }

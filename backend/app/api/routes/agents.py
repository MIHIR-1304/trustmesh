from __future__ import annotations

import re
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_session_and_user, require_roles
from app.core.database import get_db
from app.core.security import generate_agent_credential, generate_agent_identity
from app.models.agent import (
    Agent,
    AgentCredential,
    AgentPermission,
    AgentTrustHistory,
    IntegrationConnector,
)
from app.models.auth import Organization, User, UserSession
from app.models.governance import ActionRequest
from app.schemas.agent import (
    AgentCreate,
    AgentCreateResponse,
    AgentDetailOut,
    AgentOut,
    AgentPermissionInput,
    AgentPermissionOut,
    AgentStatusUpdate,
    AgentUpdate,
    ConnectorCreate,
    ConnectorOut,
    RotateCredentialResponse,
)
from app.schemas.governance import ActionRequestOut
from app.services.audit_service import append_audit_event
from app.services.realtime import realtime_hub

router = APIRouter(tags=["Agents & Connectors"])


def _slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or f"agent-{secrets.token_hex(3)}"


def _get_org_agent(db: Session, org_id: str, agent_id: str, load_relations: bool = False) -> Agent:
    stmt = select(Agent).where(Agent.id == agent_id, Agent.organization_id == org_id)
    if load_relations:
        stmt = stmt.options(
            selectinload(Agent.credentials),
            selectinload(Agent.permissions),
            selectinload(Agent.trust_history),
        )
    agent = db.execute(stmt).scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    return agent


@router.get("/agents", response_model=list[AgentOut])
def list_agents(
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    environment: str | None = Query(default=None),
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    stmt = select(Agent).where(Agent.organization_id == org.id)
    if status_filter:
        stmt = stmt.where(Agent.status == status_filter)
    if environment:
        stmt = stmt.where(Agent.environment == environment)
    agents = db.execute(stmt.order_by(Agent.created_at.desc())).scalars().all()
    if search:
        q = search.lower().strip()
        agents = [
            a
            for a in agents
            if q in a.name.lower()
            or q in a.slug.lower()
            or q in a.agent_type.lower()
            or (a.owner_team and q in a.owner_team.lower())
        ]
    return [AgentOut.model_validate(a) for a in agents]


@router.post("/agents", response_model=AgentCreateResponse, status_code=status.HTTP_201_CREATED)
def register_agent(
    payload: AgentCreate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    pub_pem, fingerprint = generate_agent_identity()
    raw_secret, key_prefix, key_hash = generate_agent_credential()

    slug = f"{_slugify(payload.name)}-{secrets.token_hex(2)}"
    agent = Agent(
        organization_id=org.id,
        name=payload.name.strip(),
        slug=slug,
        agent_type=payload.agent_type.strip(),
        description=payload.description,
        owner_team=payload.owner_team,
        environment=payload.environment,
        status="active",
        trust_score=75.0,
        identity_fingerprint=fingerprint,
        public_key_pem=pub_pem,
        metadata_json=payload.metadata_json,
    )
    db.add(agent)
    db.flush()

    cred = AgentCredential(
        agent_id=agent.id,
        label=payload.credential_label,
        key_prefix=key_prefix,
        key_hash=key_hash,
        is_active=True,
    )
    db.add(cred)

    for perm in payload.permissions:
        db.add(
            AgentPermission(
                agent_id=agent.id,
                action=perm.action,
                resource_pattern=perm.resource_pattern,
                effect=perm.effect,
                max_risk_allowed=perm.max_risk_allowed,
                requires_approval=perm.requires_approval,
            )
        )

    db.add(
        AgentTrustHistory(
            agent_id=agent.id,
            previous_score=0.0,
            new_score=75.0,
            reason="Initial verifiable Ed25519 identity issued at registration.",
            actor=user.email,
        )
    )

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        agent_id=agent.id,
        event_type="agent.registered",
        severity="info",
        summary=f"Registered agent '{agent.name}' ({agent.environment}) with identity {fingerprint}",
        payload={"agent_id": agent.id, "fingerprint": fingerprint, "key_prefix": key_prefix},
    )
    db.commit()

    agent_full = _get_org_agent(db, org.id, agent.id, load_relations=True)
    realtime_hub.publish_sync(
        org.id,
        "agent.updated",
        {"agent_id": agent.id, "name": agent.name, "status": agent.status},
    )
    return AgentCreateResponse(
        agent=AgentDetailOut.model_validate(agent_full),
        issued_api_key=raw_secret,
        issued_key_prefix=key_prefix,
    )


@router.get("/agents/{agent_id}", response_model=AgentDetailOut)
def get_agent(
    agent_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    agent = _get_org_agent(db, org.id, agent_id, load_relations=True)
    return AgentDetailOut.model_validate(agent)


@router.get("/agents/{agent_id}/activity", response_model=list[ActionRequestOut])
def get_agent_activity(
    agent_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    _get_org_agent(db, org.id, agent_id)
    rows = db.execute(
        select(ActionRequest)
        .where(ActionRequest.organization_id == org.id, ActionRequest.agent_id == agent_id)
        .order_by(ActionRequest.created_at.desc())
        .limit(50)
    ).scalars().all()
    return [ActionRequestOut.model_validate(r) for r in rows]


@router.patch("/agents/{agent_id}", response_model=AgentDetailOut)
def update_agent(
    agent_id: str,
    payload: AgentUpdate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent = _get_org_agent(db, org.id, agent_id, load_relations=True)
    changes = payload.model_dump(exclude_none=True)
    for k, v in changes.items():
        setattr(agent, k, v)

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        agent_id=agent.id,
        event_type="agent.updated",
        severity="info",
        summary=f"Updated metadata for agent '{agent.name}'",
        payload={"agent_id": agent.id, "changes": changes},
    )
    db.commit()
    agent = _get_org_agent(db, org.id, agent_id, load_relations=True)
    return AgentDetailOut.model_validate(agent)


@router.post("/agents/{agent_id}/status", response_model=AgentDetailOut)
def transition_agent_status(
    agent_id: str,
    payload: AgentStatusUpdate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent = _get_org_agent(db, org.id, agent_id, load_relations=True)
    prev_status = agent.status
    agent.status = payload.status

    if payload.status == "revoked":
        now = datetime.now(timezone.utc)
        for cred in agent.credentials:
            if cred.is_active:
                cred.is_active = False
                cred.revoked_at = now

    sev = "critical" if payload.status in {"quarantined", "revoked"} else "warning"
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        agent_id=agent.id,
        event_type="agent.status_changed",
        severity=sev,
        summary=f"Agent '{agent.name}' transitioned {prev_status} -> {payload.status}: {payload.reason}",
        payload={"agent_id": agent.id, "from": prev_status, "to": payload.status, "reason": payload.reason},
    )
    db.commit()
    realtime_hub.publish_sync(
        org.id,
        "agent.status_changed",
        {"agent_id": agent.id, "name": agent.name, "status": agent.status},
    )
    agent = _get_org_agent(db, org.id, agent_id, load_relations=True)
    return AgentDetailOut.model_validate(agent)


@router.post("/agents/{agent_id}/credentials/rotate", response_model=RotateCredentialResponse)
def rotate_agent_credential(
    agent_id: str,
    label: str = Query(default="rotated-key", min_length=2, max_length=80),
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent = _get_org_agent(db, org.id, agent_id, load_relations=True)
    if agent.status == "revoked":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot issue credentials for a permanently revoked agent.",
        )

    now = datetime.now(timezone.utc)
    for c in agent.credentials:
        if c.is_active:
            c.is_active = False
            c.revoked_at = now

    raw_secret, key_prefix, key_hash = generate_agent_credential()
    new_cred = AgentCredential(
        agent_id=agent.id,
        label=label,
        key_prefix=key_prefix,
        key_hash=key_hash,
        is_active=True,
    )
    db.add(new_cred)
    db.flush()

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        agent_id=agent.id,
        event_type="agent.credential_rotated",
        severity="warning",
        summary=f"Rotated credential for '{agent.name}' (new prefix {key_prefix})",
        payload={"agent_id": agent.id, "new_key_prefix": key_prefix},
    )
    db.commit()
    db.refresh(new_cred)
    return RotateCredentialResponse(credential=new_cred, issued_api_key=raw_secret)


@router.delete("/agents/{agent_id}/credentials/{cred_id}")
def revoke_agent_credential(
    agent_id: str,
    cred_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent = _get_org_agent(db, org.id, agent_id)
    cred = db.execute(
        select(AgentCredential).where(
            AgentCredential.id == cred_id, AgentCredential.agent_id == agent.id
        )
    ).scalar_one_or_none()
    if cred is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credential not found.")
    cred.is_active = False
    cred.revoked_at = datetime.now(timezone.utc)

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        agent_id=agent.id,
        event_type="agent.credential_revoked",
        severity="warning",
        summary=f"Revoked credential {cred.key_prefix} on agent '{agent.name}'",
        payload={"credential_id": cred.id, "key_prefix": cred.key_prefix},
    )
    db.commit()
    return {"status": "revoked", "credential_id": cred.id}


@router.post("/agents/{agent_id}/permissions", response_model=AgentPermissionOut, status_code=status.HTTP_201_CREATED)
def add_agent_permission(
    agent_id: str,
    payload: AgentPermissionInput,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent = _get_org_agent(db, org.id, agent_id)
    perm = AgentPermission(
        agent_id=agent.id,
        action=payload.action.strip(),
        resource_pattern=payload.resource_pattern.strip(),
        effect=payload.effect,
        max_risk_allowed=payload.max_risk_allowed,
        requires_approval=payload.requires_approval,
    )
    db.add(perm)
    db.flush()
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        agent_id=agent.id,
        event_type="agent.permission_added",
        severity="info",
        summary=f"Granted {perm.effect.upper()} permission '{perm.action}' on '{perm.resource_pattern}'",
        payload={"permission_id": perm.id, **payload.model_dump()},
    )
    db.commit()
    db.refresh(perm)
    return AgentPermissionOut.model_validate(perm)


@router.delete("/agents/{agent_id}/permissions/{perm_id}")
def remove_agent_permission(
    agent_id: str,
    perm_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent = _get_org_agent(db, org.id, agent_id)
    perm = db.execute(
        select(AgentPermission).where(AgentPermission.id == perm_id, AgentPermission.agent_id == agent.id)
    ).scalar_one_or_none()
    if perm is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Permission not found.")
    db.delete(perm)
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        agent_id=agent.id,
        event_type="agent.permission_removed",
        severity="info",
        summary=f"Removed permission '{perm.action}' on '{perm.resource_pattern}'",
        payload={"permission_id": perm_id},
    )
    db.commit()
    return {"status": "deleted"}


@router.get("/connectors", response_model=list[ConnectorOut])
def list_connectors(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    rows = db.execute(
        select(IntegrationConnector)
        .where(IntegrationConnector.organization_id == org.id)
        .order_by(IntegrationConnector.created_at.desc())
    ).scalars().all()
    return [ConnectorOut.model_validate(r) for r in rows]


@router.post("/connectors", response_model=ConnectorOut, status_code=status.HTTP_201_CREATED)
def create_connector(
    payload: ConnectorCreate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    conn = IntegrationConnector(
        organization_id=org.id,
        name=payload.name.strip(),
        connector_type=payload.connector_type,
        endpoint_or_scope=payload.endpoint_or_scope.strip(),
        is_enabled=True,
        config_json=payload.config_json,
    )
    db.add(conn)
    db.flush()
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="connector.created",
        severity="info",
        summary=f"Configured integration connector '{conn.name}' ({conn.connector_type})",
        payload={"connector_id": conn.id, "scope": conn.endpoint_or_scope},
    )
    db.commit()
    db.refresh(conn)
    return ConnectorOut.model_validate(conn)


@router.patch("/connectors/{connector_id}/toggle", response_model=ConnectorOut)
def toggle_connector(
    connector_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    conn = db.execute(
        select(IntegrationConnector).where(
            IntegrationConnector.id == connector_id, IntegrationConnector.organization_id == org.id
        )
    ).scalar_one_or_none()
    if conn is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Connector not found.")
    conn.is_enabled = not conn.is_enabled
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="connector.toggled",
        severity="info",
        summary=f"Connector '{conn.name}' {'enabled' if conn.is_enabled else 'disabled'}",
        payload={"connector_id": conn.id, "is_enabled": conn.is_enabled},
    )
    db.commit()
    db.refresh(conn)
    return ConnectorOut.model_validate(conn)

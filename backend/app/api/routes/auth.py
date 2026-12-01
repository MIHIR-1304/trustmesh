from __future__ import annotations

import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    CSRF_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    check_rate_limit,
    get_current_session_and_user,
    require_roles,
)
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_signed_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.auth import Organization, User, UserSession
from app.schemas.auth import (
    AuthSessionResponse,
    ChangePasswordRequest,
    LoginRequest,
    OrganizationOut,
    OrganizationUpdate,
    RegisterRequest,
    TeamMemberCreate,
    TeamMemberUpdate,
    UserOut,
)
from app.services.audit_service import append_audit_event

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or f"org-{secrets.token_hex(3)}"


def _issue_session(
    db: Session,
    response: Response,
    request: Request,
    user: User,
) -> UserSession:
    settings = get_settings()
    ttl = timedelta(hours=settings.session_ttl_hours)
    expires_at = datetime.now(timezone.utc) + ttl
    csrf_token = secrets.token_urlsafe(32)
    session = UserSession(
        user_id=user.id,
        token_hash="pending",
        csrf_token=csrf_token,
        ip_address=request.client.host if request.client else None,
        user_agent=(request.headers.get("user-agent") or "")[:255],
        expires_at=expires_at,
    )
    db.add(session)
    db.flush()

    raw_token = create_signed_token(
        {
            "sid": session.id,
            "uid": user.id,
            "oid": user.organization_id,
            "exp": int(expires_at.timestamp()),
        }
    )
    session.token_hash = hash_token(raw_token)
    db.flush()

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=int(ttl.total_seconds()),
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=int(ttl.total_seconds()),
        path="/",
    )
    return session


@router.post("/register", response_model=AuthSessionResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    check_rate_limit(request, auth_endpoint=True)
    email_norm = payload.email.lower().strip()
    existing_user = db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none()
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    base_slug = _slugify(payload.organization_name)
    slug = base_slug
    if db.execute(select(Organization).where(Organization.slug == slug)).scalar_one_or_none():
        slug = f"{base_slug}-{secrets.token_hex(2)}"

    org = Organization(
        name=payload.organization_name.strip(),
        slug=slug,
        industry=payload.industry.strip() if payload.industry else None,
        security_tier="strict",
        onboarding_completed=False,
    )
    db.add(org)
    db.flush()

    user = User(
        organization_id=org.id,
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="admin",
        is_active=True,
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.flush()

    session = _issue_session(db, response, request, user)
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="auth.organization_created",
        severity="info",
        summary=f"Organization '{org.name}' initialized by {user.email}",
        payload={"organization_id": org.id, "user_id": user.id, "role": user.role},
    )
    db.commit()
    db.refresh(user)
    db.refresh(org)

    return AuthSessionResponse(
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
        csrf_token=session.csrf_token,
    )


@router.post("/login", response_model=AuthSessionResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    check_rate_limit(request, auth_endpoint=True)
    email_norm = payload.email.lower().strip()
    user = db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    org = db.execute(select(Organization).where(Organization.id == user.organization_id)).scalar_one()
    session = _issue_session(db, response, request, user)

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="auth.login",
        severity="info",
        summary=f"Operator {user.email} signed in",
        payload={"user_id": user.id, "ip": request.client.host if request.client else None},
    )
    db.commit()
    db.refresh(user)

    return AuthSessionResponse(
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
        csrf_token=session.csrf_token,
    )


@router.post("/logout")
def logout(
    response: Response,
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    user, org, session = ctx
    session.revoked = True
    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="auth.logout",
        severity="info",
        summary=f"Operator {user.email} signed out",
        payload={"session_id": session.id},
    )
    db.commit()
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(CSRF_COOKIE_NAME, path="/")
    return {"status": "signed_out"}


@router.get("/me", response_model=AuthSessionResponse)
def get_me(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
):
    user, org, session = ctx
    return AuthSessionResponse(
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
        csrf_token=session.csrf_token,
    )


@router.put("/organization", response_model=OrganizationOut)
def update_organization(
    payload: OrganizationUpdate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    if payload.name is not None:
        org.name = payload.name.strip()
    if payload.industry is not None:
        org.industry = payload.industry.strip() or None
    if payload.security_tier is not None:
        org.security_tier = payload.security_tier
    if payload.onboarding_completed is not None:
        org.onboarding_completed = payload.onboarding_completed

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="org.updated",
        severity="info",
        summary=f"Organization configuration updated by {user.email}",
        payload=payload.model_dump(exclude_none=True),
    )
    db.commit()
    db.refresh(org)
    return OrganizationOut.model_validate(org)


@router.get("/team", response_model=list[UserOut])
def list_team_members(
    ctx: tuple[User, Organization, UserSession] = Depends(
        require_roles("admin", "security_operator", "auditor")
    ),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    members = db.execute(
        select(User).where(User.organization_id == org.id).order_by(User.created_at.asc())
    ).scalars().all()
    return [UserOut.model_validate(m) for m in members]


@router.post("/team", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_team_member(
    payload: TeamMemberCreate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    actor, org, _ = ctx
    email_norm = payload.email.lower().strip()
    if db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    member = User(
        organization_id=org.id,
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(member)
    db.flush()

    append_audit_event(
        db,
        organization_id=org.id,
        actor=actor.email,
        event_type="team.member_added",
        severity="info",
        summary=f"Added operator '{member.email}' with role '{member.role}'",
        payload={"member_id": member.id, "email": member.email, "role": member.role},
    )
    db.commit()
    db.refresh(member)
    return UserOut.model_validate(member)


@router.patch("/team/{member_id}", response_model=UserOut)
def update_team_member(
    member_id: str,
    payload: TeamMemberUpdate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    actor, org, _ = ctx
    member = db.execute(
        select(User).where(User.id == member_id, User.organization_id == org.id)
    ).scalar_one_or_none()
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found.")

    # Guard against removing or disabling the last active admin
    if member.role == "admin" and (
        (payload.role is not None and payload.role != "admin") or payload.is_active is False
    ):
        other_admins = db.execute(
            select(User).where(
                User.organization_id == org.id,
                User.role == "admin",
                User.is_active.is_(True),
                User.id != member.id,
            )
        ).scalars().all()
        if not other_admins:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot demote or disable the last active organization admin.",
            )

    if payload.role is not None:
        member.role = payload.role
    if payload.is_active is not None:
        member.is_active = payload.is_active
        if not payload.is_active:
            for sess in db.execute(
                select(UserSession).where(UserSession.user_id == member.id, UserSession.revoked.is_(False))
            ).scalars().all():
                sess.revoked = True

    append_audit_event(
        db,
        organization_id=org.id,
        actor=actor.email,
        event_type="team.member_updated",
        severity="warning",
        summary=f"Updated member '{member.email}' (role={member.role}, active={member.is_active})",
        payload={"member_id": member.id, **payload.model_dump(exclude_none=True)},
    )
    db.commit()
    db.refresh(member)
    return UserOut.model_validate(member)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    user, org, current_sess = ctx
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")

    user.password_hash = hash_password(payload.new_password)
    # Revoke all other active sessions for this user
    for sess in db.execute(
        select(UserSession).where(
            UserSession.user_id == user.id,
            UserSession.revoked.is_(False),
            UserSession.id != current_sess.id,
        )
    ).scalars().all():
        sess.revoked = True

    append_audit_event(
        db,
        organization_id=org.id,
        actor=user.email,
        event_type="auth.password_changed",
        severity="warning",
        summary=f"Operator '{user.email}' updated password and revoked other sessions",
        payload={"user_id": user.id},
    )
    db.commit()
    return {"status": "password_updated"}

from __future__ import annotations

from datetime import datetime, timezone
from typing import Callable

from fastapi import Cookie, Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import hash_token, rate_limiter, verify_agent_signature, verify_signed_token
from app.models.agent import Agent, AgentCredential
from app.models.auth import Organization, User, UserSession

SESSION_COOKIE_NAME = "tm_session"
CSRF_COOKIE_NAME = "tm_csrf"


def check_rate_limit(request: Request, *, auth_endpoint: bool = False) -> None:
    settings = get_settings()
    client_ip = request.client.host if request.client else "unknown"
    limit = settings.auth_rate_limit_rpm if auth_endpoint else settings.rate_limit_rpm
    key = f"{'auth' if auth_endpoint else 'api'}:{client_ip}"
    allowed, retry_after = rate_limiter.check(key, limit=limit, window_seconds=60)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please retry shortly.",
            headers={"Retry-After": str(retry_after)},
        )


def get_current_session_and_user(
    request: Request,
    db: Session = Depends(get_db),
    session_cookie: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    authorization: str | None = Header(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> tuple[User, Organization, UserSession]:
    check_rate_limit(request)

    raw_token: str | None = None
    using_cookie = False
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    elif session_cookie:
        raw_token = session_cookie
        using_cookie = True

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    payload = verify_signed_token(raw_token)
    if not payload or not payload.get("sid"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
        )

    token_digest = hash_token(raw_token)
    session = db.execute(
        select(UserSession).where(
            UserSession.id == payload["sid"],
            UserSession.token_hash == token_digest,
            UserSession.revoked.is_(False),
        )
    ).scalar_one_or_none()

    if session is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session revoked or not found.",
        )

    exp = session.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )

    if using_cookie and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        if not x_csrf_token or x_csrf_token != session.csrf_token:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF validation failed.",
            )

    user = db.execute(
        select(User).where(User.id == session.user_id, User.is_active.is_(True))
    ).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account inactive or missing.",
        )

    org = db.execute(
        select(Organization).where(Organization.id == user.organization_id)
    ).scalar_one()

    return user, org, session


def require_roles(*allowed_roles: str) -> Callable:
    def _dep(
        ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    ) -> tuple[User, Organization, UserSession]:
        user, org, session = ctx
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient role '{user.role}'. Required: {', '.join(allowed_roles)}.",
            )
        return user, org, session

    return _dep


async def get_authenticated_agent(
    request: Request,
    db: Session = Depends(get_db),
    x_agent_key: str | None = Header(default=None),
    x_agent_signature: str | None = Header(default=None),
) -> Agent:
    check_rate_limit(request)
    if not x_agent_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-Agent-Key credential header.",
        )
    digest = hash_token(x_agent_key.strip())
    cred = db.execute(
        select(AgentCredential).where(
            AgentCredential.key_hash == digest,
            AgentCredential.is_active.is_(True),
            AgentCredential.revoked_at.is_(None),
        )
    ).scalar_one_or_none()
    if cred is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or revoked agent credential.",
        )
    agent = db.execute(select(Agent).where(Agent.id == cred.agent_id)).scalar_one_or_none()
    if agent is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Agent record not found.",
        )
    if x_agent_signature:
        raw_body = await request.body()
        if not verify_agent_signature(agent.public_key_pem, raw_body, x_agent_signature.strip()):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Ed25519 X-Agent-Signature verification failed.",
            )
    cred.last_used_at = datetime.now(timezone.utc)
    db.flush()
    return agent

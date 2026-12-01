from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.api.deps import SESSION_COOKIE_NAME
from app.core.database import SessionLocal
from app.core.security import hash_token, verify_signed_token
from app.models.auth import User, UserSession
from app.services.realtime import realtime_hub

router = APIRouter(tags=["Realtime"])


@router.websocket("/ws/events")
async def events_websocket(websocket: WebSocket):
    raw_token = websocket.cookies.get(SESSION_COOKIE_NAME)
    if not raw_token:
        await websocket.close(code=4401)
        return

    payload = verify_signed_token(raw_token)
    if not payload or not payload.get("sid"):
        await websocket.close(code=4401)
        return

    db = SessionLocal()
    try:
        sess = db.execute(
            select(UserSession).where(
                UserSession.id == payload["sid"],
                UserSession.token_hash == hash_token(raw_token),
                UserSession.revoked.is_(False),
            )
        ).scalar_one_or_none()
        if sess is None:
            await websocket.close(code=4401)
            return
        exp = sess.expires_at.replace(tzinfo=timezone.utc) if sess.expires_at.tzinfo is None else sess.expires_at
        if exp < datetime.now(timezone.utc):
            await websocket.close(code=4401)
            return
        user = db.execute(select(User).where(User.id == sess.user_id, User.is_active.is_(True))).scalar_one_or_none()
        if user is None:
            await websocket.close(code=4401)
            return
        org_id = user.organization_id
    finally:
        db.close()

    await realtime_hub.connect(org_id, websocket)
    try:
        await websocket.send_json({"type": "connected", "organization_id": org_id})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        realtime_hub.disconnect(org_id, websocket)

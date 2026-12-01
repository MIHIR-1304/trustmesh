from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket


class RealtimeHub:
    """Organization-scoped WebSocket connection manager."""

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, organization_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[organization_id].add(websocket)

    def disconnect(self, organization_id: str, websocket: WebSocket) -> None:
        conns = self._connections.get(organization_id)
        if conns and websocket in conns:
            conns.discard(websocket)

    async def broadcast(self, organization_id: str, event_type: str, payload: dict[str, Any]) -> None:
        conns = list(self._connections.get(organization_id, ()))
        if not conns:
            return
        message = {
            "type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        }
        stale: list[WebSocket] = []
        for ws in conns:
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(organization_id, ws)

    def publish_sync(self, organization_id: str, event_type: str, payload: dict[str, Any]) -> None:
        """Schedule broadcast safely from sync route/service handlers when an event loop is active."""
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.broadcast(organization_id, event_type, payload))
        except RuntimeError:
            # No running event loop (e.g., synchronous pytest unit tests)
            pass


realtime_hub = RealtimeHub()

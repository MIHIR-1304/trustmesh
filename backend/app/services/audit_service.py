from __future__ import annotations

import csv
import hashlib
import io
import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.governance import AuditEvent
from app.schemas.governance import AuditVerifyResponse
from app.services.realtime import realtime_hub

GENESIS_HASH = "0" * 64
STORAGE_GUARANTEE_NOTE = (
    "TRUSTMESH Evidence Vault uses cryptographic SHA-256 hash chaining across sequential records "
    "to provide strong tamper-evidence inside the operational database. True WORM immutability "
    "requires periodic mirroring or anchoring of chain heads to external append-only object storage."
)


def compute_event_hash(
    sequence_num: int,
    prev_hash: str,
    created_at_iso: str,
    organization_id: str,
    actor: str,
    event_type: str,
    payload: dict[str, Any],
) -> str:
    canonical = json.dumps(
        {
            "sequence_num": sequence_num,
            "prev_hash": prev_hash,
            "created_at": created_at_iso,
            "organization_id": organization_id,
            "actor": actor,
            "event_type": event_type,
            "payload": payload,
        },
        separators=(",", ":"),
        sort_keys=True,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def append_audit_event(
    db: Session,
    *,
    organization_id: str,
    actor: str,
    event_type: str,
    summary: str,
    payload: dict[str, Any] | None = None,
    severity: str = "info",
    agent_id: str | None = None,
) -> AuditEvent:
    last_event = db.execute(
        select(AuditEvent)
        .where(AuditEvent.organization_id == organization_id)
        .order_by(desc(AuditEvent.sequence_num))
        .limit(1)
    ).scalar_one_or_none()

    next_seq = (last_event.sequence_num + 1) if last_event else 1
    prev_hash = last_event.event_hash if last_event else GENESIS_HASH
    created_at = datetime.now(timezone.utc).replace(microsecond=0)
    created_iso = created_at.isoformat()
    safe_payload = payload or {}

    event_hash = compute_event_hash(
        sequence_num=next_seq,
        prev_hash=prev_hash,
        created_at_iso=created_iso,
        organization_id=organization_id,
        actor=actor,
        event_type=event_type,
        payload=safe_payload,
    )

    event = AuditEvent(
        organization_id=organization_id,
        sequence_num=next_seq,
        agent_id=agent_id,
        actor=actor,
        event_type=event_type,
        severity=severity,
        summary=summary[:255],
        payload_json=safe_payload,
        prev_hash=prev_hash,
        event_hash=event_hash,
        created_at=created_at,
    )
    db.add(event)
    db.flush()

    realtime_hub.publish_sync(
        organization_id,
        "audit.appended",
        {
            "id": event.id,
            "sequence_num": event.sequence_num,
            "event_type": event.event_type,
            "severity": event.severity,
            "summary": event.summary,
            "actor": event.actor,
            "agent_id": event.agent_id,
            "event_hash": event.event_hash,
        },
    )
    return event


def verify_audit_chain(db: Session, organization_id: str) -> AuditVerifyResponse:
    events = db.execute(
        select(AuditEvent)
        .where(AuditEvent.organization_id == organization_id)
        .order_by(AuditEvent.sequence_num.asc())
    ).scalars().all()

    if not events:
        return AuditVerifyResponse(
            total_events=0,
            valid=True,
            broken_at_sequence=None,
            reason="No audit events recorded yet. Chain ready for genesis entry.",
            storage_guarantee_note=STORAGE_GUARANTEE_NOTE,
        )

    expected_prev = GENESIS_HASH
    for idx, ev in enumerate(events, start=1):
        if ev.sequence_num != idx:
            return AuditVerifyResponse(
                total_events=len(events),
                valid=False,
                broken_at_sequence=ev.sequence_num,
                reason=f"Sequence gap detected: expected #{idx}, found #{ev.sequence_num}.",
                storage_guarantee_note=STORAGE_GUARANTEE_NOTE,
            )
        if ev.prev_hash != expected_prev:
            return AuditVerifyResponse(
                total_events=len(events),
                valid=False,
                broken_at_sequence=ev.sequence_num,
                reason=f"Previous hash mismatch at sequence #{ev.sequence_num}.",
                storage_guarantee_note=STORAGE_GUARANTEE_NOTE,
            )
        ts = ev.created_at
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        recomputed = compute_event_hash(
            sequence_num=ev.sequence_num,
            prev_hash=ev.prev_hash,
            created_at_iso=ts.replace(microsecond=0).isoformat(),
            organization_id=ev.organization_id,
            actor=ev.actor,
            event_type=ev.event_type,
            payload=ev.payload_json or {},
        )
        if recomputed != ev.event_hash:
            return AuditVerifyResponse(
                total_events=len(events),
                valid=False,
                broken_at_sequence=ev.sequence_num,
                reason=f"Payload or metadata hash mismatch at sequence #{ev.sequence_num}.",
                storage_guarantee_note=STORAGE_GUARANTEE_NOTE,
            )
        expected_prev = ev.event_hash

    return AuditVerifyResponse(
        total_events=len(events),
        valid=True,
        broken_at_sequence=None,
        reason=f"All {len(events)} sequential audit records verified cleanly from genesis.",
        storage_guarantee_note=STORAGE_GUARANTEE_NOTE,
    )


def export_audit_csv(events: list[AuditEvent]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "sequence_num",
            "id",
            "created_at",
            "actor",
            "agent_id",
            "event_type",
            "severity",
            "summary",
            "prev_hash",
            "event_hash",
            "payload_json",
        ]
    )
    for ev in events:
        writer.writerow(
            [
                ev.sequence_num,
                ev.id,
                ev.created_at.isoformat(),
                ev.actor,
                ev.agent_id or "",
                ev.event_type,
                ev.severity,
                ev.summary,
                ev.prev_hash,
                ev.event_hash,
                json.dumps(ev.payload_json, sort_keys=True),
            ]
        )
    return buffer.getvalue()

# TRUSTMESH — Technical Architecture & Specification

## Overview
TRUSTMESH is an enterprise AI Agent Trust, Security & Governance platform built around one principle:
**Never trust an action just because an authenticated agent requested it.**

## Monorepo Structure
```
TRUSTMESH/
├── backend/                  # FastAPI + SQLAlchemy 2.0 + Alembic + Pytest
│   ├── app/
│   │   ├── api/              # Versioned REST & WebSocket routers (/api/v1/...)
│   │   ├── core/             # Config, DB, Security (auth, hashing, CSRF, rate limit), OTel
│   │   ├── models/           # SQLAlchemy ORM models (tenant-isolated by organization_id)
│   │   ├── schemas/          # Pydantic v2 request/response contracts
│   │   └── services/         # Deterministic domain engines
│   ├── alembic/              # Database migrations
│   ├── tests/                # Unit & API integration tests (pytest)
│   ├── Dockerfile
│   └── pyproject.toml
├── frontend/                 # Next.js App Router + TypeScript + Tailwind CSS
│   ├── src/
│   │   ├── app/              # Pages for Command Center, Registry, Policy, Intent, Risk, Simulation, Execution, Vault, Brand
│   │   ├── components/       # Brand logo, AppShell, custom charts, dialogs, tables
│   │   ├── lib/              # Typed API client, auth context, WebSocket hook, formatting
│   │   └── styles/           # Obsidian Industrial Intelligence CSS tokens
│   ├── tests/                # Frontend unit/component tests
│   └── Dockerfile
├── docs/                     # Setup, security model, brand guidelines, architecture & limitations
├── docker-compose.yml        # PostgreSQL 16 + Redis 7 + Backend + Frontend
└── README.md
```

## Security Model & Boundaries
1. **Human Authentication & RBAC**: Password hashing via Argon2id / PBKDF2-SHA256 (`passlib`/`hashlib`), HMAC-SHA256 signed session tokens stored in `HttpOnly`, `SameSite=Lax` cookies plus explicit CSRF double-submit header validation on state-changing routes. Roles: `admin`, `security_operator`, `auditor`, `viewer`.
2. **Agent Identity & Credentials**: Each agent receives a verifiable cryptographic identity (`tm_agt_...` key prefix + random 256-bit secret). Only the SHA-256 digest is persisted; raw secrets are displayed once at creation/rotation. Agents authenticate via `X-Agent-Key` or signed payload headers.
3. **Deterministic Policy Authority**: Policies (RBAC + ABAC + resource/action matchers + thresholds) are the sole enforcement authority. Heuristic intent signals inform risk scoring and explainability, never bypassing deterministic rules.
4. **Isolated Simulation**: Simulation runs execute against an in-memory virtual state snapshot with `is_simulation=True` and never invoke production connectors or mutate `ExecutionRecord`s.
5. **Tamper-Evident Audit Ledger**: Every security-relevant state transition appends an `AuditEvent` chained via `SHA-256(sequence_num | prev_hash | created_at | organization_id | actor | event_type | payload_canonical)`. This provides cryptographic tamper-evidence inside the database; true immutability requires exporting or mirroring hashes to external WORM storage (documented in `docs/SECURITY.md`).

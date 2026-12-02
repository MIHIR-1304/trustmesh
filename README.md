<div align="center">

# TRUSTMESH

**Obsidian Industrial Intelligence — Next-Generation AI Agent Trust, Security & Governance Infrastructure**

*Never trust an action just because an authenticated agent requested it.*

[![Python 3.12](https://img.shields.io/badge/Python-3.12-C7F36B?style=flat-square&logo=python&logoColor=11120F)](backend/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.165-C7F36B?style=flat-square&logo=fastapi&logoColor=11120F)](backend/app/main.py)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-D8D0BE?style=flat-square&logo=nextdotjs&logoColor=11120F)](frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-D8D0BE?style=flat-square&logo=typescript&logoColor=11120F)](frontend/tsconfig.json)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-FF875B?style=flat-square&logo=postgresql&logoColor=11120F)](docker-compose.yml)

</div>

---

## Why TRUSTMESH?

Autonomous AI agents increasingly hold API keys, execute tool calls, modify infrastructure configuration, and touch production data. Traditional IAM treats an authenticated token as trusted—**TRUSTMESH** enforces a deterministic zero-trust control plane between every agent and every target resource.

> **Core Doctrine:** AI should be able to act autonomously, but never without accountability.

---

## Architecture Pipeline

```text
  [ AI Agent ] ──(X-Agent-Key / Ed25519 Identity)──▶ [ Agent Gateway / Console ]
                                                               │
                                                               ▼
  ┌────────────────────────────────────────────────────────────────────────────┐
  │ 01. Lifecycle & Identity Gate   (active vs suspended/quarantined/revoked)  │
  │ 02. Intent Intelligence         (deterministic category + signal scanner)  │
  │ 03. Risk Observatory            (traceable 0–100 score + rule evidence)    │
  │ 04. Policy Studio Authority     (priority ABAC/RBAC: allow/review/deny)    │
  └────────────────────────────────────────────────────────────────────────────┘
           │                            │                            │
        [ALLOW]                [REQUIRE_APPROVAL]                 [DENY]
           │                            │                            │
           ▼                            ▼                            ▼
  Safe Controlled Handler      Human Approval Queue          Blocked + Trust
  (+ State Snapshot)           (Execution Control)           Score Penalty
           │                            │                            │
           └────────────────────────────┴────────────────────────────┘
                                        │
                                        ▼
                      [ SHA-256 Hash-Chained Evidence Vault ]
                      (Tamper-Evident Sequential Audit Ledger)
```

---

## Platform Workspaces

| # | Workspace | Route | Capabilities |
|---|-----------|-------|--------------|
| 01 | **Command Center** | `/command` | Real-time security posture gauge, active agents & operator sessions, pending approvals, risk distribution, daily policy violation trends, and activity timeline—100% DB-derived with zero fabricated metrics. |
| 02 | **Agent Registry** | `/agents` | Register AI agents with verifiable Ed25519 identity fingerprints and one-time `tm_agt_*` API credentials, rotate/revoke keys, manage scoped permissions, enforce lifecycle transitions, and bind connectors. |
| 03 | **Policy Studio** | `/policies` | Priority-ordered RBAC + ABAC policies (`allow`, `require_approval`, `deny`), automatic overlap conflict detection, dry-run rule trace evaluator, and immutable policy version snapshots. |
| 04 | **Intent Intelligence** | `/intent` | Deterministic action classification, suspicious instruction/injection signal detection, and rule-by-rule explainable decision traces (never relying solely on LLM guesswork for enforcement). |
| 05 | **Risk Observatory** | `/risk` | Traceable 0–100 risk scores tied to concrete rule IDs and weights, historical score trajectory, agent risk profiles, and suspicious pattern counters. |
| 06 | **Simulation Lab** | `/simulation` | Isolated virtual sandbox (`isolated_environment=True`) to test hypothetical agent actions and candidate policy overrides side-by-side (**Baseline** vs **Simulated**) with zero production side effects. |
| 07 | **Execution Control** | `/execution` | Server-side RBAC-enforced human approval & denial queue, agent quarantine controls, controlled sandbox state commits, and deterministic **state rollback** for supported reversible operations. |
| 08 | **Evidence Vault** | `/vault` | Append-only SHA-256 hash-chained audit ledger (`prev_hash` → `event_hash`), full-chain cryptographic verification, and JSON/CSV audit report export. |
| 09 | **Team & Access** | `/team` | Provision organization operators (`admin`, `security_operator`, `auditor`, `viewer`), manage RBAC roles, deactivate accounts, and rotate passwords with session revocation. |
| — | **Brand & Onboarding** | `/brand`, `/onboarding` | Obsidian Industrial Intelligence design tokens (`#11120F`, `#C7F36B`, `#FF875B`, `#D8D0BE`), custom topology mark, and guided first-run deployment checklist. |

---

## Security & Engineering Guarantees

- **Zero Synthetic Data**: Newly initialized organizations start completely clean (`posture_score: null`, `0` agents, `0` policies, `0` events).
- **Zero-Trust Fail-Closed Default**: Authenticated agents without an explicit matching `allow` policy or scoped permission are denied by default.
- **No Arbitrary Shell Execution**: Controlled execution targets deterministic database-backed handlers and registered connectors only.
- **Defense-in-Depth Auth**: Salted `scrypt` password hashing, HMAC-SHA256 signed `HttpOnly` cookie sessions backed by revocable `UserSession` records, double-submit `X-CSRF-Token` validation, sliding-window rate limiting, and strict tenant isolation (`organization_id`).
- **Honest Audit Distinction**: The Evidence Vault uses sequential SHA-256 hash chaining for cryptographic tamper-evidence inside the relational database; true WORM immutability requires anchoring chain heads to external append-only object storage (see [docs/SECURITY.md](docs/SECURITY.md)).

---

## Quickstart

### Option A — Production Stack (Docker Compose: PostgreSQL 16 + Redis 7)
```bash
cp .env.example .env
# Edit .env and set a high-entropy TRUSTMESH_SECRET_KEY (32+ chars)
docker compose up --build
```
- Web Console: `http://localhost:3000`
- Backend API Docs: `http://localhost:8000/docs`

### Option B — Cloud Deploy (Render Blueprint)
This repository includes a unified [Dockerfile](Dockerfile) and [render.yaml](render.yaml) designed to deploy seamlessly on Render's free tier:
1. Push to GitHub (`main`).
2. In Render, choose **New → Blueprint**, select `MIHIR-1304/trustmesh`, and click **Apply**.
3. For persistent production storage across restarts, add `TRUSTMESH_DATABASE_URL` (e.g., from [Neon](https://neon.tech), [Supabase](https://supabase.com), or Render PostgreSQL) in the Render service's **Environment** tab. Optional `TRUSTMESH_REDIS_URL` enables multi-replica rate limiting.

### Option C — Local Development

#### 1. Backend (`FastAPI` + `uv`)
```bash
cd backend
uv sync --python 3.12
.venv/bin/alembic upgrade head        # Windows: .venv\Scripts\alembic.exe upgrade head
.venv/bin/uvicorn app.main:app --reload --port 8000
```

#### 2. Frontend (`Next.js` + `TypeScript`)
```bash
cd frontend
npm install
npm run dev
```

---

## Testing & Verification

```bash
# Backend integration & security tests (isolated in-memory SQLite)
cd backend && .venv/bin/pytest -v      # Windows: .venv\Scripts\pytest.exe -v

# Frontend component & UI primitive tests
cd frontend && npm test

# Production TypeScript + Next.js bundle check
cd frontend && npm run build
```

---

## Documentation
- [Architecture & Data Model](docs/ARCHITECTURE.md)
- [Security Model, Threat Assumptions & Limitations](docs/SECURITY.md)
- [Environment Configuration Template](.env.example)

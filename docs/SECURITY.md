# TRUSTMESH Security Model, Assumptions & Known Limitations

## Core Principle
**Never trust an action just because an authenticated agent requested it.**

## Implemented Security Controls
1. **Password Security**: Per-user salted `scrypt` (N=16384, r=8, p=1) with constant-time comparison (`hmac.compare_digest`).
2. **Session & CSRF Protection**:
   - Sessions are backed by server-side `UserSession` records (supporting immediate revocation on sign-out) and signed with HMAC-SHA256.
   - Tokens are issued in `HttpOnly`, `SameSite=Lax` cookies (`tm_session`).
   - State-changing requests using cookies require matching `X-CSRF-Token` against `session.csrf_token` (`tm_csrf` double-submit pattern).
3. **Role-Based Access Control (RBAC)**: Enforced server-side via `require_roles(...)` across every endpoint. Frontend controls are strictly presentation.
4. **Tenant Isolation**: Every domain model carries `organization_id` and every query filters explicitly by the authenticated user's `organization_id`.
5. **Agent Identity & Secret Storage**:
   - Each registered agent receives an Ed25519 public key identity (`identity_fingerprint`) and a `tm_agt_...` API credential.
   - Only the SHA-256 hash of the agent API credential is persisted; raw credentials are displayed once at creation/rotation.
6. **Deterministic Enforcement Authority**:
   - Intent signals (`shell_injection_pattern`, `prompt_override_marker`, etc.) feed risk scoring and operator review.
   - Deterministic ABAC/RBAC priority policies and lifecycle boundaries (`active` vs `quarantined`/`revoked`) enforce `allow`, `require_approval`, or `deny` (fail-closed zero-trust default).
7. **Command Execution Safety**:
   - TRUSTMESH never executes arbitrary shell commands from agent payloads.
   - Controlled execution targets deterministic handlers (`SandboxStateRecord` key-value/config store and explicitly registered connectors).
8. **Rate Limiting & Security Headers**:
   - Sliding-window rate limiting on API and stricter limits on authentication endpoints.
   - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).

## Known Limitations & Assumptions
1. **Tamper-Evident vs. WORM Immutable Audit Storage**:
   - `AuditEvent` uses sequential SHA-256 hash chaining (`prev_hash` -> `event_hash`) inside the relational database. This provides cryptographic tamper-evidence (any modification invalidates downstream hashes), **not** hardware/WORM immutability against a compromised database superuser. For regulatory WORM guarantees, periodically anchor or export chain heads to external append-only object storage (e.g., S3 Object Lock).
2. **Local Single-Node Rate Limiter Fallback**:
   - When `TRUSTMESH_REDIS_URL` is unset, rate limiting uses an in-process sliding window. Multi-replica production deployments should configure Redis.
3. **External Connector Dispatch**:
   - Without an external connector configured, authorized non-sandbox actions record an audited dry dispatch rather than calling external infrastructure.

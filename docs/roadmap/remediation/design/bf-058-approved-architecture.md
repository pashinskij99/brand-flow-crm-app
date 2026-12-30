# BF-058 — Approved architecture decision record

**Status: APPROVED by project owner, 2026-12-29.** This record supersedes the
pending external gate for BF-058's store decision. It does **not** replace the
independently required security review (S review) before merge, nor any
operator review of live deployment.

## Approved decisions

- **Store**: PostgreSQL as the shared OAuth session storage.
- **Adapter**: `connect-pg-simple` for `express-session`.
- **Dependencies**: installation of `connect-pg-simple`, `pg` (already
  present as a Prisma adapter dependency, v8.23.1) and required TypeScript
  types is authorized if compatible.
- **No Redis infrastructure.**
- **Deployment model**: multiple NestJS workers sharing the same PostgreSQL
  primary database; shared session secrets across workers.
- **OAuth session lifetime**: 10 minutes (unchanged).
- **Storage**: dedicated `oauth_sessions` table.
- **Migration**: explicit additive database migration; automatic runtime
  table creation **disabled**.
- **Cleanup**: expired session cleanup enabled.
- **Fallback**: **no production MemoryStore fallback.**

## Failure policy

- Fail closed when the session store is unavailable.
- Return a sanitized recoverable service error.
- Never issue authentication credentials without successful OAuth state
  verification.
- Require a fresh OAuth attempt after an ambiguous callback failure.
- Do not silently fall back to in-memory storage.
- Remaining database failover assumptions are documented in the
  implementation notes (single consistent PostgreSQL primary; a primary
  failover may lose in-flight OAuth sessions — acceptable, users retry).

## Security requirements

- Preserve Passport OAuth state verification.
- Preserve HttpOnly cookies and CSRF protection.
- Preserve existing Google account linking.
- Preserve existing access and refresh JWT architecture.
- OAuth state must be consumable **at most once**, including concurrent
  callbacks across workers. `connect-pg-simple`'s default session
  read/update is not atomic by itself; the implementation adds an atomic
  consumption mechanism using approved existing security primitives
  (conditional SQL update, mirroring the `AccountLinkingIntent` pattern).
- Reject overlapping OAuth attempts within the same browser session with
  HTTP 409 without overwriting the existing valid attempt.
- Never log authentication credentials or OAuth secrets.

## Remaining external approvals

- **Independent S review** before merge (per BF-058 card) — still required.
- **Migration execution** against any real database — operator gate; the
  migration is drafted only in this repository.
- **BF-061 continuation contract** — separately gated; this approval covers
  BF-058's store only.

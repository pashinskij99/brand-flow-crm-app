# Session lifetime alignment and logout-all — implementation notes and open decisions

## Implemented (this change)

### Shared validated lifetime policy

`back/src/auth/session-lifetime.policy.ts` derives every session
credential lifetime from the configured JWT TTLs with explicit unit
normalization (vercel/ms strings → milliseconds):

- access cookie maxAge = `JWT_ACCESS_EXPIRES_IN` (default `15m`)
- refresh cookie maxAge = `JWT_REFRESH_EXPIRES_IN` (default `7d`)
- DB refresh-session expiry = issuance time + refresh JWT TTL

Previously the cookie maxAges (15m/7d) and the DB refresh expiry (7d,
hardcoded twice in `session.service.ts`) were constants: configuring
`JWT_ACCESS_EXPIRES_IN=30m` produced a valid 30-minute JWT in a cookie
that died at 15 minutes. All issuers now pass the policy values:
login, Google callback, password-link confirmation, invitation
registration and refresh rotation. Access and refresh durations remain
distinct. Rotation semantics are unchanged (absolute refresh TTL from
each issuance; the old session is revoked and a new row created in one
transaction). Verification and OAuth-state TTLs are untouched.

### Refresh error mapping

- Malformed/expired/wrong-secret refresh JWTs (jsonwebtoken errors)
  now map to the standard 401 auth rejection instead of surfacing as
  500s.
- A rotation failure whose cause is "already consumed or revoked"
  remains 401.
- Any other rotation failure (DB outage, constraint violation)
  propagates as a sanitized server error — never a false "invalid
  credentials". The transaction rolls back, so no partial rotation
  survives; the browser keeps its cookies and the existing single-
  flight refresh can retry after the outage without duplicate
  rotation.

### "Запам'ятати мене" (remember me) — REMOVED, reversible

No approved remember-me policy exists anywhere in the task cards,
gates or audit. The checkbox was a no-op: the form schema carried
`remember` but the login call sent only `{email, password}`, and the
backend `LoginDto` has no such field. The misleading control was
removed from the login form; session defaults (15m/7d) are unchanged.
**Reversible UI decision**: restore the checkbox only after a policy
is approved and wired through the DTO, session creation and rotation.
No longer TTL was invented.

## Open decisions (owner approval needed)

### Logout-all access window

`POST /auth/logout-all` revokes all refresh sessions for the user and
clears cookies. Access JWTs are stateless (`JwtStrategy` validates
signature + type + user eligibility only; no denylist), so **existing
access tokens remain valid until their natural expiry — at most
`JWT_ACCESS_EXPIRES_IN` (default 15 minutes) after logout-all**. A
device holding a valid access token can keep making authenticated
requests in that window; it simply cannot refresh afterwards.

Immediate invalidation would require one of:

1. a server-side denylist checked on every request (adds a DB read to
   the hot path and infrastructure for cleanup), or
2. shortening the access TTL further, or
3. a token-version/epoch column on the user row bumped by logout-all
   and embedded in the JWT (adds a per-request user read — already
   performed by `validateUserById` — plus a schema change).

No approved contract specifies any of these, so the current behavior
is preserved. **Decision needed**: accept the ≤15-minute residual
access window, or approve one of the mechanisms above.

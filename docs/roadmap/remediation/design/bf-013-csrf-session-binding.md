# BF-013 design note — Bind CSRF proof to the active browser session

**Status: DRAFT — external design gate PENDING.** This note is a proposal for
independent review. No runtime behavior has been changed. Nothing here is
approved until an independent reviewer and the owner sign off, per
[gates.md](../gates.md#bf-013) and the card's merge-review requirement.

## 1. Current state (characterized, not changed)

- Issuance: `GET /auth/csrf-token` ([auth.controller.ts](../../../back/src/auth/auth.controller.ts))
  generates `randomBytes(32)` per call, sets a non-HttpOnly `csrf_token`
  cookie (`Path=/`, 1 h) and returns the same value in JSON. The browser
  client keeps it in memory ([browser-api.ts](../../../front/src/shared/api/client/browser-api.ts)).
- Validation: [csrf.middleware.ts](../../../back/src/common/security/csrf/csrf.middleware.ts)
  compares cookie vs `x-csrf-token` header for state-changing methods,
  skipping `PUBLIC_PATHS` (login, register, forgot/reset, resend-verification,
  verify-email, google, google/callback).
- **Gap (the finding):** the pair proves nothing about *which session*
  issued it. Any same-origin page can read the cookie; a pair obtained
  before login remains valid after login, logout and account switches.
- Client recovery: single-flight CSRF renewal (one renewal per failed
  request, one renewal inside refresh) and single-flight refresh already
  exist and must be preserved.

## 2. Proposed binding model (for review — not implemented)

Two-phase binding using only existing primitives (signed cookie via the
established `getSessionCookieOptions` helper, `node:crypto`, no new storage):

- **Anonymous phase (pre-login):** bind the CSRF token to an opaque
  anonymous session id: `csrf_token = base64(random32)` and a separate
  HttpOnly `csrf_binding` cookie containing
  `HMAC(secret, anonymousId || csrfToken)`. Validation recomputes the MAC.
  This prevents a leaked pair from another browser profile from being
  replayed, without requiring a server-side session store.
- **Authenticated phase:** on login/refresh/registration the server rotates
  the pair and rebinds the MAC to the **access-token jti** (already present
  in refresh tokens; add `jti` to access tokens — additive, no contract
  change to consumers). Validation: header === cookie AND
  `HMAC(secret, accessJti || csrfToken) === csrf_binding`.
- **Identity transitions:** login, refresh rotation, logout, logout-all and
  change-password each clear or rebind `csrf_binding`; the client's
  existing single-flight renewal acquires the next pair on demand.
- **Access expiry during refresh:** refresh is CSRF-protected today and
  stays so; the client's existing one-CSRF-renewal-inside-refresh loop is
  unchanged and remains independent of access-session refresh logic.

## 3. Exempt routes (unchanged)

`PUBLIC_PATHS` stay exempt: login, register, forgot/reset-password,
resend-verification, verify-email, google, google/callback. Rationale:
these either carry their own single-use proof (tokens) or precede any
session. OAuth `state` verification remains separate and untouched.

## 4. Rollout and compatibility

- Additive cookies only; old clients that send a bare pair get one
  renewal cycle (existing `_csrfRetried` path) then succeed — no
  coordinated deploy requirement, though same-day deploy is preferred.
- No response JSON ever contains session credentials; `csrf_token`
  cookie stays non-HttpOnly (double-submit requirement), `csrf_binding`
  is HttpOnly.
- No new dependencies, storage, or cryptography beyond `node:crypto`
  HMAC — per the card's excluded scope.

## 5. Negative tests required by the card (for the implementing task)

Two synthetic cookie jars; assert rejection **before any service call**:
1. valid pair passes;
2. missing/invalid pair → 403 `CSRF_TOKEN_INVALID`;
3. session A's pair with session B's cookies → 403;
4. stale pair after logout / account switch → 403, then renewal succeeds;
5. refresh rotation rebinds; concurrent expiry shares one renewal;
6. exempt routes unaffected; safe methods unaffected.

## 6. Open questions for the independent reviewer

1. Is anonymous-phase binding worth the added cookie, or should the
   anonymous phase remain unbound (current behavior) and binding start
   only at first session issuance?
2. Should `csrf_binding` rotate on every refresh or only on identity
   transitions (login/logout/password change)?
3. TTL alignment: 1 h CSRF cookie vs 15 min access token — align to
   which?
4. Confirm the exempt list is complete for the restricted verification
   session (verification-status/resend-verification are currently
   protected — correct?).

# BF-058 / BF-061 · Decision request: OAuth state store and invitation continuation contract

**Status: awaiting owner approval.** Neither the production session store (BF-058
external gate) nor the invitation continuation contract (BF-061 external gate) is
documented as approved anywhere in `docs/`, `gates.md`, `review.md` or the design
note [bf-061-invitation-review.md](bf-061-invitation-review.md), which is explicitly
"Proposed for review". Until both are approved, no runtime protocol change is made;
step 02 of the current task is blocked on this decision.

## 1. Current infrastructure (verified in code)

- **Passport state store**: `back/src/main.ts` mounts `express-session` with
  `name: 'oauth_session'`, `sameSite: 'lax'`, `maxAge: 10 * 60 * 1000`, and **no
  explicit `store` option** — the default in-memory `MemoryStore`. State survives a
  callback only if it lands on the same worker process. Worker restart or a
  multi-instance deployment breaks every in-flight Google sign-in.
- **Passport state slot**: `passport-google-oauth20` with `state: true` keeps one
  outstanding state per provider per browser session (`req.session['oauth:google']`).
  A second start in the same browser session overwrites the first.
- **Invitation reference**: `Invite.tokenHash` (SHA-256 of the raw email-link token,
  `back/src/auth/services/invite-token.util.ts`). Preview
  (`InvitationsPreviewController.preview`) and acceptance
  (`InvitationsAcceptController.accept` → `InvitationAcceptanceService`) both resolve
  the invitation **only from the raw token in the request body**. A resend rotates
  `tokenHash`; the old link dies.
- **Google callback**: `AuthController.googleAuthCallback` issues session cookies and
  redirects to `FRONTEND_URL/auth/callback`. The frontend resolver
  (`resolvePostAuthDestination`) reads profile/onboarding/memberships. **No
  invitation reference is carried on either path.**
- **Password conflict**: `startLinkingFlow` creates an `AccountLinkingIntent`
  (10-minute TTL, secret hash + browser fingerprint cookie, single-use consume) and
  redirects to `/auth/link-google`. The intent schema stores
  `userId/provider/providerAccountId/sessionFingerprint` — **no invitation field**.
- **Proxy**: all browser traffic goes through the same-origin Next `/api` proxy
  (`front/src/app/api/[...path]/route.ts`), which rewrites cookie `Path` to `/api…`
  and forwards `x-csrf-token`. CSRF is enforced by
  `back/src/common/security/csrf/csrf.middleware.ts` for state-changing methods
  except `PUBLIC_PATHS`.
- **Existing precedent for server-side single-use intents**: the
  `AccountLinkingIntent` table (Prisma) with conditional `updateMany` consumption —
  a proven pattern that works across workers without new infrastructure.

## 2. Feasible options

### Option A — Prisma-backed continuation table (recommended)

Store the continuation in a new Prisma table (e.g. `OAuthContinuation`), mirroring
the proven `AccountLinkingIntent` pattern: opaque 32-byte secret (only its SHA-256
persisted), browser fingerprint cookie binding, conditional single-use consumption,
`expiresAt` with opportunistic cleanup. No new infrastructure, driver or service.

- Pros: works across workers immediately; transactional; no deployment dependency;
  reuses an audited pattern; testable with the existing mocked-Prisma unit setup.
- Cons: adds one table/migration (needs approval per BF-058's "approved store" gate
  — this document is that request); does not by itself fix the in-memory
  `express-session` Passport state store.

### Option B — Shared session store for express-session (e.g. Redis via connect-redis)

Wire an operator-approved production `store` into `express-session`.

- Pros: fixes BF-058's root cause (state survives worker changes) for Passport
  state itself; the continuation could then live in the same session.
- Cons: requires a new deployment dependency (Redis or equivalent), adapter
  approval, failover policy and operational ownership — exactly the external gate
  BF-058 defers. Not implementable without operator decisions and infrastructure.

### Option C — Continue in the in-memory session only

- Rejected: single-worker assumption; fails the BF-058 acceptance criterion
  ("state created on one supported worker can be validated on another").

**Recommendation**: Option A for the invitation continuation (BF-061), with the
Passport state store (BF-058) resolved separately by the operator — either Option B
when the deployment store is approved, or an explicit single-worker deployment
decision recorded. The continuation in Option A is deliberately independent of the
Passport state store, so BF-061 does not have to wait for the store decision, but
the gate text requires both approvals to be explicit.

## 3. Proposed continuation contract (for approval)

### Preparation (from the invitation page, before Google start)

`POST /api/invitations/prepare-google` (Nest: `invitations/prepare-google`)

- **Auth**: public route, but CSRF-protected (cookie+header pair, same as other
  non-public POSTs — it must NOT be added to `PUBLIC_PATHS`).
- **Request**: `{ "token": "<raw email-link token>" }` (same DTO shape as preview).
- **Behavior**: hash the token, resolve the invitation by `tokenHash`, require
  `PENDING` status and a preview-eligible state (`REGISTER_REQUIRED` or
  `LOGIN_REQUIRED` for an anonymous browser). Record **only the existing digest**
  (`tokenHash`) as the lookup reference — this pins the exact version and survives
  resend detection (a resent invitation no longer matches). Never store or return
  the raw token. Bind to a fresh opaque browser fingerprint cookie (same pattern as
  `google_link_fp`).
- **Response**: `{ "flowHandle": "<opaque 32-byte hex>" }` plus the HttpOnly
  fingerprint cookie scoped to `/api/auth/google`. No invitation fields, no token.
- **TTL**: `min(invitation.expiresAt, now + 10 min)` — bounded by both the
  invitation expiry and the OAuth window.
- **Overlap policy (needs explicit decision)**: the installed Passport state store
  has one outstanding state slot per provider per browser session. The smallest
  contract **rejects an overlapping Google start in the same browser session** while
  an invitation flow is active (409), before any Passport state is replaced. Separate
  browser sessions proceed independently. *Decision needed: is rejecting the
  same-browser overlap acceptable, or must two tabs both complete?* (Two-tab support
  requires either Option B or per-attempt state keys — larger change.)

### Redemption (Google callback, after Passport success)

- After the normal `googleLogin` eligibility checks, the callback redeems the
  continuation **exactly once** (conditional `updateMany` on
  `consumedAt: null, expiresAt > now`, matching the fingerprint cookie).
- **Password conflict branch**: the pending handoff is bound to the exact
  `AccountLinkingIntent` created by `startLinkingFlow` (add the continuation
  reference to the intent), and is redeemed only after successful password
  confirmation in `google/link/confirm`.
- **Outcomes** (both branches): redirect to the fixed internal invitation review
  destination, or the existing ordinary post-auth resolver when no continuation was
  active. A failed invitation lookup yields a neutral "invitation unavailable"
  state — never an error leak.
- **No brand or membership write occurs at redemption.** Membership is created only
  by the existing transactional acceptance path.

### Review and acceptance

- The redeemed handoff is exchanged for short-lived server-side review state bound
  to the browser and the authenticated user (same table, second row or a state
  field; TTL = invitation expiry, max 30 min).
- Review page reloads fetch a projection via authenticated same-origin GET
  (`invitations/review`), resolving the invitation by the stored digest and
  rechecking brand, status, expiry, recipient email and account eligibility. Only
  existing recipient-facing preview fields are returned.
- Acceptance: authenticated CSRF-protected `POST /invitations/accept-review`
  resolving the bound reference server-side and reusing the existing
  `InvitationAcceptanceService` transaction (seat checks, email match, conditional
  consume). Concurrent clicks yield at most one membership.
- **Neither the redirect nor the browser ever sees the raw email-link token.**

### Lifecycle / cleanup

- Created at preparation; consumed at redemption (once); superseded by review state;
  retired at acceptance, cancellation (including linking cancellation), terminal
  denial, recipient mismatch or expiry.
- Expiry enforced at every lookup; opportunistic `deleteMany(expiresAt < now)`
  cleanup like `cleanupExpiredIntents`.
- Replay, cross-account redemption, expired/revoked invitation: all rejected with
  neutral errors; redacted diagnostics only (event names, no bodies/handles).

## 4. Decisions still needed from the owner

1. **BF-058 store**: approve Option A (Prisma table) as the continuation store, and
   separately decide the production `express-session` store (Option B dependency) or
   record an explicit single-worker deployment decision.
2. **Continuation contract**: approve the fields, TTL, single-consumption and
   return path in §3 (this satisfies the BF-061 external gate).
3. **Same-browser overlap**: accept rejection of an overlapping Google start in the
   same browser session (smallest contract), or require two-tab completion (larger
   change, needs Option B or per-attempt state).
4. **Migration**: approve drafting the Prisma migration for the continuation table
   (+ optional invitation reference on `AccountLinkingIntent`).

## 5. How to resume review without exposing a raw token

The browser holds only the opaque `flowHandle` (never the email-link token). After
Google returns, the backend resolves the invitation by the **stored digest** and
redirects to the fixed internal review page. The review page revalidates through
authenticated same-origin API calls; the raw token is never placed in a URL, cookie,
log or provider state. A user who loses the flow (cancellation, expiry, wrong
account) simply reopens the original email link — the link itself remains the only
carrier of the raw token, exactly as today.

## 6. Evidence attached to this request

- Characterization tests (this change):
  `back/src/auth/invitation-google-continuation.characterization.spec.ts` — pins the
  current behavior the contract will change: the Google callback and linking intent
  carry no invitation reference; preview/accept resolve only from the raw token.
- Failing frontend expectations (pre-existing, unchanged):
  `front/src/app/invite/[token]/google-entry.test.tsx` — both cases fail because no
  Google button exists on the invitation page yet; they specify the preparation
  request (same-origin POST, CSRF header, token in body, never in URL) and are the
  two test paths step 02 must satisfy.

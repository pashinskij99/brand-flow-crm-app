# BF-028 (resend quota) — Smallest proposed change for approval

**Status: PROPOSAL — no runtime changes made.** The hourly email-verification
resend limit is currently an **in-memory** sliding window
(`ResendRateLimiter` in `email-verification.service.ts`, module-level
singleton). It resets on every process restart and is not shared between
instances. No approved shared storage exists in this repository (no Redis
dependency, no custom `ThrottlerStorage`, PostgreSQL via Prisma only).

## Current semantics (preserved by the proposal)

- Scope: per **userId** (not IP) — the resend endpoint runs behind the
  restricted verification session.
- Limit: `RESEND_HOURLY_LIMIT = 10` per rolling 60-minute window.
- Cooldown: 60 s between resends, enforced atomically in the transaction
  against `verificationTokenSentAt` (this part is already durable).
- Exceeded limit → `ResendCooldownError` (400) with `retryAfterSeconds`
  computed from the oldest tracked attempt.
- Delivery failure → cooldown rolled back, honest 503; the token stays
  valid. Unchanged.
- Privacy: no email or token in logs. Unchanged.

## Proposed change (smallest, for approval)

Reuse the **existing PostgreSQL** (no new service, no new dependency) with
one additive table:

```prisma
model VerificationResendAttempt {
  id        String   @id @default(uuid())
  userId    String
  createdAt DateTime @default(now())
  @@index([userId, createdAt])
}
```

Enforcement, inside the existing resend transaction:

1. `DELETE FROM verification_resend_attempt WHERE userId = ? AND
   createdAt < now() - 1 hour` (window prune).
2. `SELECT count(*) ... WHERE userId = ? AND createdAt > now() - 1 hour`
   with `SELECT ... FOR UPDATE` or a brand-style advisory lock keyed by
   userId to serialize concurrent resends.
3. If count ≥ 10 → `ResendCooldownError` with `retryAfterSeconds` derived
   from the oldest row (same contract as today).
4. Otherwise `INSERT` the attempt **in the same transaction** as the
   token rotation, so a failed write rolls the attempt back (no quota
   consumed on failure).
5. Delivery failure rolls back the whole transaction including the
   attempt — matching today's cooldown-rollback behavior.

Properties: durable across restarts, shared across instances, atomic
under concurrency, same public contract (`retryAfterSeconds`, 400 code,
cooldown, privacy). Migration is additive; drafting requires the
repository migration policy (BF-041 decision tree) and database-owner
approval per the root instructions.

## Alternative (if the operator prefers no schema change)

Keep the in-memory limiter but document it as best-effort; the 60-second
durable cooldown plus the endpoint-level `@Throttle` (3/h) already bound
abuse. This is weaker than the table but requires no migration. **Owner
must choose.**

## Tests to add once approved

Controlled clock (`vi.useFakeTimers`), fake mail, synthetic userIds:
- boundary: 10th attempt passes, 11th → 400 with `retryAfterSeconds`;
- window reset: an attempt older than 1 h no longer counts;
- concurrent sends: two parallel resends → one commits, quota +1 only;
- restart/two-instance simulation: fresh service instance sees the same
  persisted count (the point of the change);
- delivery failure: attempt rolled back, quota unchanged;
- cooldown still enforced independently.

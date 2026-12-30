# Trial policy decision table — PROPOSED, for owner review

**Status: proposal only.** Only the **finite five-seat limit including the
owner** is confirmed. Every other term below is unresolved (BF-045/047/049
external gates pending). Nothing has been implemented from this table; no
dates were assigned and no billing invented.

## Confirmed

| Term | Value |
|---|---|
| Trial seat limit | 5 total, **including the owner** (schema default `seatLimit: 5`; brand creation provisions brand + owner membership + subscription atomically) |

## Unresolved — decision table

| # | Term | Options | Recommendation (PROPOSED) |
|---|---|---|---|
| 1 | Trial start event | (a) brand creation timestamp; (b) owner's first login; (c) explicit activation | (a) `Brand.createdAt` — already recorded, deterministic, matches "provision a finite trial when creating a brand" |
| 2 | Duration | (a) 14 days (audit proposal); (b) 7; (c) 30 | (a) 14 days, per the audit proposal — needs explicit confirmation |
| 3 | Expiry boundary | (a) inclusive (`trialEndsAt <= now` = expired); (b) exclusive | (a) inclusive — a trial ending at T is expired at exactly T |
| 4 | Allowed actions after expiry | (a) full read-only (all tenant writes denied); (b) read-only + owner may revoke invitations; (c) read-only + sign-in/logout/recovery only | (b) — read-only, but the owner can still revoke pending invitations (hygiene without admitting seats); needs the BF-049 safety-exception matrix confirmed |
| 5 | Explicit unlimited plans | (a) keep `-1` sentinel as the only unlimited representation; (b) a dedicated boolean column | (a) — the sentinel already exists and is now distinguished from missing rows by the shared `resolveCapacity` result |
| 6 | Missing subscription row (reads) | (a) legacy unlimited display until backfill; (b) 503 unavailable-plan | (a) now, (b) after backfill — implemented as the shared typed result with `MissingPlanError` ready for the strict switch |
| 7 | Missing subscription row (new seats) | (a) legacy admission until backfill; (b) block new seats | (b) is the BF-048 target — `assertAvailableSeatStrict` is implemented and tested; rollout requires the operator's completed backfill reconciliation |
| 8 | Legacy-brand migration | (a) insert-only five-seat trials with `trialEndsAt = backfill date + 14d`; (b) backdate to `Brand.createdAt + 14d`; (c) expired-on-arrival for old brands | (b) — preserves real entitlement timing; over-limit brands flagged privately, no automatic member removal (BF-047 requires the owner to supply the dates) |
| 9 | Over-limit legacy brands | (a) flag only; (b) block new seats only; (c) remove members | (a)+(b) — flag in the reconciliation report and block new seats; never (c) |

## What is already implemented (independent of the table)

- **Shared typed capacity result** (`resolveCapacity`): `unlimited` /
  `limited` / `missing` — read and admission decisions derive from one
  function and can no longer disagree; nothing mutates during reads.
- **`MissingPlanError`** (recoverable 503, code `SUBSCRIPTION_PLAN_MISSING`)
  and **`assertAvailableSeatStrict`**: the BF-048 target behavior, tested
  with synthetic fixtures, awaiting the operator's backfill completion to
  become the active admission rule.
- Legacy behavior (missing row → unlimited) is preserved behind the
  existing methods so **no existing user is locked out by guesswork**.
- Brand creation already provisions brand + owner + five-seat subscription
  atomically (BF-046 satisfied for new brands).

## What remains open (do not claim fixed)

- BF-045: no `trialEndsAt` representation exists yet — blocked on terms
  1–3 above.
- BF-047: no backfill draft — blocked on term 8 (owner-supplied legacy
  dates) and the reviewed historical migration branch.
- BF-048 rollout: the strict missing-plan behavior is coded and tested but
  **not active** — blocked on the operator's completed backfill
  reconciliation.
- BF-049: no expiry enforcement on tenant writes — blocked on the term 4
  safety-exception matrix.

# Onboarding API Contracts

Implemented onboarding endpoints, request/response examples, and frontend
integration requirements. All browser traffic goes through the same-origin
Next `/api` boundary; Nest is private in production.

## Overview

Onboarding has two independent levels:

- **User-level** — account-wide progress stored on `User.onboardingCompletedAt`.
  Steps: `VERIFY_EMAIL`, `CREATE_BRAND`, `COMPLETED`.
- **Brand-level** — per-brand progress stored on
  `Brand.onboardingCompletedAt`, `Brand.novaPoshtaSkippedAt`,
  `Brand.instagramSkippedAt`. Steps: `CONNECT_NOVA_POSHTA`,
  `CONNECT_INSTAGRAM`, `COMPLETED`.

Step statuses: `PENDING`, `COMPLETED`, `SKIPPED`, `UNAVAILABLE`.

## Endpoints

### `GET /onboarding/status`

Authenticated user-level onboarding status.

**Auth:** JWT (HttpOnly access cookie). No brand context required — works
for users with zero memberships.

**Response `200`:**

```json
{
  "completed": false,
  "currentStep": "CREATE_BRAND",
  "canSkip": true,
  "steps": [
    { "step": "VERIFY_EMAIL", "status": "COMPLETED" },
    { "step": "CREATE_BRAND", "status": "PENDING" },
    { "step": "COMPLETED", "status": "PENDING" }
  ]
}
```

Rules:

- Unverified user → `currentStep: "VERIFY_EMAIL"`, `canSkip: false`.
- Verified user without a brand → `currentStep: "CREATE_BRAND"`,
  `canSkip: true`.
- User with any membership (including invited members) or with
  `onboardingCompletedAt` set → `currentStep: "COMPLETED"`,
  `completed: true`. Invited members are never forced to create a brand.

### `POST /onboarding/skip-brand`

Marks brand creation as skipped for a verified, brandless user. Sets
`User.onboardingCompletedAt`. Idempotent.

**Auth:** JWT. **Body:** none.

**Errors:**

- `400` — unverified user, or user already has a brand membership.
- `404` — user not found.

**Response `200`:** updated status, same shape as `GET /onboarding/status`
with `currentStep: "COMPLETED"` and the `CREATE_BRAND` step `SKIPPED`.

The user can still create a brand (`POST /brands`) or accept an invitation
later.

### `POST /brands`

Creates a brand owned by the authenticated user.

**Auth:** JWT. **Body:**

```json
{ "name": "Acme Corp" }
```

**Rules:**

- Only verified users can create brands (`400` otherwise).
- Brand name must be non-empty and produce a non-empty slug (`400`).
- Slug must be unique (`409`); concurrent duplicates map to `409`.
- Creates brand + OWNER membership + five-seat subscription atomically.
- Sets `User.onboardingCompletedAt` if not already completed.
- `Brand.onboardingCompletedAt` stays `null` (brand onboarding incomplete).
- A user may own multiple brands.

**Response `201`:**

```json
{ "id": "<uuid>", "name": "Acme Corp", "slug": "acme-corp", "role": "OWNER" }
```

### `GET /brands/:brandId/onboarding`

Brand-level onboarding progress, resolved independently per brand.

**Auth:** JWT + membership of `:brandId` (any role). Cross-brand access →
`403`.

**Response `200`:**

```json
{
  "brandId": "<uuid>",
  "completedAt": null,
  "completed": false,
  "currentStep": "CONNECT_NOVA_POSHTA",
  "steps": [
    { "step": "CONNECT_NOVA_POSHTA", "status": "PENDING" },
    { "step": "CONNECT_INSTAGRAM", "status": "UNAVAILABLE" },
    { "step": "COMPLETED", "status": "PENDING" }
  ]
}
```

Rules:

- New brand → `currentStep: "CONNECT_NOVA_POSHTA"`.
- Nova Poshta skipped → `currentStep: "CONNECT_INSTAGRAM"`.
- Both integrations skipped → `currentStep: "COMPLETED"`,
  `completed: true`.
- Previously completed onboarding remains completed.

### `POST /brands/:brandId/onboarding/skip-nova-poshta`

Persists `Brand.novaPoshtaSkippedAt`. Idempotent (existing timestamp never
overwritten). Returns updated brand onboarding progress.

**Auth:** JWT + `OWNER` of `:brandId`. **Body:** none.

**Errors:** `403` (not owner / not a member), `404` (brand not found),
`400` (onboarding already completed).

### `POST /brands/:brandId/onboarding/skip-instagram`

Persists `Brand.instagramSkippedAt`. Requires the Nova Poshta step to be
resolved first (`400` otherwise). Idempotent. When both integrations are
resolved, onboarding completes automatically and
`Brand.onboardingCompletedAt` is persisted.

**Auth:** JWT + `OWNER` of `:brandId`. **Body:** none.

**Response `200`:** updated brand onboarding progress (same shape as the
GET endpoint).

### `POST /brands/:brandId/onboarding/complete`

Explicit completion. Only valid when both integration steps are resolved
(`400` otherwise). Persists `Brand.onboardingCompletedAt`. Idempotent.

**Auth:** JWT + `OWNER` of `:brandId`. **Body:** none.

## Registration and invitations

- `POST /auth/register` creates only a user (no brand, no membership).
  New users have `onboardingCompletedAt = null`.
- New Google users are created without a brand or membership and follow
  the same onboarding flow.
- Invitation registration (`POST /auth/register-invitation`) and
  invitation acceptance create the invited membership and complete
  user-level onboarding (`User.onboardingCompletedAt`) without creating
  an additional brand. Existing progress is never overwritten.

## Frontend integration requirements

1. **Same-origin boundary.** All calls go through the Next `/api` proxy to
   the private Nest backend. Never call Nest directly from the browser.
2. **Credentials.** Access/refresh tokens are HttpOnly cookies; send
   `credentials: 'include'` and follow the existing CSRF contract for
   state-changing requests.
3. **Drive UI from `GET /onboarding/status`.** Render the current step
   from `currentStep`; use `canSkip` to show the "skip" control only when
   it is actionable.
4. **Brand onboarding.** After brand selection, use
   `GET /brands/:brandId/onboarding` for progress and the three mutation
   endpoints for skip/complete actions. Treat `403` as denial (wrong
   brand or insufficient role) and `400` as an invalid transition —
   re-fetch status rather than retrying.
5. **Idempotency.** All mutation endpoints are idempotent; a repeated
   request returns the current progress instead of failing. Do not
   disable the UI after a network error without re-fetching status.
6. **Empty memberships are valid.** `memberships: []` in auth responses
   is a normal state for a brandless user; do not treat it as an error.
   Redirect such users to onboarding instead of a brand dashboard.
7. **No client-side authorization.** Role and membership data in
   responses is display-only; the backend enforces all authorization.

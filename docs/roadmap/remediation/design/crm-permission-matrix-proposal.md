# Proposed CRM permission matrix — UNAPPROVED, for owner review

**Status: proposal only.** No CRM module (customers, orders) exists in the
codebase yet, and no customer/order permission decision is recorded in the
task cards, gates or audit. This matrix is a starting point for the owner's
decision. Nothing here grants any permission; no code was changed for it.

## Context

- The backend is the authorization authority: every tenant read/write is
  scoped to the selected brand through verified membership
  (`BrandAuthGuard` + `BrandRoles`).
- Current enforced restrictions (unchanged by this proposal): team settings,
  member roster, invitation lists and seats are OWNER-only; brand onboarding
  reads/writes are OWNER-only (shared predicate in the frontend resolver and
  gate); MEMBER is generic and gets only explicitly granted permissions.
- The product spec's MVP slice: owner creates/finds a customer, creates a
  manual order, finds and updates it after reload; another brand cannot view
  or change either.

## Proposed matrix (per selected brand)

| Capability | OWNER | MANAGER | MEMBER |
|---|---|---|---|
| Customer list | ✔ | ✔ | ✔ |
| Customer read | ✔ | ✔ | ✔ |
| Customer create | ✔ | ✔ | ✖ |
| Customer update | ✔ | ✔ | ✖ |
| Customer delete | ✔ | ✖ | ✖ |
| Customer export | ✔ | ✖ | ✖ |
| Order list | ✔ | ✔ | ✔ |
| Order read | ✔ | ✔ | ✔ |
| Order create (manual) | ✔ | ✔ | ✖ |
| Order update | ✔ | ✔ | ✖ |
| Order delete | ✔ | ✖ | ✖ |
| Order export | ✔ | ✖ | ✖ |

Rationale sketch (for the owner to confirm or override):

- **Read/list for all roles**: members need to see customers/orders to do
  their work; all queries remain brand-scoped.
- **Create/update for MANAGER**: day-to-day operational work.
- **Delete/export OWNER-only**: irreversible or bulk data-removal actions
  concentrate with the brand owner.
- **MEMBER**: no writes by default (explicit-permission principle); grant
  per-capability later if a confirmed matrix requires it.

## Decisions needed

1. Confirm or amend each cell above.
2. Whether MANAGER may delete customers/orders, or deletion stays
   OWNER-only (as proposed).
3. Whether exports exist at all in the MVP slice (the spec excludes
   reporting; exports may be out of scope entirely).
4. Whether MEMBER gets any explicit per-user permission overrides, or the
   role is purely read-only until a confirmed matrix says otherwise.

Until the owner approves a matrix, no CRM module should be created and no
new permission is granted anywhere.

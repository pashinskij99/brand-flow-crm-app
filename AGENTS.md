# BrandFlow CRM — repository instructions

## Read only what the task needs

- `back/`: NestJS modular monolith, Prisma/PostgreSQL, Passport/JWT, Express. Read `back/AGENTS.md` for backend changes.
- `front/`: Next.js App Router, TypeScript, FSD, Tailwind/shadcn, TanStack Query, React Hook Form/Zod. Read `front/AGENTS.md` for frontend changes.
- Each package has its own package.json and npm lockfile. Check installed versions, scripts and applicable instructions. Do not assume a root package.
- Product specification: `front/docs/product/BrandFlow_Product_Specification.md` (one reference path for agents; at audit time the backend copy was identical). Read relevant sections only. If copies now disagree, ask instead of silently reconciling.
- Confirmed design: `docs/audit/initial-audit.md` (owner decisions), `docs/roadmap/mvp-execution.md` (milestones and open gates).
- For a BF task, read `docs/roadmap/remediation/tasks/<ID>.md`. Consult `README.md`, `queue.csv`, `gates.md` and `review.md` in that remediation directory only as needed for order, approvals and review. No full re-audit.
- Inspect the live entry point, its active dependencies, one affected consumer and nearby tests first. Search further only to resolve an actual dependency or uncertainty.
- Skills and historical examples are optional references. Do not replace the established stack based on an example. Report any material conflict between approved requirements, task cards, instructions and current code.

## Stable product and security constraints

These are requirements to preserve or implement in the approved task, not claims that existing code already satisfies them.

- All browser API traffic, including Google OAuth callbacks, uses the same-origin Next `/api` boundary. Nest is private in production. Do not switch to direct browser-to-Nest access as a workaround.
- Use HttpOnly access/refresh credentials, appropriate cookie scopes and secure production settings. Preserve verified OAuth state, CSRF, validation, revocation and rate limits. Never make authentication weaker to fix a failure.
- Backend is the authorization authority. Verify membership of the selected brand and scope all tenant reads and writes to it. A role in brand A grants nothing in brand B.
- Only the selected brand's OWNER can read or manage team settings, member roster, invitation lists and seats. Recipient invitation flows are separate. MEMBER is generic and gets only explicit permissions. CRM permissions require their own confirmed matrix.
- Provision a finite trial when creating a brand: five seats total, including the owner. Backfill legacy brands explicitly; preserve valid plans and memberships. Duration (14 days proposed), legacy start dates, expiry exceptions and over-limit policy still require confirmation.
- New Google user: resume a pending invitation first (explicit acceptance); otherwise start brand onboarding. Do not silently link accounts by matching email.
- MVP outcome: owner creates/finds a customer, creates a manual order, finds and updates it after reload; another brand cannot view or change either. Catalog, inventory automation, payment, shipping integrations and reporting are outside this slice.

## Choose the right workflow

- Requirements agent: clarify unresolved decisions, then confirm requirements and plan; never implement.
- Implementation agent: one approved task/card, its prerequisites, allowed scope and acceptance criteria. An explicit instruction to implement a settled task is sufficient to begin; do not repeat the interview.
- Review agent: independently inspect the exact revision/diff against the task; never implement while reviewing.
- A card's existence is not permission to implement it, run a gated operation or deploy. If a prerequisite is missing, do not assume it was done.
- For bugs, distinguish observed behavior, static code facts, hypotheses and unknowns. Prefer a small regression reproduction before the fix; if it disproves the premise, stop and reassess.
- Do not expand the task to adjacent cards. Report newly found issues separately. Prefer focused, complete changes with meaningful tests, not broad cleanup.

## Permissions and safety

- Read safe source and configuration examples only. Do not read real .env files, keys, credentials, private logs or token dumps; avoid broad searches that include them. Never send real data or secrets to model providers. Use synthetic fixtures.
- Preserve the user's uncommitted/untracked changes. Never discard, reset, stage, commit, push or deploy without explicit authorization.
- Native IDE edits are preferred; do not use terminal/Python/sed to rewrite source when an IDE editing tool is available. If unavailable, explain and get permission for an alternative.
- Ask before dependency installations/upgrades, unrelated refactors, architecture or incompatible contract changes outside the approved task, real email/OAuth calls, external diagnostic uploads, migration execution or other persistent side effects. Migration files may be drafted if the task approves them.
- Never run destructive database commands, or tests that may touch an unconfirmed database. `back/test/setup.ts` had truncating cleanup in the audit. Run DB E2E only against an explicitly authorized disposable synthetic database.
- For builds/tests that load environment configuration, use an isolated test checkout without real env files and with synthetic settings. Check pre/post scripts, setup hooks and actual targets. Never bypass tests or security just to get a green check.

## Verification and handoff

1. Check working-tree scope and reproduce the failure or establish the new acceptance test.
2. Make the focused change; add regression coverage including denial/rollback cases when applicable.
3. Run the focused test, then relevant typecheck, lint and package checks. Use existing scripts/binaries and the card's commands only after checking they are safe.
4. Review the diff, callers, contracts and new regressions; preserve existing changes.
5. Report task ID, files, actual commands/results, pre-existing failures if proven, pending evidence, and review requirement. Never infer test success from reading a test. Stop; do not dispatch the next card.

Keep implemented, verified, reviewed and released distinct. Follow the existing review protocol: S requires an independent more capable model; N needs the prescribed review/checks. Specialist gates in the MVP plan are additional risk criteria, not permission to skip S reviews. An operator, not a model, approves live database and release gates.

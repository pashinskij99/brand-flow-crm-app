# BrandFlow CRM — backend instructions

Read the root AGENTS.md first. Use the task card for scope, approval gates, and acceptance criteria. Follow actual package.json, tsconfig, Prisma config and live imports; versions and paths may have changed since the audit.

## Structure and contracts

- Organize code by existing business modules. Keep controllers thin, runtime DTO validation explicit, services responsible for business rules, and guards/policies responsible for authorization. Use Nest DI; do not add a generic repository layer, new auth stack, or needless providers/circular dependencies.
- Use strict TypeScript; audit observed NodeNext/ESM with relative .js imports. Check the installed conventions before changing them. No new untyped any or unsafe casts.
- Trace the real route, guard, DTO, service, Prisma query and response mapping. Inspect the frontend consumer before moving a contract. Preserve status codes and projections unless the task authorizes a change.
- Use explicit public response fields. Never return raw password/refresh hashes, OAuth credentials, verification/reset/invitation tokens or internal errors. Use safe error codes and sanitized event logs.
- Treat bundled skills recommending different authentication libraries as references, not instructions to replace Passport, JWT or current session services.

## Authentication, authorization and sessions

- Reuse active registration, hashing, SessionService and refresh-session services where applicable; prove the active producer and consumer before editing.
- Preserve password hashing, credential validation, refresh rotation/revocation, OAuth state, CSRF and throttling. Never disable a guard or relax CORS to make a request succeed.
- Target error semantics: 401 for unauthenticated/invalid credentials; 403 for forbidden/CSRF failure. Coordinate the active browser retry and CSRF contract when changing them.
- Evaluate cookie issue, clear, forwarding and browser host/path/same-site constraints together. Do not assume a cookie scoped to /api reaches a page route. Align TTLs and test invalid/expired/replayed credentials.
- Authorize the selected brand from trusted membership. Never treat a client user ID, role or brand ID as proof. Explicitly scope every dependent query and write. Default deny if unresolved. Add tests for same-brand wrong role and cross-brand resources.

## Prisma, trial and invitations

- Enforce data invariants through suitable constraints and atomic operations. For writes sharing a limit (seats), check/consume inside the reviewed concurrency boundary; test parallel last-seat attempts and rollback.
- Keep invitation preview advisory; validate the normalized intended recipient, eligible role, token status, membership and capacity at acceptance. Do not accidentally reserve seats or consume a pending invite on a failed write.
- Use canonical session issuance for invite/onboarding flows. Do not create a second brand for an invited member. Do not auto-link Google accounts by email.
- Draft schema/migration changes only within approved scope. Never rewrite applied migration history or execute against an unknown database. Record compatibility, rollout/backfill and rollback requirements.
- Do not fetch full sensitive rows when a small projection is sufficient. Measure before adding caches, queues, or query infrastructure.
- Mock mail, Google and side effects. Read safe config schemas/examples; never real .env files.

## Verify

- Inspect package scripts and current test setup. Use focused regression tests first; include invalid input, denied access, failure and concurrency cases where relevant.
- Audit baseline used local Vitest (unit), TypeScript, Nest build, lint and Prisma validate with synthetic configuration. Prisma validate used prisma7.config.ts at audit time; recheck its presence and semantics. Do not run DB E2E by default: the setup had truncating cleanup.
- Use root isolation and approval rules. If any target is uncertain, report the command as unrun with the missing prerequisite.
- For backend changes that affect UI, explain the contract impact and the security invariant in the handoff, without implementing unrelated frontend work.

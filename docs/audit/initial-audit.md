# BrandFlow CRM initial technical audit

**22 December 2026 · Working tree based on `f9cf366` · Release recommendation — hold production rollout.**

Two paths deserve immediate containment. The registered users controller can persist an unhashed password and return the created row. Google authentication writes sensitive OAuth material to logs. Both are visible in source. Whether either has affected real accounts is unknown. Next, enforce owner-only team access, repair the browser session and recovery flows, and make the checks repeatable from a clean checkout.

The application is an identity, invitation and early team-management implementation with a CRM shell. Keep the two npm packages, the Nest modular monolith and the Next App Router. The biggest benefit for smaller models will come from one working example per flow, short instructions and tests at the connections between packages.

**35 findings** — 2 Critical, 20 High, 12 Medium and 1 Low. To assign a small task, start with the [roadmap](#prioritized-remediation-roadmap), search by finding ID, then use the [task guide](#small-model-task-guide).

| Finding IDs | Review area |
| --- | --- |
| A1–A12 | [Authentication, browser sessions and transport](#authentication-browser-sessions-and-transport) |
| T1–T10 | [Tenant boundaries, invitations and data integrity](#tenant-boundaries-invitations-and-data-integrity) |
| F1–F4, B1–B2 | [Contracts, components and service boundaries](#contracts-components-and-service-boundaries) |
| R1–R7 | [Delivery, dependency compatibility and agent reliability](#delivery-dependency-compatibility-and-agent-reliability) |

## Decisions confirmed by the owner during this audit

| Decision | Acceptance rule |
| --- | --- |
| Team settings | Only an OWNER of the selected brand may read or manage members, invitation lists and seat information. Recipient preview, registration and acceptance remain separate flows. |
| Trial | Provision a finite trial at brand creation, with five total seats including the owner. Explicitly backfill existing brands. The specification proposes 14 days and read-only expiry (lines 1061, 1373, 2384–85). Confirm the start date for legacy brands before applying a backfill. |
| Browser boundary | All browser API calls, including the Google callback, go through the same-origin Next `/api` route. Nest stays behind it. |
| Roles | Keep MEMBER generic and grant only explicitly defined permissions. Do not infer production or read-only permissions from its name. |
| Google | Resume a pending invitation if present. Otherwise take a new Google user through brand onboarding. |

## Evidence and scope

**Verified** means a local check ran or a repository fact was counted. **Static** means the cited code or documentation was inspected. **Hypothesis** identifies a predicted outcome requiring the stated check. **Unknown** marks missing deployment, runtime or business evidence. Severity ranks potential impact and urgency. Critical requires immediate containment, High blocks the affected release, Medium belongs in the next relevant work, Low is bounded cleanup. Verification paragraphs are proposed checks unless marked as executed.

The snapshot includes 52 changed tracked files and 27 untracked files before this report. Results describe that working tree, including the moved dashboard and team files. No secret environment files were read. The review used existing dependencies and left application source and databases untouched. No real emails were sent and no live authentication was attempted. Only this report was added to the repository.

### Checks executed

Used installed binaries with Node 24.10.0. For isolation, copied source and relevant configs to temporary directories, linked existing dependencies, and used a clean process environment for Vitest, Nest build, Prisma validation and Next type generation. This avoids automatic environment file loading. The original working tree was used for read-only lint, dependency inspection and initial TypeScript checks.

| Check | Verified result |
| --- | --- |
| Both packages, `node_modules/.bin/tsc --noEmit --incremental false` | Passed with existing generated files. Isolated frontend without generated route types failed on `LayoutProps` in `src/app/layout.tsx:26`. Local `next typegen` followed by the same check passed. |
| `back`, local `nest build` and `prisma validate --config ./prisma7.config.ts` | Both passed in isolation with the installed generated client and a dummy database URL for validation. This says nothing about deployed schema history. |
| `npm run lint` in each package | Backend passed with one unused-parameter warning. Frontend exited 1 with one error and 32 warnings. |
| `back`, local `vitest run --no-cache` | With no configuration, 185 passed and 3 failed on missing `DATABASE_URL`. Rerun with synthetic database, mail, Google and JWT settings passed 188/188 across 18 files. No application startup or live database was needed. |
| Backend V8 coverage on the configured rerun | `--coverage --coverage.reporter=text --coverage.include='src/**/*.ts' --coverage.exclude='src/**/*.spec.ts'` gave 66.83% statements, 60.42% branches, 51.25% functions, 66.90% lines. Services under `src/auth/services` had 90.58% lines, `team.service.ts` 41.66%, `main.ts` 0%. |
| `front`, local `vitest run --no-cache` | 24/24 passed across three files. No frontend coverage percentage measured. |
| Mocked Next route handler | Called the actual transpiled GET export with NextRequest and stubbed fetch. A synthetic query was lost, the root cookie path became `/api/`, a 302 kept Location, and a 204 became 502. No network requests. |
| `npm ls --offline --all --json` and direct package version comparison | Backend tree passed. Frontend tree reported five problems (R2). Installed direct versions agreed with each lockfile. |
| `front`, `node docs/brandflow-ui/agent.mjs` | `list` worked, `brief team` exited 2, `check` scanned 19 changed files with 13 review notices and zero syntax errors. |

**Unknowns.** No full Next production build, real browser, deployment configuration, live OAuth provider, mail acceptance, traffic profile, backup restore, PostgreSQL version, database contents or applied migrations were verified. Database E2E was deliberately excluded. `back/test/setup.ts#cleanupDatabase` truncates nine tables with cascading cleanup. No dependency advisory sweep or fresh install was performed. The public references beside findings explain framework behavior. Repository-specific conclusions come from local evidence.

### Actual stack and boundaries

| Layer | Evidence in this snapshot |
| --- | --- |
| Repository | Independent `front/package.json` and `back/package.json`, separate npm lockfiles, no root package or CI workflow found. The two `docs/product/BrandFlow_Product_Specification.md` copies were byte-identical, 2,680 lines each. Specification references below apply to both. |
| Frontend | Next 16.5.1 App Router, React/DOM 19.3.1, strict TypeScript 5.9.3, Tailwind 4.3.3 via `next.config.ts` and `app/globals.css`, shadcn 4.24.1 with local Base UI 1.9.0 wrappers. TanStack React Query 5.108.7 via `QueryProvider`, Axios via `createBrowserApi`, React Hook Form 7.93.0 and Zod 4.6.7 in login, registration and invitations. FSD is partial. |
| Backend | Nest core 12.6.3 on Express 5.3.0, strict TypeScript 6.0.3, ES modules and NodeNext with relative `.js` imports. `AppModule` loads config, database, users, auth and throttling. `AuthModule` imports `InvitationsModule`, which also owns team reads. Passport 0.7.0 with local, JWT and Google strategies, Nest JWT, bcrypt 6, express-session and Resend. |
| Persistence | Prisma client, CLI and PostgreSQL adapter 7.10.1. `PrismaService` connects and disconnects on Nest lifecycle hooks. Nine models in `back/prisma/schema.prisma` cover users, brands, memberships, invites, subscriptions, OAuth accounts, two session representations and reset records. No order, product, inventory or customer models. |
| Tests | Vitest 4.1.12 in both packages. Frontend uses jsdom, Testing Library and a Node route test. Backend uses Nest testing utilities, mocks, Supertest and a separate serial PostgreSQL suite. |

**File key.** Paths below are relative to the repository root. `B/` means `back/src/`, `A/` means `back/src/auth/`, `F/` means `front/src/`, `FA/` means `front/src/features/auth/` and `D/` means `front/src/app/(dashboard)/dashboard/`. **Proxy** means `front/src/app/api/[...path]/route.ts#forwardRequest`. **Browser client** means `F/shared/api/client/browser-api.ts#createBrowserApi`.

## Authentication, browser sessions and transport

### A1 · Critical · A second user creation path writes a raw password

**Static.** `B/users/users.module.ts` registers `UsersController`. Its `POST /users` calls `B/users/users.service.ts#UsersService.create`, assigning the incoming password directly to `passwordHash` and returning the unprojected Prisma result. No identity or role guard is attached. CSRF still applies. Other CRUD handlers are scaffold strings with numeric coercion of string IDs. This can expose credentials in storage and responses and create incomplete accounts outside owner registration.

**Correct.** Remove the scaffold HTTP surface after checking consumers. Retain the explicitly selected `getProfile` read. Route provisioning through the existing registration or invitation services. If deployed, have the operator privately assess affected accounts and invalidate affected credentials without exporting values.

**Verify.** Assert unused routes are absent, provisioning always hashes via `HashService`, and public DTOs omit every credential field. Check failed account creation leaves no partial user.

### A2 · Critical · Google credentials and personal data reach logs

**Static.** `A/strategies/google.strategy.ts#authenticate,validate` logs request URL, query, provider credentials and full profiles. `A/auth.controller.ts#googleAuthCallback` logs query, user, profile and raw errors. This puts sensitive data in stdout and potentially retained logs. No historical log access or exposure was confirmed.

**Correct.** Remove payload logging first. Allow only event name, safe reason code and correlation ID. Apply the same exclusions to proxy and infrastructure logs for callback, invitation, reset and verification URLs. Have operators restrict access, assess retention and revoke affected grants if exposure occurred. See [OWASP logging exclusions](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

**Verify.** Capture log sinks for mocked success, failure and provider cancellation. Assert synthetic sensitive values never appear, including in serialized errors.

### A3 · High · The proxy breaks OAuth and ordinary HTTP semantics

**Verified + Static.** Proxy constructs the upstream URL from joined path segments only. The mock check confirmed query loss, including the mechanism needed for callback parameters, and conversion of 204 to 502. It buffers both directions, converts invalid JSON to an empty object, copies most response headers despite decoding the body, and exports OPTIONS while rejecting it. This can also corrupt pagination and mask successful writes.

**Correct.** Preserve the search string and encode segments correctly against the fixed backend origin. Preserve empty-body statuses, multiple Set-Cookie values and Location. Return 400 on malformed JSON or forward the original bytes. Define supported methods, safe response headers, body bounds and upstream timeout. Same-origin browser requests do not require cross-origin preflight support.

**Verify.** Extend `F/app/api/[...path]/route.test.ts` with repeated and encoded queries, simulated callback, 204, redirect, multiple cookies, malformed body, unavailable backend and timeout. Assert no auto-follow of provider redirects.

### A4 · High · OAuth completion and state persistence are incomplete

**Static + Hypothesis.** `FA/components/login-form.tsx#LoginForm` starts Google through the proxy. `A/strategies/google.strategy.ts` enables state and checks verified email, but calls `done` manually. Installed `@nestjs/passport/dist/passport/passport.strategy.js#PassportStrategy` also calls it with the returned result. Duplicate completion is possible. `A/auth.controller.ts#googleAuthCallback` and `A/guards/google-auth.guard.ts` target `/auth/callback` and `/login`, neither in the generated route list. `A/services/oauth.service.ts#authenticateGoogle` creates new users without memberships. `B/main.ts#bootstrap` sets a ten-minute OAuth session without a store or explicit proxy trust. State may be lost across workers or if HTTPS terminates before Express. See [Express session storage and secure cookies](https://expressjs.com/en/resources/middleware/session/).

**Correct.** After A3, configure the external callback at `/api/auth/google/callback` and use a full browser navigation for the provider. Return a profile or throw once. Keep state, verified email, provider ID matching and refusal to auto-link by email. Bind an opaque, expiring continuation to the OAuth session, revalidate any invitation, otherwise onboard new users. Use real frontend destinations including `/auth/login` for errors. Configure trusted TLS forwarding narrowly and a production session store compatible with the actual deployment.

**Verify.** Mock Google and test through the proxy with a cookie jar. Cover one completion, valid and rejected state, cancellation, existing account conflict, invitation continuation, onboarding, and restart or worker change under production-like HTTPS.

### A5 · High · Page routing expects cookies the browser will not send

**Verified + Static.** Proxy rewrites access cookie path `/` to `/api/`. `F/app/page.tsx#Home` and `front/middleware.ts#middleware` inspect that cookie at `/` or `/dashboard`. Middleware returns before its refresh branch and that branch omits CSRF. The installed Next build scans beside `src/app`, while middleware is at the package root. The dashboard layout only composes UI. Users can get inconsistent redirects or a dashboard shell without usable data. Backend guards remain essential. See [cookie path matching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) and [Next Proxy placement](https://nextjs.org/docs/app/api-reference/file-conventions/proxy).

**Correct.** Pick one session resolver. The smallest fit is to retain API-scoped cookies, resolve `/auth/me` through the existing browser client, defer protected content until resolved, and handle unauthenticated versus unavailable explicitly. Remove obsolete cookie-only routing. If server rendering needs identity later, define the cookie scope and server validation deliberately.

**Verify.** In a real browser cover root, direct dashboard, reload, access expiry with valid refresh, expired session and backend outage. No redirect loop or protected content flash.

### A6 · High · Logout can report success without revoking the session

**Static.** `A/auth.controller.ts#login,refresh,logout,logoutAll` and `A/invitations-register.controller.ts#register` scope refresh to `/auth/refresh`, rewritten to `/api/auth/refresh`. A browser omits it on `/api/auth/logout`. Logout skips revocation when absent. Clear options omit the optional issuance domain. `F/components/crm-sidebar.tsx#CRMSidebar` awaits React Query `mutate`, which does not await the network result, then navigates even on failure. `A/session.service.ts#logout` suppresses database failures too.

**Correct.** Share one cookie policy for issue and clear. Scope refresh narrowly to cover refresh and logout, prefer host-only cookies and expire legacy scopes on transition. Await `mutateAsync` and distinguish local clearing from confirmed server revocation. Do not hide persistence failures.

**Verify.** With browser-enforced paths, assert logout revokes exactly the intended refresh record, clears matching cookies and cache, and leaves another device unaffected. Exercise failed revocation and logout-all separately.

### A7 · High · CSRF and authentication failures share a retry path

**Static.** `B/common/security/csrf/csrf.middleware.ts#use` exempts login and several account writes, compares cookie and header on other writes and throws 401. `back/test/token-security.e2e-spec.ts` expects 401 despite `back/AGENTS.md` specifying 403. The browser client refreshes on nearly every 401, including failed login, and retries refresh on 401 as if CSRF failed. `FA/api/auth.queries.ts#useCsrfToken` and `ensureCsrfToken` independently request a rotating cookie. This can turn an invalid password into a misleading session error or repeat a login attempt.

**Correct.** Use one deduplicated CSRF acquisition path. Protect session-starting writes and document narrowly justified exceptions. Validate origin at the same-origin boundary, use a session-bound CSRF defense, and keep OAuth state separate. Return 403 with a stable CSRF code. Refresh once only for eligible authentication failures. Exclude credential submission and recovery. Preserve the original error and only retry a write rejected before execution. See [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

**Verify.** Update server and client assertions together. Test missing, stale and valid CSRF, two tabs, parallel 401s, invalid credentials, real 403 denial and a single successful retry. Confirm login failure triggers no refresh.

### A8 · High · Rate-limit annotations lack enforcement on auth routes

**Static + Hypothesis.** `A/auth.controller.ts` declares `@Throttle`, but neither the controller nor `B/app.module.ts` nor `B/main.ts` binds a throttler guard there. Invitation and team controllers bind one explicitly. Installed `ThrottlerGuard#getTracker` uses request IP. Proxy does not convey a trusted client identity, so limits may be shared across users. `A/services/credentials.service.ts#incrementFailedAttempts` writes a previously read count plus one and locks for 15 minutes. Concurrent failures can be lost. Specification line 1477 suggests about 30 minutes and a notification.

**Correct.** Bind the guard once on intended routes, before password work. Define a trusted proxy identity policy and account-aware limits without trusting arbitrary forwarded headers. Atomically update lock state and reconcile duration and notification with the product. See [Nest rate limiting](https://docs.nestjs.com/security/rate-limiting).

**Verify.** Test configured boundaries and recovery with controlled clocks, concurrent failures and two independent users behind the proxy. Check for double counting on routes with existing guards.

### A9 · High · Password recovery and change enforce different rules

**Verified + Static.** `A/email.service.ts#sendPasswordResetEmail` links to `/reset-password`. The generated route is `/auth/reset-password`. That page defines `ResetPasswordSchema` but submits without parsing it, so confirmation is ignored. `A/auth.controller.ts#changePassword` emits Object metadata for the inline body, excluded by Nest `ValidationPipe#toValidate`. `A/services/password.service.ts#changePassword` checks equality but lacks the strength rules on `ResetPasswordDto`. Reset does not check prior-password reuse (specification line 1535). `RegisterInvitationDto` applies `PasswordNotEqualEmail` without an email field and the service never compares the resolved email.

**Correct.** Fix link generation. Execute client validation. Use a concrete change DTO and consistent server-side policy across all credential setup paths, comparing against the authoritative email. Cover bcrypt’s effective input limit in bytes and plan compatibility for existing users. See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

**Verify.** Render a mocked email and open its destination. Test mismatched confirmation sends no request, missing and weak fields return 400, multibyte boundaries, email equality, password reuse and successful recovery.

### A10 · High · Revocation and expiry semantics diverge

**Static + Hypothesis.** `A/token.service.ts#generateTokens` reads configurable JWT lifetimes. Controllers fix cookie lifetimes at 15 minutes and seven days. `A/session.service.ts` independently sets seven-day refresh storage. `LoginForm` collects remember-me but sends only email and password. `PasswordService.changePassword` revokes refresh sessions after its transaction, while reset revokes inside it. `A/strategies/jwt.strategy.ts#validate` rechecks the account but has no session revocation check. Issued access can persist until expiry after logout-all or a password change. Actual TTLs are unknown.

**Correct.** Derive expiry from one validated policy and implement the offered persistence choice (specification line 1470) or remove the inactive control. Commit credential and refresh revocation together. Specify the maximum permitted residual access period. If immediate revocation is required, check a session or credential version in the existing user read.

**Verify.** Use a fake clock and two sessions. Cover both persistence choices, expiry, refresh rotation, password change rollback, global logout and the documented access cutoff.

### A11 · High · Single-use account operations rely on unguarded writes

**Static + Hypothesis.** `A/services/email-verification.service.ts#verifyEmail,resendVerification` rereads eligibility inside transactions, then updates by user ID alone. `PasswordService.forgotPassword` invalidates old rows and inserts a new row without serializing on the user. Under [PostgreSQL Read Committed](https://www.postgresql.org/docs/current/transaction-iso.html), concurrent requests can both pass these reads. Duplicate sends, multiple outstanding reset links or activation overwriting a concurrent disable are plausible. The actual isolation level was not measured.

**Correct.** Make pending status, hash, expiry and cooldown part of conditional updates and check affected counts. Serialize reset issuance per user. Keep outbound delivery outside transactions. Preserve conditional reset consumption and refresh rotation.

**Verify.** In a disposable database race verify against verify and disable, resend against resend, and two recovery requests. Assert at most one valid link, one state transition and no reactivation of disabled accounts.

### A12 · Medium · Account lookup, registration feedback and delivery disagree

**Static.** `A/services/registration.service.ts#register,slugify` normalizes email, returns a distinct duplicate conflict and strips characters outside ASCII letters and digits from slugs. Entirely Cyrillic names can produce an empty slug. `CredentialsService.validateCredentials` and `EmailVerificationService.resendVerification` look up the supplied email unchanged. Resend distinguishes verified and disabled accounts. Registration catches delivery failure, but `F/app/auth/register/success/page.tsx` promises mail and `FA/api/auth.api.ts` has no resend action. This conflicts with specification lines 1413 and 1451 and can strand users or expose account status.

**Correct.** Normalize at the server entry point including Passport. Generate a stable unique slug independently of display-name script. Give equivalent public responses for existing accounts, enforce resend limits and offer recovery. Escape interpolated names in verification and reset HTML as `EmailService.sendInvitationEmail` already does.

**Verify.** Cover Ukrainian and mixed-script names, slug collision, mixed-case email, duplicate signup, disabled and verified accounts, cooldown, escaped HTML and mocked mail failure followed by resend.

## Tenant boundaries, invitations and data integrity

### T1 · High · Non-owners can read team settings

**Static, confirmed policy.** `A/team.controller.ts#listMembers,getSubscription` and `A/invitations.controller.ts#list` allow all three roles. `D/settings/team/page.tsx#TeamPage` issues all queries with any brand ID and limits controls only. `F/components/crm-sidebar.tsx#NAV_ITEMS` always includes Team. Members can see same-brand email addresses, invitation history and subscription counts against specification §41. This is a within-brand authorization issue. No cross-brand read was demonstrated.

**Correct.** Restrict all three reads to OWNER using the existing JWT and brand guards. Keep owner-only writes, suppress unauthorized queries and navigation, and render a clear denied state on direct access. Keep recipient flows separate.

**Verify.** For each of the six management actions below, cover anonymous, removed, disabled, wrong-brand, MEMBER, MANAGER and OWNER identities. Ensure no private payload or stale UI appears after role loss.

| Resource under `/brands/:brandId` | Current policy | Required |
| --- | --- | --- |
| GET `members`, `subscription`, `invitations` | Any member | OWNER |
| POST `invitations`, POST `invitations/:invitationId/resend`, DELETE `invitations/:invitationId` | OWNER | OWNER |

### T2 · High · The first membership silently chooses the working brand

**Static.** `D/page.tsx#DashboardPage` and `TeamPage` use `memberships[0]`. `B/users/users.service.ts#getProfile` provides no selection or guarantee of order. `F/app/invite/[token]/page.tsx#handleAccept,handleRegister` discard the returned brand ID. No selector exists despite specification lines 1539–71. A multi-brand owner could invite someone into the wrong authorized tenant.

**Correct.** Resolve an explicit active brand against current memberships. Auto-select the only membership, offer selection for several and onboarding for none. Select the joined brand after acceptance. Use the same context for the sidebar, screen and mutations. Retain brand-scoped query keys, clear private cache on identity changes and close stale dialogs on a switch.

**Verify.** Reorder memberships and switch between owner of A and member of B. Test a pending dialog, removal, account switch and accepting into B while A is selected. Assert both the visible brand and request target.

### T3 · Medium · Multiple authorization conventions invite future scoping errors

**Static.** `A/guards/brand-auth.guard.ts#canActivate` checks freshly loaded memberships, prioritizes route ID then query and body and sets `request.brand`. Active controllers pass the route ID. `A/guards/roles.guard.ts` instead reads a global user role. `A/decorators/public.decorator.ts` sets metadata without a global consumer. `InvitationService.resendInvitation,revokeInvitation` look up ID first and return different errors for foreign and missing records. Current writes check brand, but copying a different guard or query risks unintended disclosure.

**Correct.** Establish one typed pattern using an authenticated subject, authorized route brand and tenant-filtered queries. For foreign child IDs use the same result as missing. Remove unused conflicting examples after checking consumers. Document explicit guards on every private handler and add a route inventory test. Default-deny MEMBER capabilities unless granted.

**Verify.** Test conflicting inputs, foreign IDs, revoked membership and role changes. A newly added private handler without a policy should fail the inventory check.

### T4 · High · Ordinary signup grants unlimited seats

**Static + Verified unit behavior.** `A/services/registration.service.ts#register` creates user, brand and OWNER membership transactionally without a subscription. `back/prisma/schema.prisma#Brand,Subscription` allows no subscription and defaults to five only on insert. `A/services/subscription.service.ts#getMemberLimit` and `A/services/team.service.ts#getSubscription` interpret absence as unlimited. `subscription.service.spec.ts` explicitly tests this. There is no trial expiry field. A normal new brand escapes the agreed limit.

**Correct.** Provision five seats with the brand in one transaction, including Google onboarding. Count the owner. Represent the trial end explicitly. Inventory brands missing a plan, preserve valid existing plans and backfill idempotently before tightening the fallback. Flag over-limit brands for review without removing members. Only explicitly unlimited plans should be unlimited. Enforce trial expiry on writes.

**Verify.** Rehearse backfill twice against synthetic empty, populated, paid and over-limit cases. Test one owner leaves four seats, the fifth membership succeeds, a sixth fails, read-only expiry and two claimants for one remaining seat.

### T5 · High · Resending expired invitations can defeat newer decisions

**Static + Hypothesis.** `A/services/invitation.service.ts#createInvitation` locks per brand and excludes expired rows from the pending check. `resendInvitation` rejects accepted and revoked rows but permits expired ones, without checking for another active invite or existing membership under that lock. An old role offer can become valid alongside a newer one. The current UI only exposes resend for pending rows.

**Correct.** Align API and UI by permitting resend only while pending, including expiry in the conditional write. Require a new invitation after expiry. Retain the hash match and guarded acceptance. If renewal is later needed, run the same locked eligibility checks as creation.

**Verify.** Test expired then reissued invitations with different roles, joined members, concurrent resend and creation, and concurrent revocation and acceptance. Assert at most one current offer and no role overwrite.

### T6 · Medium · Preview and admission disagree on seats and privacy

**Static.** `InvitationService.previewInvitation` takes a brand advisory lock and checks capacity before resolving an existing membership. `A/services/invitation-acceptance.service.ts#acceptInvitation` permits an existing member without another seat. Preview returns email, brand and role even for expired, revoked and used offers. Creation skips seat checks while `TeamPage` disables creation when full. This can block a valid confirmation and show stale personal data.

**Correct.** Treat preview as advisory and minimize terminal-state fields. Resolve membership and email eligibility before capacity. Enforce the confirmed limit consistently on new invitations, with a final locked check when consuming a seat. Keep valid pending offers retryable when the brand fills up. Do not reserve seats accidentally.

**Verify.** Cover an existing member on a full plan, a new recipient at capacity, a seat freed after preview, and field allowlists for all terminal states. Preserve the last-seat E2E tests.

### T7 · Medium · Partial success is presented as completion

**Static.** `InvitationService.createInvitation,resendInvitation` catch mail errors and still return the invitation. Resend rotates the old link before delivery. `A/services/invitation-registration.service.ts#registerInvitation` commits membership, catches session issuance failure and returns empty token fields internally. `A/invitations-register.controller.ts` then returns 201 without cookies. `TeamPage#handleResendInvitation` claims a send, and `InvitePage#handleRegister` always redirects to the dashboard. A recipient can be left with no usable link or session.

**Correct.** Distinguish invitation creation, provider acceptance and login state in the public outcome. Offer controlled resend or normal sign-in without recreating committed data. Avoid claiming inbox delivery. Keep external calls outside database transactions and never expose token material.

**Verify.** Mock rejected mail and failed session creation independently. Assert persisted state, truthful messages, one membership, no second registration and a working recovery path.

### T8 · High · Ownership and tenant removal lack a safe lifecycle

**Static + Hypothesis.** `back/prisma/schema.prisma#Brand.owner,Membership,User.status` represents ownership separately from the OWNER membership. The owner foreign key cascades deletion to the brand, which cascades to members, invites and subscription. Nothing reconciles a changed owner or preserves a last owner at the database level. `TeamController` has reads only. The users scaffold does not currently delete a row. A future implementation of §41 using global user deletion or disablement could destroy tenant data or disable access to unrelated brands.

**Correct.** Before implementing removal or transfer, decide which ownership field is authoritative. Require an atomic transfer, preserve the last owner and use tenant membership removal or tenant-local suspension. Review restrictive deletion semantics before enabling real user deletion. Keep generic MEMBER distinct from future production and viewer roles.

**Verify.** Test transfer rollback, two concurrent last-owner changes, deletion of an owner, and removing access to A while B remains usable. Verify invitations and historical records follow the agreed retention rules.

### T9 · High · Historical migrations assume empty tables

**Static, deployment status unknown.** Under `back/prisma/migrations/`, `20261208163650_add_brand_user_membership_invite_session/migration.sql` adds a required password hash without backfill. `20261218120000_add_invite_token_hash_and_relations/migration.sql` drops the prior invite token and adds required hash and inviter fields without populating them. Existing rows can prevent upgrade or lose outstanding invitations. A later nullable password column cannot repair an earlier failed step.

**Correct.** Review applied migration history and row counts under separate authorization before deployment. Preserve applied migration checksums. For pending populated upgrades, prepare a reviewed staged conversion or explicit expiry and reissue plan, including how to determine inviter identity. Do not fabricate an inviter. A later migration alone cannot fix a preceding failed step.

**Verify.** Rehearse both a clean install and a populated upgrade from each relevant predecessor on disposable clones. Compare counts, constraints and link behavior and prove recovery from a failed step before release.

### T10 · Medium · Query shape and index choices need measurement

**Static + Hypothesis.** `TeamService.listMembers` and `InvitationService.listInvitations` return all rows, including invitation history. `TeamPage` maps them all. `Membership` has only a user-first unique pair for brand counts and listing. `Invite.tokenHash`, `Subscription.brandId`, `PasswordResetToken.tokenHash` and `RefreshTokenSession.tokenHash` have both unique and ordinary indexes on the same columns. The untracked `20261221133437_add_invite/migration.sql` only adds two such indexes. Every JWT validation also selects password hash and all memberships in `A/auth.service.ts#validateUserById`. These increase potential write, transfer and lookup cost. No latency measurements were taken.

**Correct.** Bound invitation history first, using stable order and pagination after A3. Reduce the authentication projection. Compare query plans before adding a brand-first index or removing redundant indexes. Check retention of expired sessions and reset records. Inventory the unused legacy `Session` model before any removal.

**Verify.** Compare plans and timings on representative synthetic data, including a small brand and a large invitation history. Check page boundaries, counts, unique constraints and bounded response sizes.

## Contracts, components and service boundaries

### F1 · High · Browser types contradict the public response

**Static.** `FA/types/auth.types.ts` and `FA/api/auth.api.ts#authApi` supply unchecked Axios generics. Both packages typecheck independently while the following differences remain. These mismatches can mislead agents into displaying invented data or exposing private fields to satisfy a type.

| Browser assumption | Producer and actual behavior |
| --- | --- |
| `AuthenticatedUser` and `MeResponse` require global `role` | `A/session.service.ts#buildAuthenticatedUser` and `UsersService.getProfile` put roles on memberships. Login has no selected brand details from `CredentialsService`, so fallback names and slugs can be empty. `CRMSidebar` falls back to “User”. |
| `TeamInvitation` requires `tokenHash`, brand and inviter IDs, expects Date objects and omits status | `InvitationService.buildInvitationResponse` deliberately omits hashes and IDs other than the invitation and nested inviter, returns derived status and a nullable inviter. JSON dates arrive as strings. |
| `SubscriptionInfo` requires user ID | `TeamService.getSubscription` returns brand and seat information only. |
| “Останній вхід” means last login | `TeamPage` displays `member.emailVerifiedAt`. `TeamService.listMembers` does not select last login. This date cannot establish activity in a particular brand. |

**Correct.** Make public DTO examples the source for frontend wire types. Use string timestamps and explicit nullability. Consume server status. Never add a hash to a response. Hide the incorrect column until an authorized activity field with the intended meaning exists. Add focused Zod parsing at risky boundaries using the installed dependency.

**Verify.** Run public-response fixtures through the backend serializer and frontend parser. Assert allowlisted keys and absence of private fields, role by brand, date rendering, missing activity and null inviter. Keep the token-exclusion tests.

### F2 · Medium · Unavailable data is rendered as empty or successful

**Static.** `TeamPage` returns null without a user and substitutes empty arrays for missing query data. Member and invitation errors can look like empty teams. `D/page.tsx` claims there are no orders without fetching any, and its creation button leads to `D/orders/page.tsx`, a placeholder like customers, inventory, products and settings. `InvitePage` and team actions use Sonner without a mounted Toaster in `F/app/layout.tsx` or another live layout. Users may miss failures or repeat work.

**Correct.** Separate pending, denied, unauthenticated, failed, empty and stale states per section, with scoped retries. Mount one existing notification host and retain accessible inline errors. Label unavailable modules accurately and hide unimplemented creation actions.

**Verify.** Render a rejected members request alongside successful invitations, no membership, failed refresh, empty success and failed mutation. Confirm visible feedback, no stale private rows after denial and no false business counts.

### F3 · Medium · Route files own feature workflows

**Verified + Static.** `D/settings/team/page.tsx` and `F/app/invite/[token]/page.tsx` are 446 and 448 lines respectively. They combine client state, data access orchestration, status decisions, validation and rendering. `TeamPage` and `FA/components/invite-member-dialog.tsx` instantiate separate creation mutations. `FA/schemas/{login,register}.schema.ts` differ from the active inline schemas. `front/AGENTS.md` §4 asks for thin routes and public imports, but pages import deep auth internals. A model can easily change a schema or pending state the screen never uses.

**Correct.** When touching these flows, give each action one owner. Keep the dialog mutation in the dialog. Move team API, hooks and presentation together behind a small public entry point, leaving shared primitives where the aliases resolve today. Extract state-specific invitation components only as tested. Keep App Router route files thin. No empty FSD layers or second Next pages router are needed.

**Verify.** Test dialog submission, duplicate prevention and recovery, preview state transitions and brand changes before extraction. Search consumers before deleting unused schemas and hooks. Check public imports on changed screens.

### F4 · Medium · Locale, semantics and mobile handling drift

**Static + Hypothesis.** `F/app/layout.tsx#RootLayout` declares English while primary UI is Ukrainian. `CRMSidebar` and much of `InvitePage` use English. `InviteMemberDialog` points `aria-labelledby` at a missing role label ID and implements radios with buttons. `TeamPage` renders fixed table structures at all widths. Assistive labels and phone usability need runtime checks.

**Correct.** Set the document language to the primary locale, localize actions and errors, use a labelled native or existing accessible radio group and give team records a narrow layout. Keep the same permissions and actions at both widths.

**Verify.** Use keyboard-only selection, accessible name queries and focus restoration. Inspect 320px, 390px and desktop with long emails, no seats and pending actions.

### B1 · Medium · Repeated service registration makes security changes easy to miss

**Static.** `A/auth.module.ts` and `A/invitations.module.ts` each configure JWT and provide the same hash, email, token and session services. `B/app.module.ts` and `B/database/database.module.ts` both call `ConfigModule.forRoot`. `A/auth.types.ts#deriveInviteStatus` has private copies in both consumption services. `A/session.service.ts` takes untyped user inputs. Changes can drift across flows or create needless provider instances.

**Correct.** Keep `AuthService` as the facade. Initialize configuration once, export only required existing infrastructure from a small shared Nest module if needed, and centralize cookie, expiry and invitation status rules. Use typed projections for session users. Keep business transactions in their current services.

**Verify.** Compile both modules with test providers. Compare login, refresh, Google and invitation cookies and status results for identical inputs. Check that no circular imports or broad exports were added.

### B2 · Medium · Domain errors and operational failures are conflated

**Static.** `B/common/filters/http-exception.filter.ts#catch` passes through varying message shapes and optional codes. `A/invitation-database.filter.ts` safely masks some Prisma errors on invitation routes only. `SessionService.rotateRefreshToken` turns every rotation write error into a consumed-token response, while JWT verification exceptions can escape before that catch. `A/guards/optional-jwt-auth.guard.ts#handleRequest` treats any error as anonymous. `LoginForm` shows transport messages and `TeamPage` assumes a string. Outages can appear as user errors and trigger inappropriate retries.

**Correct.** Translate expected invalid or expired credentials to 401, policy failures to 403 and conflicts to stable domain codes. Distinguish missing optional identity from broken dependencies. Preserve safe 5xx reporting with sanitized context. Map known codes and validation arrays to localized messages at one client boundary.

**Verify.** Inject token expiry, competing rotation, database outage and DTO validation errors. Assert status, code, no private details, expected retry count and useful UI. Preserve existing coded invitation responses.

## Delivery, dependency compatibility and agent reliability

### R1 · High · A checkout cannot reproduce the reviewed integration yet

**Verified.** Modified `A/invitations.module.ts` imports untracked `A/team.controller.ts` and `A/services/team.service.ts`. The new team page, dashboard layout, several UI primitives, UI guidance and ninth migration are untracked. The old `D/team/page.test.tsx` is deleted without an equivalent moved screen test. A tracked-only patch can lose dependencies, and the current HEAD represents a different implementation.

**Correct.** Review the existing edits with their author and preserve them as coherent sets. Include each required source, route, instruction and test with its consumer. Review the migration separately under T9–T10. Keep unrelated editor configuration out of automated staging.

**Verify.** Compare a fresh checkout against the intended route list and imports. Run the checks below in that checkout. Do not assume the existing working tree is a reproducible release artifact.

### R2 · Medium · Runtime and peer ranges need a supported baseline

**Verified.** The default shell ran Node 20.17.0. Installed Prisma 7.10.1, Vite 8.4.2 and jsdom 29.1.1 require newer runtimes on the Node 20 line. Neither package pins an engine. Frontend `npm ls` flags ESLint 10.16.0 against import, jsx-a11y and React plugins nested under `eslint-config-next` whose peer ranges stop at 9. Four missing runtime packages are attributed to `@tailwindcss/oxide-wasm32-wasi`. Impact on the actual build target is unknown. `back/package.json` also declares wildcard mapped-types and an npm crypto package while application crypto imports use Node built-ins.

**Correct.** Pin a tested Node 24 release and package manager for development and CI. Select a mutually supported lint set and inspect the optional WASM branch on the target platform before adding packages. Bound mapped-types and remove redundant dependencies only after usage review. Keep the separate TypeScript versions if both pass their own gates.

**Verify.** In an approved clean-install environment run lockfile installs, full dependency-tree checks, both lints, tests and production builds. Record supported platform exceptions. Run a separate advisory review. No security conclusion follows from a clean peer tree alone.

### R3 · High · Production configuration lacks a single validated contract

**Static + Unknown.** `B/main.ts#bootstrap` enables Helmet, shutdown hooks and credentialed CORS for one configured origin with a localhost fallback. `A/email.service.ts` falls back to a different port for verification and reset, uses a fixed development sender and applies stricter origin validation only for invitations. `A/auth.controller.ts` reads environment values directly. Proxy requires `API_URL` at import. `B/app.controller.ts#getHello` returns a greeting without checking dependencies. No deployment pipeline, readiness endpoint or recovery workflow was found in the reviewed files. External controls may exist.

**Correct.** Validate server-only configuration once, including HTTPS public origin, private upstream, callback, distinct signing settings, lifetime units and sender. Fail startup on invalid production values. Keep Nest private, remove unnecessary direct browser CORS or constrain it to documented origins, and trust only the actual ingress for TLS and client address. Check headers on Next pages separately from Nest responses. Add lightweight readiness and a short release, backup and rollback runbook.

**Verify.** Test startup with missing and malformed synthetic settings. In staging verify public URLs, CORS on success and denial, Secure and HttpOnly session attributes, CSP on served HTML, redacted logging, readiness during a database outage and a restore drill.

### R4 · Medium · The default checks need hidden setup

**Verified.** `A/auth.controller.spec.ts`, `A/auth.service.spec.ts` and `B/users/users.controller.spec.ts` compile real modules for existence assertions. Their failures disappear with placeholder configuration. `back/prisma7.config.ts` is outside default Prisma config naming and imports dotenv. Neither README explains the custom path. `front/tsconfig.json` depends on generated types. `F/hooks/use-mobile.ts#useIsMobile` line 14 triggers the synchronous state-in-effect lint error. Many warnings are unused imports. The READMEs largely describe framework starters.

**Correct.** Replace trivial existence checks with behavior and mock external providers. Supply explicit isolated test settings. Document client generation and validation with [Prisma’s explicit config flag](https://www.prisma.io/docs/orm/reference/prisma-config-reference), Next type generation before typecheck, and package-specific scripts. Resolve the mobile subscription lint issue and unused imports without disabling rules.

**Verify.** On a clean workspace without developer environment files, generate required types, typecheck both packages, run unit tests and both lints. Ensure unit tests cannot reach a real database or mail provider.

### R5 · High · Coverage misses the browser-to-backend boundary

**Verified + Static.** Frontend tests cover `F/app/invite/[token]/page.test.tsx`, `FA/hooks/use-team-members.test.tsx` and one proxy case. The hooks and page mocks cannot prove browser cookie selection. Backend has 31 E2E cases across five files, including valuable authorization, lifecycle, token and concurrency scenarios. `back/test/setup.ts#createTestApp` wires validation, filtering, cookies and CSRF but omits OAuth session middleware, Helmet and CORS. `back/vitest.config.e2e.ts` restricts database selection and runs serially. No repository CI workflow enforces these checks.

**Correct.** Share security middleware setup between bootstrap and integration tests. Restore a real team screen test. Add a small browser suite across Next and Nest with stubbed mail and Google, and a separate disposable PostgreSQL job. Preserve local database name and host checks, mock deliveries, and keep truncation out of the unit job.

**Verify.** Require clean typecheck, lint, unit, build and isolated E2E results. Demonstrate the new tests detect a changed cookie path, missing owner guard, lost query and failed seat rollback. Track coverage by behavior alongside percentages.

### R6 · High · Agent guidance conflicts with the implementation

**Verified + Static.** No root `AGENTS.md` was found. `front/AGENTS.md` has 536 lines and `back/AGENTS.md` 197 with appended task-specific rules. `back/CLAUDE.md` points to the latter. `back/.agents/skills/nestjs-auth/SKILL.md` recommends alternative auth packages absent from this application. The two backend skill trees differ in production guidance. `front/AGENTS.md`, `front/docs/brandflow-ui/CORE.md` and the CSS header say Base Mira/mist, while `front/components.json` says Base Vega/neutral. `agent.mjs#brief` reproducibly stops on this difference. `.github/agents/requirements.agent.md` is a read-only interview role. Treating it as universal would stop implementation tasks.

**Correct.** Add one short root entry point with package map, non-negotiable policies, live routes and check order. Keep local guides task-specific and link to one canonical product document by section. Identify alternative-stack skills as references only. Reconcile the UI preset with its owner before generating components. Keep the requirements interview scoped to its named agent and preserve framework-managed blocks.

**Verify.** Run the team brief and check from a fresh checkout. Give a smaller model a read-only task to trace an owner invitation. It should identify the correct guards, types, consumer, tests and migration boundary without proposing an auth replacement or a different route.

### R7 · Low · Unused client paths are tempting examples

**Static.** `F/shared/api/interceptors/auth-interceptor.ts#setupAuthInterceptor` has different exclusions from the active browser client and no located consumer. `F/shared/api/client/server-api.ts#createServerApi` calls `toString` on the asynchronous `cookies()` return type. `FA/hooks/use-invitation-login.ts` is empty. A copied helper could duplicate retries or send an invalid cookie header.

**Correct.** Remove unused variants after a consumer search or explicitly test and document one supported server helper accepting an awaited cookie store. Keep a single active browser retry implementation.

**Verify.** Check imports, typecheck, and assert one refresh per concurrent group. If server forwarding is retained, test the exact allowlisted cookie names with dummy data.

## Small-model task guide

Use one finding per task where possible. Provide its evidence paths, expected behavior, one failure case, and a stopping condition. Start from a live route and follow its imports. Read only the relevant section of the specification. Treat a type, documentation example or mocked test as a clue until checked against the runtime producer.

| Task | Read first | Preserve |
| --- | --- | --- |
| Team read | `TeamController` or `InvitationsController.list` → `BrandAuthGuard` → scoped service → `authApi` → `use-team-members.ts` → `TeamPage` | Current membership from the server, owner policy, brand-specific query keys, safe projections |
| Invitation write | `A/invitations*.controller.ts` → corresponding DTO and service → `SubscriptionService` → `InvitePage` or `InviteMemberDialog` | Role allowlist, normalized recipient, hashed lookup, advisory lock, conditional consumption, existing role and rollback |
| Browser session | `LoginForm` → `auth.queries.ts` → browser client → Proxy → `AuthController` → `SessionService` → `RefreshSessionService.consumeAndRotate` | HttpOnly credentials, CSRF, token type checks, refresh subject match, transactional rotation and private responses |
| Data change | `back/prisma/schema.prisma` → relevant migration SQL → Prisma query and response mapping → UI contract | Unique user/brand membership and provider identity, explicit migration review and isolated fixtures |

**Suggested review checklist.** Record the brand, role, input and public response before editing. Add a regression assertion at the failing layer. Keep DTO, service projection and frontend wire type in the same reviewed change when the contract moves. Report exact commands, failures and untested paths. Do not reset a database, read real environment files, install packages or rewrite unrelated flows to make a check pass.

## Prioritized remediation roadmap

Each row is a release gate with independently reviewable tasks. Containment can begin immediately while baseline work proceeds.

| Priority | Work and order | Dependencies | Exit evidence |
| --- | --- | --- | --- |
| **P0 · Contain exposure** | A1 remove alternate provisioning, A2 remove sensitive logging, T1 restrict all three reads. Assess prior exposure privately. | None. Include focused negative tests in each fix. | No raw credential persistence or logging. Only the selected brand’s owner can manage or read team settings. |
| **P0 · Establish a reproducible baseline** | R1 inventory working changes, R2 pin runtime, R4 fix deterministic checks, R6 publish the short task map. Start R5 with unit and contract jobs. | Review migration history before including pending SQL. No need to wait for an architectural refactor. | Clean checkout compiles, lints, tests and produces a usable team brief. |
| **P1 · Repair the browser boundary** | R3 origin and ingress contract → A3 proxy → A5–A7 cookie routing, logout and CSRF → A4 Google completion. Add A8 limits with verified client identity. | P0 containment. A4 requires A2, A3 and T2 for the final destination. Extend R5 as each path is fixed. | A real browser completes local and mocked Google login, refresh, denial and logout through the same origin. |
| **P1 · Make account changes consistent** | A9 and A12 repair email, validation and recovery. A10 and A11 align revocation and concurrent state transitions. B2 stabilize errors alongside their consumers. | Use A7 retry and error distinctions. Database races require the disposable R5 job. | Working email links, one-time transitions, bounded lockout, atomic revocation and visible recovery after failed delivery. |
| **P1 · Guarantee tenant and seat behavior** | T3 standardize scoped reads. F1 fix wire contracts → T2 explicit brand selection. T9 rehearse migrations → T4 provision and backfill trial seats → T5–T7 reconcile invitation states and recovery. | T1 precedes tenant UI. Confirm legacy trial dates before backfill. Google onboarding must call the same brand provisioning path. | Two-brand tests pass, owner counts as seat one, last-seat competition has one winner, stale invitations cannot supersede newer decisions, existing plans survive backfill. |
| **P2 · Complete release verification** | Finish R3 and R5 staging, restore and browser checks. Address F2 and F4 feedback, mobile use and accessibility. Implement T8 safeguards before enabling removal or ownership changes. | P1 flows and staging configuration. Ownership policy precedes destructive operations. | Production build and isolated E2E pass, no misleading team states, tested rollback and tenant-safe lifecycle. |
| **P3 · Reduce maintenance cost** | F3 and B1 extract only tested boundaries, R7 remove unused paths. T10 tune history and indexes from measurements. | Behavior tests first. Pagination needs A3. Index changes need T9 review and representative plans. | One obvious implementation per workflow, stable public contracts and measured query improvements. |

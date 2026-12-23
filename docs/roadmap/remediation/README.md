# BrandFlow remediation queue

Start with [BF-001](tasks/BF-001.md), [BF-002](tasks/BF-002.md) and [BF-003](tasks/BF-003.md). These three containment fixes have no task prerequisites. Keep the production hold from the [initial audit](../../audit/initial-audit.md) until the release owner has evidence that the applicable blockers are closed.

**103 open tasks · 35 audit findings · 82 tasks require independent stronger-model review.** This is a planning snapshot. No fix, approval, deployment or test run is implied.

[Find a task by audit finding](coverage.md) · [External decisions and evidence](gates.md) · [Downloadable queue](queue.csv) · [Review protocol](review.md)

## Dispatch one task

1. Pick the first unfinished row whose dependencies are accepted and whose external gate is satisfied. Skip a blocked row and continue independent work. IDs are stable identifiers. Rank gives the suggested order among available tasks.
2. Open its card. For a repository-aware OpenRouter agent paste the fenced prompt. For a context-only agent supply the whole card and its listed source excerpts. Keep unrelated audit sections and tasks out of the context.
3. Read the relevant package instructions. Check current symbols and uncommitted work before editing. Files marked “Proposed” are new targets. Where earlier tasks moved files, follow their exports. Preserve the user's work and stop on a conflicting edit. Serialize tasks touching the same controller, guard, shared client or migration history.
4. Request only the specified change, tests and evidence. Review the diff against the acceptance criteria. Record status outside this snapshot using the task ID, revision, test result, pending checks and reviewer. Do not give an implementation agent self-approval rights.

## Owner decisions carried forward

- **Team** — Only the selected brand's OWNER may read or manage the roster, invitations and seat information. Keep recipient preview, registration and acceptance separate. MEMBER is generic and has only explicitly granted permissions.
- **Trial** — Create a finite five-seat trial including the owner. Backfill missing subscriptions explicitly and preserve existing plans. Four seats remain immediately after owner signup. Fourteen days is a specification proposal. Confirm timing and legacy start dates before applying any backfill.
- **Browser** — Keep Nest private. All browser API traffic including Google's callback goes through same-origin Next `/api`. Preserve HttpOnly credentials, CSRF and independently verified OAuth state.
- **Google** — Resume a pending invitation first, with explicit acceptance. Otherwise onboard a new user into a brand. Resolve current membership before selecting a tenant.

## Sequencing

| Priority | Tasks | Intent |
| --- | ---: | --- |
| P0 | 4 | Contain the credential and authorization paths and prepare private exposure assessment. |
| P1 | 59 | Correct authentication, proxy, tenant and trial behavior. Start the minimum checkout and test prerequisites alongside these fixes. |
| P2 | 29 | Complete delivery, integration, production, recovery and UX safeguards. |
| P3 | 11 | Simplify tested boundaries and tune only against evidence. |

Severity is inherited from the primary finding. Priority is the recommended dispatch band. A lower-priority lifecycle task still blocks enabling that capability. A passing unit test does not close a browser, database or operations gate.

**Suggested first handoffs**

- Security containment — [BF-001](tasks/BF-001.md), [BF-002](tasks/BF-002.md), [BF-003](tasks/BF-003.md), then [BF-004](tasks/BF-004.md). Operator investigation is separate from code review.
- Auth and proxy — [BF-009](tasks/BF-009.md) → [BF-010](tasks/BF-010.md) → [BF-011](tasks/BF-011.md) → [BF-012](tasks/BF-012.md). In parallel with that sequence, [BF-002](tasks/BF-002.md) unlocks [BF-032](tasks/BF-032.md) → [BF-033](tasks/BF-033.md). Coordinate any client and server rollout that changes error or cookie contracts.
- Tenant selection — [BF-003](tasks/BF-003.md) → [BF-005](tasks/BF-005.md) and [BF-037](tasks/BF-037.md). Combine the identity and routing prerequisites at [BF-038](tasks/BF-038.md) before [BF-039](tasks/BF-039.md).
- Trial safety — [BF-041](tasks/BF-041.md) precedes both the rehearsal protocol and additive trial design. Provision new brands, reconcile old ones, then remove the unlimited fallback. The [gate list](gates.md) separates drafting from rollout.
- Delivery — Start [BF-069](tasks/BF-069.md), [BF-073](tasks/BF-073.md) and [BF-081](tasks/BF-081.md) early if independent. CI and browser infrastructure can be prepared while security fixes are underway. Release evidence is consolidated in [BF-080](tasks/BF-080.md).

## Verification boundaries

All shell blocks are proposed checks for future implementation, run from the repository root. Use an isolated Node 24 checkout with dependencies already available and synthetic settings only. The audit used 24.10.0. Never load real environment files or show token values. Keep Vitest and Prisma away from developer environment files even when run indirectly. No package installation, real provider, database operation, deployment or commit is authorized by a card.

The audit recorded three backend unit failures without synthetic configuration, a frontend lint error, peer tree problems and a broken UI brief. A clean frontend needs Next type generation. The custom Prisma config is `back/prisma7.config.ts`. Record current baseline and regressions separately. Use no test suppressions. A missing prerequisite means “blocked” or “unverified”. Commands for local verification do not include migration execution or database E2E. The latter truncates tables and belongs exclusively in an authorized disposable CI job. For a task needing CI before that job exists, hold the evidence open and progress the independent job setup. Do not bypass isolation or block urgent containment on unrelated infrastructure.

## Ordered task index

**S** requires an independent stronger model before merging. **N** uses normal review. **Gate** links to a decision, environment or rollout condition. Dependencies refer to accepted implementation or agreed contracts. For planning artifacts, completion means the artifact has been reviewed. Deployment and operational results must be recorded separately.

### P0 · Immediate containment

| Rank | Task | Finding | Severity | Depends on | Review | Gate |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | [BF-001](tasks/BF-001.md) Retire the alternate users controller | A1 | Critical | — | S | — |
| 2 | [BF-002](tasks/BF-002.md) Stop sensitive Google logging | A2 | Critical | — | S | — |
| 3 | [BF-003](tasks/BF-003.md) Restrict team reads to the selected brand owner | T1 | High | — | S | — |
| 4 | [BF-004](tasks/BF-004.md) Prepare the private exposure response checklist | A1, A2 | Critical | BF-001, BF-002 | S | — |

### P1 · Security and correctness

| Rank | Task | Finding | Severity | Depends on | Review | Gate |
| ---: | --- | --- | --- | --- | --- | --- |
| 5 | [BF-005](tasks/BF-005.md) Gate team navigation and queries before rendering | T1, F2 | High | BF-003 | S | — |
| 6 | [BF-006](tasks/BF-006.md) Scope invitation lookups to the route brand | T3 | Medium | BF-003 | S | — |
| 7 | [BF-007](tasks/BF-007.md) Make route membership the only team authorization context | T3 | Medium | BF-003 | S | — |
| 8 | [BF-008](tasks/BF-008.md) Make private route policy omissions test failures | T3, R5 | Medium | BF-001, BF-007 | S | — |
| 9 | [BF-009](tasks/BF-009.md) Separate invalid sessions from storage outages | B2, A10 | Medium | — | S | — |
| 10 | [BF-010](tasks/BF-010.md) Limit refresh retries to eligible authentication failures | A7, B2 | High | BF-009 | S | — |
| 11 | [BF-011](tasks/BF-011.md) Give CSRF acquisition one browser owner | A7 | High | BF-010 | S | — |
| 12 | [BF-012](tasks/BF-012.md) Enforce a distinct CSRF denial contract on account writes | A7 | High | BF-011 | S | — |
| 13 | [BF-013](tasks/BF-013.md) Bind CSRF proof to the active browser session | A7 | High | BF-012 | S | [Gate](gates.md#bf-013) |
| 14 | [BF-014](tasks/BF-014.md) Unify issuance and clearing of session cookies | A6 | High | — | S | — |
| 15 | [BF-015](tasks/BF-015.md) Report revocation failures accurately | A6 | High | BF-014, BF-009 | S | — |
| 16 | [BF-016](tasks/BF-016.md) Await logout and remove private UI state | A6 | High | BF-015, BF-010 | S | — |
| 17 | [BF-017](tasks/BF-017.md) Repair reset links and execute confirmation validation | A9 | High | — | S | — |
| 18 | [BF-018](tasks/BF-018.md) Validate password changes with a concrete DTO | A9 | High | — | S | — |
| 19 | [BF-019](tasks/BF-019.md) Align credential setup checks across entry points | A9 | High | BF-018 | S | [Gate](gates.md#bf-019) |
| 20 | [BF-020](tasks/BF-020.md) Commit password change and refresh revocation atomically | A10 | High | BF-018 | S | — |
| 21 | [BF-021](tasks/BF-021.md) Derive cookie and record expiry from one session lifetime policy | A10 | High | BF-014 | S | — |
| 22 | [BF-022](tasks/BF-022.md) Remove the inactive remember-me promise | A10 | High | — | N | [Gate](gates.md#bf-022) |
| 23 | [BF-023](tasks/BF-023.md) Enforce the agreed access cutoff after global revocation | A10 | High | BF-020, BF-021 | S | [Gate](gates.md#bf-023) |
| 24 | [BF-024](tasks/BF-024.md) Consume email verification with one conditional transition | A11 | High | — | S | — |
| 25 | [BF-025](tasks/BF-025.md) Claim the verification resend cooldown atomically | A11 | High | BF-024 | S | — |
| 26 | [BF-026](tasks/BF-026.md) Serialize outstanding reset issuance per account | A11 | High | — | S | — |
| 27 | [BF-027](tasks/BF-027.md) Make failed-login accounting atomic | A8 | High | — | S | — |
| 28 | [BF-028](tasks/BF-028.md) Establish trusted proxy identity for throttling | A8, R3 | High | — | S | [Gate](gates.md#bf-028) |
| 29 | [BF-029](tasks/BF-029.md) Activate declared auth limits once | A8 | High | BF-028 | S | — |
| 30 | [BF-030](tasks/BF-030.md) Resolve dashboard sessions through the browser client | A5 | High | BF-010 | S | — |
| 31 | [BF-031](tasks/BF-031.md) Complete Google Passport validation once | A4 | High | BF-002 | S | — |
| 32 | [BF-032](tasks/BF-032.md) Preserve proxy query strings and segment boundaries | A3 | High | BF-002 | S | — |
| 33 | [BF-033](tasks/BF-033.md) Preserve bodyless statuses, redirects and cookie headers | A3 | High | BF-032 | S | — |
| 34 | [BF-034](tasks/BF-034.md) Bound proxy request handling and upstream waits | A3 | High | BF-033 | S | [Gate](gates.md#bf-034) |
| 35 | [BF-035](tasks/BF-035.md) Enforce trusted origin at the same-origin API boundary | A7, R3 | High | BF-032, BF-033 | S | [Gate](gates.md#bf-035) |
| 36 | [BF-036](tasks/BF-036.md) Correct identity and membership wire types | F1 | High | — | S | — |
| 37 | [BF-037](tasks/BF-037.md) Align team DTOs and remove misleading activity | F1 | High | BF-005 | S | — |
| 38 | [BF-038](tasks/BF-038.md) Resolve an explicit active membership | T2 | High | BF-036, BF-030 | S | — |
| 39 | [BF-039](tasks/BF-039.md) Bind team requests and dialogs to the selected tenant | T2, T1 | High | BF-038, BF-005, BF-037 | S | — |
| 40 | [BF-040](tasks/BF-040.md) Select the joined brand after acceptance | T2, T7 | High | BF-039 | S | — |
| 41 | [BF-041](tasks/BF-041.md) Prepare a safe migration history decision tree | T9 | High | — | S | — |
| 42 | [BF-042](tasks/BF-042.md) Specify populated-upgrade rehearsal fixtures | T9, R5 | High | BF-041 | S | — |
| 43 | [BF-043](tasks/BF-043.md) Define ownership and offboarding invariants | T8 | High | — | S | — |
| 44 | [BF-045](tasks/BF-045.md) Represent explicit trial expiry additively | T4 | High | BF-041 | S | [Gate](gates.md#bf-045) |
| 45 | [BF-046](tasks/BF-046.md) Provision the owner and five-seat trial together | T4 | High | BF-045 | S | — |
| 46 | [BF-047](tasks/BF-047.md) Draft an idempotent legacy trial backfill | T4 | High | BF-045, BF-046, BF-042 | S | [Gate](gates.md#bf-047) |
| 47 | [BF-048](tasks/BF-048.md) Remove the implicit unlimited fallback | T4 | High | BF-047 | S | [Gate](gates.md#bf-048) |
| 48 | [BF-049](tasks/BF-049.md) Enforce expired-trial read-only behavior on tenant writes | T4 | High | BF-048 | S | [Gate](gates.md#bf-049) |
| 49 | [BF-050](tasks/BF-050.md) Allow resend only for a pending invitation | T5 | High | BF-006 | S | — |
| 50 | [BF-051](tasks/BF-051.md) Check capacity on creation without reserving seats | T6 | Medium | BF-048, BF-050 | S | — |
| 51 | [BF-052](tasks/BF-052.md) Minimize terminal invitation previews | T6 | Medium | BF-037 | S | — |
| 52 | [BF-053](tasks/BF-053.md) Match preview eligibility to final membership admission | T6 | Medium | BF-052, BF-048 | S | — |
| 53 | [BF-059](tasks/BF-059.md) Provision a first brand for a brandless Google user | A4, T4 | High | BF-046, BF-007, BF-008 | S | [Gate](gates.md#bf-059) |
| 54 | [BF-060](tasks/BF-060.md) Provide the brandless onboarding destination | A4, T2 | High | BF-059, BF-038 | S | — |
| 55 | [BF-069](tasks/BF-069.md) Reconcile the working tree with the intended release | R1 | High | — | S | — |
| 56 | [BF-072](tasks/BF-072.md) Make unit tests independent of developer configuration | R4 | Medium | BF-001 | N | — |
| 57 | [BF-056](tasks/BF-056.md) Validate public URLs and signing configuration once | R3, B1 | High | BF-072 | S | [Gate](gates.md#bf-056) |
| 58 | [BF-057](tasks/BF-057.md) Keep the browser boundary private and consistent | R3 | High | BF-056, BF-035, BF-028 | S | [Gate](gates.md#bf-057) |
| 59 | [BF-058](tasks/BF-058.md) Make OAuth state survive the supported deployment | A4 | High | BF-031, BF-056, BF-028 | S | [Gate](gates.md#bf-058) |
| 60 | [BF-061](tasks/BF-061.md) Bind an invitation continuation to the OAuth session | A4 | High | BF-058, BF-052, BF-008 | S | [Gate](gates.md#bf-061) |
| 61 | [BF-062](tasks/BF-062.md) Complete Google navigation through Next | A4 | High | BF-032, BF-033, BF-060, BF-061, BF-040 | S | — |
| 62 | [BF-075](tasks/BF-075.md) Share HTTP security setup with integration tests | R5 | High | BF-056, BF-012 | S | — |
| 63 | [BF-081](tasks/BF-081.md) Create a short repository entry point for coding agents | R6 | High | — | N | — |

### P2 · Release safeguards

| Rank | Task | Finding | Severity | Depends on | Review | Gate |
| ---: | --- | --- | --- | --- | --- | --- |
| 64 | [BF-044](tasks/BF-044.md) Protect the brand from implicit owner deletion | T8 | High | BF-043, BF-042 | S | [Gate](gates.md#bf-044) |
| 65 | [BF-054](tasks/BF-054.md) Expose provider acceptance separately from invitation creation | T7 | Medium | BF-037, BF-050 | S | — |
| 66 | [BF-055](tasks/BF-055.md) Recover when invitation registration commits without a session | T7 | Medium | BF-040, BF-014 | S | — |
| 67 | [BF-063](tasks/BF-063.md) Normalize account email and make public feedback consistent | A12 | Medium | — | S | [Gate](gates.md#bf-063) |
| 68 | [BF-064](tasks/BF-064.md) Offer verification resend without promising delivery | A12 | Medium | BF-063, BF-025 | N | — |
| 69 | [BF-065](tasks/BF-065.md) Support Cyrillic brand names without slug collisions | A12 | Medium | — | N | — |
| 70 | [BF-066](tasks/BF-066.md) Escape interpolated account email text | A12 | Medium | — | S | — |
| 71 | [BF-067](tasks/BF-067.md) Normalize public error codes without leaking diagnostics | B2 | Medium | BF-009, BF-012 | S | — |
| 72 | [BF-068](tasks/BF-068.md) Map auth and team failures to usable Ukrainian messages | B2, F2 | Medium | BF-067, BF-037 | N | — |
| 73 | [BF-070](tasks/BF-070.md) Pin the verified runtime and document unsupported shells | R2 | Medium | — | N | [Gate](gates.md#bf-070) |
| 74 | [BF-071](tasks/BF-071.md) Prepare a bounded dependency compatibility change | R2 | Medium | BF-070 | S | — |
| 75 | [BF-073](tasks/BF-073.md) Fix the frontend mobile lint blocker | R4 | Medium | — | N | — |
| 76 | [BF-074](tasks/BF-074.md) Document reproducible per-package checks | R4 | Medium | BF-070, BF-072, BF-073 | N | — |
| 77 | [BF-076](tasks/BF-076.md) Add clean unit, type, lint and build checks | R5, R4 | High | BF-069, BF-070, BF-072, BF-073, BF-074 | S | [Gate](gates.md#bf-076) |
| 78 | [BF-077](tasks/BF-077.md) Define a disposable serial database CI job | R5, T9 | High | BF-076, BF-075, BF-042 | S | [Gate](gates.md#bf-077) |
| 79 | [BF-078](tasks/BF-078.md) Define the browser session smoke suite | R5, A4, A6 | High | BF-077, BF-062, BF-016, BF-039 | S | — |
| 80 | [BF-079](tasks/BF-079.md) Expose minimal readiness without operational details | R3 | High | BF-008 | S | — |
| 81 | [BF-082](tasks/BF-082.md) Reconcile the failing team UI brief | R6 | High | BF-069 | N | [Gate](gates.md#bf-082) |
| 82 | [BF-083](tasks/BF-083.md) Distinguish team loading, empty, failure and denial | F2 | Medium | BF-039, BF-068 | N | — |
| 83 | [BF-084](tasks/BF-084.md) Mount one notification host | F2 | Medium | — | N | — |
| 84 | [BF-085](tasks/BF-085.md) Remove unsupported dashboard claims | F2 | Medium | — | N | — |
| 85 | [BF-086](tasks/BF-086.md) Make invitation role selection keyboard accessible | F4 | Medium | — | N | — |
| 86 | [BF-087](tasks/BF-087.md) Set Ukrainian document and navigation language | F4 | Medium | BF-005 | N | — |
| 87 | [BF-088](tasks/BF-088.md) Keep team records usable on narrow screens | F4 | Medium | BF-083, BF-086 | N | — |
| 88 | [BF-099](tasks/BF-099.md) Automate the local-session browser smoke path | R5 | High | BF-078 | S | [Gate](gates.md#bf-099) |
| 89 | [BF-100](tasks/BF-100.md) Automate the Google callback and invitation browser path | R5, A4 | High | BF-099, BF-062 | S | — |
| 90 | [BF-101](tasks/BF-101.md) Align the frontend lint dependency set in the authorized package job | R2 | Medium | BF-071 | S | [Gate](gates.md#bf-101) |
| 91 | [BF-103](tasks/BF-103.md) Prove final-seat rollback across both admission paths | R5, T4 | High | BF-077, BF-048, BF-049, BF-051, BF-053 | S | — |
| 92 | [BF-080](tasks/BF-080.md) Write the release and recovery checklist | R3, R5 | High | BF-004, BF-057, BF-077, BF-078, BF-079, BF-100, BF-103 | S | — |

### P3 · Maintainability and measured performance

| Rank | Task | Finding | Severity | Depends on | Review | Gate |
| ---: | --- | --- | --- | --- | --- | --- |
| 93 | [BF-089](tasks/BF-089.md) Give the team invitation dialog sole mutation ownership | F3 | Medium | BF-083, BF-086 | N | — |
| 94 | [BF-090](tasks/BF-090.md) Move team composition behind a small feature entry point | F3 | Medium | BF-089, BF-088 | N | — |
| 95 | [BF-091](tasks/BF-091.md) Separate invitation screen composition from routing | F3 | Medium | BF-055, BF-087 | N | — |
| 96 | [BF-092](tasks/BF-092.md) Reuse existing Nest authentication providers | B1 | Medium | BF-021, BF-058, BF-072 | S | — |
| 97 | [BF-093](tasks/BF-093.md) Use one invitation status rule | B1 | Medium | BF-050, BF-053 | S | — |
| 98 | [BF-094](tasks/BF-094.md) Remove unused browser examples and stale form schemas | R7, F3 | Low | BF-011, BF-091 | N | — |
| 99 | [BF-095](tasks/BF-095.md) Reduce the authenticated request projection | T10, B1 | Medium | BF-009, BF-023 | S | — |
| 100 | [BF-096](tasks/BF-096.md) Prepare a measurement plan for indexes and retention | T10 | Medium | BF-041 | S | — |
| 101 | [BF-097](tasks/BF-097.md) Add a bounded invitation history read | T10 | Medium | BF-032, BF-037, BF-096 | S | [Gate](gates.md#bf-097) |
| 102 | [BF-098](tasks/BF-098.md) Consume bounded invitation pages in the team screen | T10 | Medium | BF-097, BF-090 | N | — |
| 103 | [BF-102](tasks/BF-102.md) Bound backend mapped-types and remove a redundant crypto declaration | R2 | Medium | BF-071 | S | [Gate](gates.md#bf-102) |

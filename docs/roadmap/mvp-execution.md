# BrandFlow CRM · Solo MVP execution plan

**Ship one complete workflow.** The owner selects a brand, creates or finds a customer, enters a manual order, finds it again after reload, changes it and verifies the saved change. A user from another brand cannot see or change either record.

**Start today with [BF-001](remediation/tasks/BF-001.md) · [BF-002](remediation/tasks/BF-002.md) · [BF-003](remediation/tasks/BF-003.md).** Take one card at a time. After M2, validate the order workflow locally with fake data before buying more model reviews. Keep production on hold until the real workflow and the release checks both pass.

## What counts as the minimum

| Target | Work | Decision |
| --- | --- | --- |
| Local product checkpoint | 18 cards in M0–M2 and a disposable example of the workflow | Can the owner complete the path without guidance? Spend the next session resolving friction. No real customer data, external users or public deployment. |
| Production foundation | 58 cards, counting [BF-080](remediation/tasks/BF-080.md) and its 57 direct and indirect dependencies | This is the exact lower bound imposed by the existing release checklist, including its CI, Google and browser prerequisites. |
| Recommended public MVP | 76 cards in M0–M8, including those 58, plus the customer and order work below | Adds 18 targeted safeguards for the enabled flows. Keep 27 other cards out of the default schedule. A checklist alone cannot deliver the product. |

The [existing queue](remediation/queue.csv) covers remediation. [BF-085](remediation/tasks/BF-085.md) explicitly excludes building orders. **There is no existing BF task for customer and order persistence, search or editing.** Budget for that work separately. The 76-card selection is a planning recommendation for public signup, recovery, Google and team invitations. The graph alone accounts for 58 of them.

The 18 additions cover session-bound CSRF, throttling and proxy limits ([BF-013](remediation/tasks/BF-013.md) · [BF-029](remediation/tasks/BF-029.md) · [BF-034](remediation/tasks/BF-034.md)), working password recovery and safe credential changes ([BF-017](remediation/tasks/BF-017.md) · [BF-018](remediation/tasks/BF-018.md) · [BF-019](remediation/tasks/BF-019.md) · [BF-020](remediation/tasks/BF-020.md) · [BF-021](remediation/tasks/BF-021.md) · [BF-023](remediation/tasks/BF-023.md)), single-use links and lockout races ([BF-024](remediation/tasks/BF-024.md) · [BF-025](remediation/tasks/BF-025.md) · [BF-026](remediation/tasks/BF-026.md) · [BF-027](remediation/tasks/BF-027.md)), safe registration and mail recovery ([BF-063](remediation/tasks/BF-063.md) · [BF-064](remediation/tasks/BF-064.md) · [BF-066](remediation/tasks/BF-066.md)) and truthful recovery after committed invitation writes ([BF-054](remediation/tasks/BF-054.md) · [BF-055](remediation/tasks/BF-055.md)). These prevent a reachable security defect or a stranded user in a supported flow.

## Milestones and exit checks

Read each row left to right. Each line groups related cards, and each ID still gets its own bounded diff. The rows give one valid order. Only the card prerequisites constrain dispatch. If blocked, pick the next independent card using its original prerequisites and [external gates](remediation/gates.md). An approved draft does not authorize deployment.

| Milestone | Suggested dispatch order | Exit evidence |
| --- | --- | --- |
| **M0 · Contain exposure and freeze the baseline** | [BF-001](remediation/tasks/BF-001.md) · [BF-002](remediation/tasks/BF-002.md) · [BF-003](remediation/tasks/BF-003.md)<br>[BF-004](remediation/tasks/BF-004.md) · [BF-069](remediation/tasks/BF-069.md) · [BF-072](remediation/tasks/BF-072.md) | Close the scaffold route, remove sensitive logging and enforce owner-only team settings. Record the working revision. Start the private exposure assessment if deployed. Collect unit results and flag any missing integration evidence. |
| **M1 · Get one account through the browser** | [BF-009](remediation/tasks/BF-009.md) · [BF-010](remediation/tasks/BF-010.md) · [BF-030](remediation/tasks/BF-030.md)<br>[BF-032](remediation/tasks/BF-032.md) · [BF-033](remediation/tasks/BF-033.md) | A mocked session reaches the dashboard. A failed login is submitted once. The proxy preserves query parameters, manual redirects, multiple cookies and empty responses. |
| **M2 · Establish the tenant boundary** | [BF-007](remediation/tasks/BF-007.md) · [BF-008](remediation/tasks/BF-008.md) · [BF-005](remediation/tasks/BF-005.md)<br>[BF-036](remediation/tasks/BF-036.md) · [BF-037](remediation/tasks/BF-037.md) · [BF-038](remediation/tasks/BF-038.md) · [BF-039](remediation/tasks/BF-039.md) | Verify the route inventory. With owner of A and member of B, switching brands closes dialogs, discards stale rows and never sends an A action to B. Use this as the first local demonstration. |
| **M3 · Build a clean test environment** | [BF-070](remediation/tasks/BF-070.md) · [BF-073](remediation/tasks/BF-073.md) · [BF-074](remediation/tasks/BF-074.md) · [BF-076](remediation/tasks/BF-076.md)<br>[BF-041](remediation/tasks/BF-041.md) · [BF-042](remediation/tasks/BF-042.md)<br>[BF-011](remediation/tasks/BF-011.md) · [BF-012](remediation/tasks/BF-012.md) · [BF-056](remediation/tasks/BF-056.md) · [BF-075](remediation/tasks/BF-075.md) · [BF-077](remediation/tasks/BF-077.md) | From a clean checkout, run type, lint, unit and build jobs plus separate serial PostgreSQL CI. Replay pending database assertions from earlier cards. Confirm the actual upgrade branch with the database owner. |
| **M4 · Harden the browser and logout** | [BF-028](remediation/tasks/BF-028.md) · [BF-029](remediation/tasks/BF-029.md) · [BF-034](remediation/tasks/BF-034.md) · [BF-035](remediation/tasks/BF-035.md) · [BF-057](remediation/tasks/BF-057.md)<br>[BF-014](remediation/tasks/BF-014.md) · [BF-013](remediation/tasks/BF-013.md) · [BF-015](remediation/tasks/BF-015.md) · [BF-016](remediation/tasks/BF-016.md) | Test distinct client limits, origin denial, stale CSRF and revocation of one device. The cookie jar must send refresh on logout. Recheck in the M8 browser run. |
| **M5 · Finish credential and recovery flows** | [BF-017](remediation/tasks/BF-017.md) · [BF-018](remediation/tasks/BF-018.md) · [BF-019](remediation/tasks/BF-019.md) · [BF-020](remediation/tasks/BF-020.md) · [BF-021](remediation/tasks/BF-021.md) · [BF-023](remediation/tasks/BF-023.md)<br>[BF-024](remediation/tasks/BF-024.md) · [BF-025](remediation/tasks/BF-025.md) · [BF-026](remediation/tasks/BF-026.md) · [BF-027](remediation/tasks/BF-027.md)<br>[BF-063](remediation/tasks/BF-063.md) · [BF-064](remediation/tasks/BF-064.md) · [BF-066](remediation/tasks/BF-066.md) | Recover via a mocked email, verify the access cutoff on two devices, and prove failed writes roll back. Parallel verification, recovery and login attempts obey their limits. Known and unknown accounts receive safe feedback. |
| **M6 · Make tenant admission consistent** | [BF-006](remediation/tasks/BF-006.md) · [BF-050](remediation/tasks/BF-050.md) · [BF-052](remediation/tasks/BF-052.md) · [BF-040](remediation/tasks/BF-040.md) · [BF-054](remediation/tasks/BF-054.md) · [BF-055](remediation/tasks/BF-055.md)<br>[BF-045](remediation/tasks/BF-045.md) · [BF-046](remediation/tasks/BF-046.md) · [BF-047](remediation/tasks/BF-047.md) · [BF-048](remediation/tasks/BF-048.md) · [BF-049](remediation/tasks/BF-049.md)<br>[BF-051](remediation/tasks/BF-051.md) · [BF-053](remediation/tasks/BF-053.md) · [BF-103](remediation/tasks/BF-103.md) | A first owner leaves four free seats. Two different admission paths contest the last seat and only one commits. Rehearse the backfill twice. Confirm continued access to permitted reads after expiry and recovery from mail or session failure. |
| **M7 · Finish Google onboarding** | [BF-031](remediation/tasks/BF-031.md) · [BF-058](remediation/tasks/BF-058.md)<br>[BF-059](remediation/tasks/BF-059.md) · [BF-060](remediation/tasks/BF-060.md) · [BF-061](remediation/tasks/BF-061.md) · [BF-062](remediation/tasks/BF-062.md) | One callback completion through Next. An invitation resumes for explicit acceptance. A new user without an invitation provisions one brand. Rejected or replayed state issues no session. |
| **M8 · Prove the release candidate** | [BF-079](remediation/tasks/BF-079.md) · [BF-078](remediation/tasks/BF-078.md) · [BF-099](remediation/tasks/BF-099.md) · [BF-100](remediation/tasks/BF-100.md)<br>[BF-080](remediation/tasks/BF-080.md) | Run browser and database checks on the candidate revision. Collect recovery evidence. Complete the release checklist last, then make the separate go/no-go decision. |

**Avoid waiting on infrastructure.** If early database assertions depend on M3, record them as pending and prepare the test job against a review branch. Keep dependent work provisional until the required predecessor is accepted. Do not suppress tests or claim a merge gate passed. Run the serial database suite only in an authorized disposable job. Its cleanup truncates tables.

## The customer and order milestone

**After M2**, use a paper walkthrough or disposable UI fixture for the selected brand. Use it to decide the smallest fields and permissions. **After M6**, connect the real workflow to the tested membership and trial checks. Finish it before M8. These steps describe the missing product deliverable. They are outside the remediation queue and do not repurpose a BF ID.

| Small handoff | Deliver and prove |
| --- | --- |
| Agree the contract | Confirm the roles allowed to read and write CRM records, the customer identifier, required order fields, lookup key and one editable field. A low-cost example is customer name and contact, an order reference and summary, and an editable order note. These are proposals. Deny unapproved access. |
| Save and find a customer | Follow the existing Nest, Prisma and Next patterns. Create under the server-authorized brand and retrieve by the agreed lookup. Give the owner a clear existing-customer choice. Confirm saving survives reload and a different brand gets no matching data. |
| Enter a manual order | Select an existing customer or reuse the one just saved. Validate that the customer belongs to the authorized brand on the server. Save once, display the reference and handle a double click or uncertain response without silently duplicating the order. |
| Find and update it | Locate the order by reference, open its detail, change the agreed field and reload. A failed save preserves input. After a brand switch, late results cannot overwrite the current screen. |
| Prove the boundary | With synthetic brands A and B, test foreign customer links, foreign order lookup and edit, revoked membership and expired trial. Assert no foreign rows or partial writes. Run the happy path through the real browser and verify persisted values independently. |

For each handoff, split backend behavior and its test from the UI consumer when the diff grows. Use one agreed JSON example for both agents. Extend the route-policy inventory from [BF-008](remediation/tasks/BF-008.md), the trial check from [BF-049](remediation/tasks/BF-049.md) and the browser harness from [BF-099](remediation/tasks/BF-099.md). Keep the order journey as its own scenario. Passing sign-in tests cannot substitute for it.

Leave catalog, inventory automation, payment processing, shipping integrations, dashboards and reporting outside this slice. Do not introduce a new state library, generic repository layer or design-system migration for a single workflow.

## Decisions to settle once

- **Before M3–M5** — Obtain the approved Node and npm versions, CI runner, allowed origins, proxy chain, HTTPS termination, request limits, signing configuration and sender. Confirm pre-login CSRF binding, password byte compatibility, maximum residual access after revocation and generic registration response. Use only synthetic settings in model sessions.
- **Before M6** — Provision a finite trial with **five seats total, owner included**. Four remain at signup. Fourteen days is a proposal. Confirm duration, start dates for legacy brands, expiry exceptions and over-limit handling. Preserve existing valid plans and members. Explicitly backfill missing plans, reconcile results and only then roll out removal of the unlimited fallback.
- **Before M7** — Approve the OAuth state store, single-use continuation and first-brand contract. All browser API traffic, including the Google callback, goes through same-origin Next `/api`. Keep Nest private, credentials HttpOnly, and OAuth state and CSRF intact. Resume invitations before onboarding and require explicit acceptance.
- **Throughout** — Only the selected brand’s OWNER may read or manage team settings, invitation lists and seats. Keep recipient flows distinct. MEMBER remains generic with explicitly granted capabilities. A role in A grants nothing in B. Do not silently extend team policy to customer and order permissions.

## Spend expert time on five decisions

The [original review rules](remediation/review.md) still apply. Of the 76 selected cards, **71 carry S and five carry N**. S calls for a different, more capable model in a fresh context. A second OpenRouter model can meet that rule when it is stronger than the implementer. Expert review is a narrower judgment about risk. Use one higher-capability reviewer with the relevant expertise for the specialist cards. Avoid a duplicate model pass.

| Expert checkpoint | Cards to examine together | Decision the reviewer must defend |
| --- | --- | --- |
| Access control | [BF-003](remediation/tasks/BF-003.md) · [BF-007](remediation/tasks/BF-007.md) · [BF-039](remediation/tasks/BF-039.md) | Check the authoritative membership, denial before team data and tenant switches. Include the CRM permission matrix, same-brand customer link and scoped order reads and writes. |
| Identity and revocation | [BF-013](remediation/tasks/BF-013.md) · [BF-014](remediation/tasks/BF-014.md) · [BF-019](remediation/tasks/BF-019.md) · [BF-020](remediation/tasks/BF-020.md) · [BF-021](remediation/tasks/BF-021.md) · [BF-023](remediation/tasks/BF-023.md) · [BF-026](remediation/tasks/BF-026.md) | Agree session binding, credential compatibility and access cutoff in advance. Check cookie scope, concurrent reset issuance and atomic revocation. |
| Ingress | [BF-028](remediation/tasks/BF-028.md) · [BF-032](remediation/tasks/BF-032.md) · [BF-035](remediation/tasks/BF-035.md) · [BF-056](remediation/tasks/BF-056.md) · [BF-057](remediation/tasks/BF-057.md) | Review the actual trust chain, fixed upstream, origin validation and signing configuration. A stub cannot establish the deployed network boundary. |
| Data integrity | [BF-045](remediation/tasks/BF-045.md) · [BF-046](remediation/tasks/BF-046.md) · [BF-047](remediation/tasks/BF-047.md) · [BF-048](remediation/tasks/BF-048.md) · [BF-049](remediation/tasks/BF-049.md) · [BF-051](remediation/tasks/BF-051.md) | Review trial semantics, additive migration, backfill and last-seat serialization. Include the new customer and order constraints. Require separate database-owner evidence for rollout. |
| Google identity | [BF-058](remediation/tasks/BF-058.md) · [BF-059](remediation/tasks/BF-059.md) · [BF-061](remediation/tasks/BF-061.md) · [BF-062](remediation/tasks/BF-062.md) | Check state persistence, invitation precedence, continuation isolation, single completion and first-brand idempotency. |

**25 cards need specialist attention around these boundaries.** Review the design before irreversible choices, then review only the relevant diffs and tests before each affected merge. Share context across related cards but record a verdict against each exact revision. The new CRM permission matrix, data relationships and first tenant-scoped write also need architectural review. Reuse that approved pattern for routine forms and display work.

**The other 51 release cards** can use automated checks plus a fresh OpenRouter reviewer. For the 46 remaining S cards select a stronger model than the implementer. For the five N cards ([BF-070](remediation/tasks/BF-070.md) · [BF-072](remediation/tasks/BF-072.md) · [BF-073](remediation/tasks/BF-073.md) · [BF-074](remediation/tasks/BF-074.md) · [BF-064](remediation/tasks/BF-064.md)) a second economical model is sufficient. Examples include removing sensitive debug output without changing control flow, checking response fixtures or adding a test for a settled contract. Do not spend expert time restating passing tests.

Escalate any diff that changes an approved trust boundary, exposes new data, weakens a denial or concurrency assertion, changes lock ordering, edits destructive SQL or grants CI access to secrets. A real exposure investigation, migration approval, recovery drill and release decision belong to the authorized operator. In a solo project the developer may own those duties. A model verdict cannot replace them.

## Work outside the default release path

### Capability gates

- [BF-043](remediation/tasks/BF-043.md) · [BF-044](remediation/tasks/BF-044.md) — Before ownership transfer, member removal or real account deletion. Keep those operations unavailable meanwhile. Review invariants and restrictive deletion with a database expert.
- [BF-071](remediation/tasks/BF-071.md) · [BF-101](remediation/tasks/BF-101.md) — If clean CI cannot resolve supported lint dependencies. Diagnose first. Use the authorized dependency job only for a confirmed mismatch.
- [BF-067](remediation/tasks/BF-067.md) — If a release path exposes an internal error or confuses a permission failure with success. Unsafe output is a blocker even if general error cleanup is deferred.
- [BF-022](remediation/tasks/BF-022.md) — Before advertising variable session persistence. Obtain approval to remove the inactive option or agree a real policy. Do not promise longer or shorter sessions.
- [BF-065](remediation/tasks/BF-065.md) — Before inviting users who need Cyrillic brand names. Test the intended pilot names before opening registration.
- [BF-081](remediation/tasks/BF-081.md) · [BF-082](remediation/tasks/BF-082.md) — If agent instructions or the failing UI brief block the next task. Use the task card directly for context. Reconcile the preset with the owner before generating components.

### Optional product improvements

- [BF-068](remediation/tasks/BF-068.md) · [BF-083](remediation/tasks/BF-083.md) — Polish localized errors and team section retries once basic denial and failure feedback work.
- [BF-084](remediation/tasks/BF-084.md) · [BF-085](remediation/tasks/BF-085.md) — Add a global notification host or clean up unused dashboard claims if still needed. The live order entry must already give inline feedback and have a working destination.
- [BF-086](remediation/tasks/BF-086.md) · [BF-087](remediation/tasks/BF-087.md) · [BF-088](remediation/tasks/BF-088.md) — Improve the team dialog, language and narrow layouts. Move the relevant fix forward if a pilot user cannot complete a required action.

### Technical debt

- [BF-089](remediation/tasks/BF-089.md) · [BF-090](remediation/tasks/BF-090.md) · [BF-091](remediation/tasks/BF-091.md) · [BF-094](remediation/tasks/BF-094.md) — Feature extraction and client cleanup. Wait for repeated maintenance friction.
- [BF-092](remediation/tasks/BF-092.md) · [BF-093](remediation/tasks/BF-093.md) · [BF-095](remediation/tasks/BF-095.md) — Provider deduplication, status helpers and principal projection. Escalate changes to live permissions or transaction boundaries for expert review.
- [BF-096](remediation/tasks/BF-096.md) · [BF-097](remediation/tasks/BF-097.md) · [BF-098](remediation/tasks/BF-098.md) — Measure before adding invitation pagination. This work is unrelated to finding a customer order.
- [BF-102](remediation/tasks/BF-102.md) — Package declaration cleanup in a separately approved maintenance window.

These 27 cards keep their original dependencies and review flags. When promoting one, pull in every missing prerequisite in [queue order](remediation/README.md). Record why an applicable high-risk capability remains unavailable or how its risk is controlled. Do not mark deferred work complete.

## Daily routine and release decision

1. **One active card.** Read the prompt, named files, one direct consumer and the nearest test. Paste only that context into the implementation model. Give it one failing example and the allowed paths. Skip a planning call for routine work.
2. **Run checks locally first.** Use the card’s focused regression case while iterating and its verification commands before handoff. Run typecheck, lint and package tests once per unchanged revision in an isolated checkout without real environment files. Reuse green CI evidence for that revision. Keep private values, full logs and unrelated files out of prompts.
3. **Buy one narrow review.** Send the independent reviewer the card, diff, relevant unchanged contract and concise results. Ask for a failing case or approval. If the same check fails twice, stop retrying blindly and send the smallest reproduction to the stronger model. Re-review changed lines and affected behavior.
4. **Keep one evidence line** per task outside the backlog, using `ID / revision / checks / reviewer verdict / pending evidence / owner`. Keep blocked, implemented, verified and released distinct.

**Go only when** the owner can perform the complete customer and order journey after a fresh login and reload, denial and rollback cases pass, all selected and triggered cards have revision-specific evidence, and no applicable critical or high issue remains unaddressed. Require real browser results, isolated database results, a reconciled backfill, private exposure disposition, readiness, a successful restore rehearsal and operator sign-off. Otherwise keep the release on hold and address the first missing proof.

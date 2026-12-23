# Independent review before merge

[Ordered queue](README.md) · [External gates](gates.md)

**S — independent stronger-model review required.** Use a different, more capable model and a fresh context. Supply the task, the exact diff, the relevant unchanged producer and consumer, the associated tests and sanitized results. Review the change in its own right. A self-review or a successful command alone does not meet this gate. The final paragraph on each card states the specific question to answer.

**N — standard review.** Escalate to S if the implementation reaches authorization, credential handling, tenant selection, persisted data, public contract changes, CI permissions or deployment trust boundaries beyond the original scope. Split unrelated work into a separate proposal.

## Copyable reviewer prompt

```text
Independently review the supplied BF task and exact revision. Do not edit files. Check the relevant finding, prerequisites, owner decisions, excluded scope and the card's final review question. Trace changed behavior through its direct callers and consumers. For each acceptance criterion cite a test or identify missing evidence. Check denial, rollback, stale state and partial failure where relevant. Do not use real secrets or call external services. Identify any unreviewed schema, permission or API change. Return APPROVE, CHANGES REQUIRED or BLOCKED, with file and symbol, observed evidence, minimum correction and test required. Separate merge blockers from operator-only rollout gates. Approval applies to the reviewed revision only.
```

## Evidence record

- Task ID, revision, reviewer model, independent verdict and any owner decision reference.
- Changed paths and the exact scenario that failed before the change.
- Commands actually run, pass or fail, pre-existing failures and any skipped checks.
- Required CI or browser results, migration rehearsal, operator action and responsible owner where applicable.
- Remaining risks, blocking criteria and the revision reviewed after corrections.

An S task needs an independent approval before merge. Unmet acceptance criteria stay open. A narrower draft or a disabled rollout may be reviewed separately when explicitly scoped. No model approval authorizes production access, incident actions, applying SQL or releasing the application.

## Stronger-model queue

[BF-001](tasks/BF-001.md), [BF-002](tasks/BF-002.md), [BF-003](tasks/BF-003.md), [BF-004](tasks/BF-004.md), [BF-005](tasks/BF-005.md), [BF-006](tasks/BF-006.md), [BF-007](tasks/BF-007.md), [BF-008](tasks/BF-008.md), [BF-009](tasks/BF-009.md), [BF-010](tasks/BF-010.md), [BF-011](tasks/BF-011.md), [BF-012](tasks/BF-012.md), [BF-013](tasks/BF-013.md), [BF-014](tasks/BF-014.md), [BF-015](tasks/BF-015.md), [BF-016](tasks/BF-016.md), [BF-017](tasks/BF-017.md), [BF-018](tasks/BF-018.md), [BF-019](tasks/BF-019.md), [BF-020](tasks/BF-020.md), [BF-021](tasks/BF-021.md), [BF-023](tasks/BF-023.md), [BF-024](tasks/BF-024.md), [BF-025](tasks/BF-025.md), [BF-026](tasks/BF-026.md), [BF-027](tasks/BF-027.md), [BF-028](tasks/BF-028.md), [BF-029](tasks/BF-029.md), [BF-030](tasks/BF-030.md), [BF-031](tasks/BF-031.md), [BF-032](tasks/BF-032.md), [BF-033](tasks/BF-033.md), [BF-034](tasks/BF-034.md), [BF-035](tasks/BF-035.md), [BF-036](tasks/BF-036.md), [BF-037](tasks/BF-037.md), [BF-038](tasks/BF-038.md), [BF-039](tasks/BF-039.md), [BF-040](tasks/BF-040.md), [BF-041](tasks/BF-041.md), [BF-042](tasks/BF-042.md), [BF-043](tasks/BF-043.md), [BF-045](tasks/BF-045.md), [BF-046](tasks/BF-046.md), [BF-047](tasks/BF-047.md), [BF-048](tasks/BF-048.md), [BF-049](tasks/BF-049.md), [BF-050](tasks/BF-050.md), [BF-051](tasks/BF-051.md), [BF-052](tasks/BF-052.md), [BF-053](tasks/BF-053.md), [BF-059](tasks/BF-059.md), [BF-060](tasks/BF-060.md), [BF-069](tasks/BF-069.md), [BF-056](tasks/BF-056.md), [BF-057](tasks/BF-057.md), [BF-058](tasks/BF-058.md), [BF-061](tasks/BF-061.md), [BF-062](tasks/BF-062.md), [BF-075](tasks/BF-075.md), [BF-044](tasks/BF-044.md), [BF-054](tasks/BF-054.md), [BF-055](tasks/BF-055.md), [BF-063](tasks/BF-063.md), [BF-066](tasks/BF-066.md), [BF-067](tasks/BF-067.md), [BF-071](tasks/BF-071.md), [BF-076](tasks/BF-076.md), [BF-077](tasks/BF-077.md), [BF-078](tasks/BF-078.md), [BF-079](tasks/BF-079.md), [BF-099](tasks/BF-099.md), [BF-100](tasks/BF-100.md), [BF-101](tasks/BF-101.md), [BF-103](tasks/BF-103.md), [BF-080](tasks/BF-080.md), [BF-092](tasks/BF-092.md), [BF-093](tasks/BF-093.md), [BF-095](tasks/BF-095.md), [BF-096](tasks/BF-096.md), [BF-097](tasks/BF-097.md), [BF-102](tasks/BF-102.md)

## Standard queue

[BF-022](tasks/BF-022.md), [BF-072](tasks/BF-072.md), [BF-081](tasks/BF-081.md), [BF-064](tasks/BF-064.md), [BF-065](tasks/BF-065.md), [BF-068](tasks/BF-068.md), [BF-070](tasks/BF-070.md), [BF-073](tasks/BF-073.md), [BF-074](tasks/BF-074.md), [BF-082](tasks/BF-082.md), [BF-083](tasks/BF-083.md), [BF-084](tasks/BF-084.md), [BF-085](tasks/BF-085.md), [BF-086](tasks/BF-086.md), [BF-087](tasks/BF-087.md), [BF-088](tasks/BF-088.md), [BF-089](tasks/BF-089.md), [BF-090](tasks/BF-090.md), [BF-091](tasks/BF-091.md), [BF-094](tasks/BF-094.md), [BF-098](tasks/BF-098.md)

# Audit crosswalk

[Ordered queue](README.md) · [Source audit](../../audit/initial-audit.md)

Each row maps an original finding to all tasks that cite it. A task can cover more than one finding. Links point to the audited snapshot. Review the referenced finding when its assumptions matter, without re-running the audit.

| Finding | Severity | Tasks |
| --- | --- | --- |
| [A1](../../audit/initial-audit.md#L66) A second user creation path writes a raw password | Critical | [BF-001](tasks/BF-001.md), [BF-004](tasks/BF-004.md) |
| [A2](../../audit/initial-audit.md#L74) Google credentials and personal data reach logs | Critical | [BF-002](tasks/BF-002.md), [BF-004](tasks/BF-004.md) |
| [A3](../../audit/initial-audit.md#L82) The proxy breaks OAuth and ordinary HTTP semantics | High | [BF-032](tasks/BF-032.md), [BF-033](tasks/BF-033.md), [BF-034](tasks/BF-034.md) |
| [A4](../../audit/initial-audit.md#L90) OAuth completion and state persistence are incomplete | High | [BF-031](tasks/BF-031.md), [BF-059](tasks/BF-059.md), [BF-060](tasks/BF-060.md), [BF-058](tasks/BF-058.md), [BF-061](tasks/BF-061.md), [BF-062](tasks/BF-062.md), [BF-078](tasks/BF-078.md), [BF-100](tasks/BF-100.md) |
| [A5](../../audit/initial-audit.md#L98) Page routing expects cookies the browser will not send | High | [BF-030](tasks/BF-030.md) |
| [A6](../../audit/initial-audit.md#L106) Logout can report success without revoking the session | High | [BF-014](tasks/BF-014.md), [BF-015](tasks/BF-015.md), [BF-016](tasks/BF-016.md), [BF-078](tasks/BF-078.md) |
| [A7](../../audit/initial-audit.md#L114) CSRF and authentication failures share a retry path | High | [BF-010](tasks/BF-010.md), [BF-011](tasks/BF-011.md), [BF-012](tasks/BF-012.md), [BF-013](tasks/BF-013.md), [BF-035](tasks/BF-035.md) |
| [A8](../../audit/initial-audit.md#L122) Rate-limit annotations lack enforcement on auth routes | High | [BF-027](tasks/BF-027.md), [BF-028](tasks/BF-028.md), [BF-029](tasks/BF-029.md) |
| [A9](../../audit/initial-audit.md#L130) Password recovery and change enforce different rules | High | [BF-017](tasks/BF-017.md), [BF-018](tasks/BF-018.md), [BF-019](tasks/BF-019.md) |
| [A10](../../audit/initial-audit.md#L138) Revocation and expiry semantics diverge | High | [BF-009](tasks/BF-009.md), [BF-020](tasks/BF-020.md), [BF-021](tasks/BF-021.md), [BF-022](tasks/BF-022.md), [BF-023](tasks/BF-023.md) |
| [A11](../../audit/initial-audit.md#L146) Single-use account operations rely on unguarded writes | High | [BF-024](tasks/BF-024.md), [BF-025](tasks/BF-025.md), [BF-026](tasks/BF-026.md) |
| [A12](../../audit/initial-audit.md#L154) Account lookup, registration feedback and delivery disagree | Medium | [BF-063](tasks/BF-063.md), [BF-064](tasks/BF-064.md), [BF-065](tasks/BF-065.md), [BF-066](tasks/BF-066.md) |
| [T1](../../audit/initial-audit.md#L164) Non-owners can read team settings | High | [BF-003](tasks/BF-003.md), [BF-005](tasks/BF-005.md), [BF-039](tasks/BF-039.md) |
| [T2](../../audit/initial-audit.md#L177) The first membership silently chooses the working brand | High | [BF-038](tasks/BF-038.md), [BF-039](tasks/BF-039.md), [BF-040](tasks/BF-040.md), [BF-060](tasks/BF-060.md) |
| [T3](../../audit/initial-audit.md#L185) Multiple authorization conventions invite future scoping errors | Medium | [BF-006](tasks/BF-006.md), [BF-007](tasks/BF-007.md), [BF-008](tasks/BF-008.md) |
| [T4](../../audit/initial-audit.md#L193) Ordinary signup grants unlimited seats | High | [BF-045](tasks/BF-045.md), [BF-046](tasks/BF-046.md), [BF-047](tasks/BF-047.md), [BF-048](tasks/BF-048.md), [BF-049](tasks/BF-049.md), [BF-059](tasks/BF-059.md), [BF-103](tasks/BF-103.md) |
| [T5](../../audit/initial-audit.md#L201) Resending expired invitations can defeat newer decisions | High | [BF-050](tasks/BF-050.md) |
| [T6](../../audit/initial-audit.md#L209) Preview and admission disagree on seats and privacy | Medium | [BF-051](tasks/BF-051.md), [BF-052](tasks/BF-052.md), [BF-053](tasks/BF-053.md) |
| [T7](../../audit/initial-audit.md#L217) Partial success is presented as completion | Medium | [BF-040](tasks/BF-040.md), [BF-054](tasks/BF-054.md), [BF-055](tasks/BF-055.md) |
| [T8](../../audit/initial-audit.md#L225) Ownership and tenant removal lack a safe lifecycle | High | [BF-043](tasks/BF-043.md), [BF-044](tasks/BF-044.md) |
| [T9](../../audit/initial-audit.md#L233) Historical migrations assume empty tables | High | [BF-041](tasks/BF-041.md), [BF-042](tasks/BF-042.md), [BF-077](tasks/BF-077.md) |
| [T10](../../audit/initial-audit.md#L241) Query shape and index choices need measurement | Medium | [BF-095](tasks/BF-095.md), [BF-096](tasks/BF-096.md), [BF-097](tasks/BF-097.md), [BF-098](tasks/BF-098.md) |
| [F1](../../audit/initial-audit.md#L251) Browser types contradict the public response | High | [BF-036](tasks/BF-036.md), [BF-037](tasks/BF-037.md) |
| [F2](../../audit/initial-audit.md#L266) Unavailable data is rendered as empty or successful | Medium | [BF-005](tasks/BF-005.md), [BF-068](tasks/BF-068.md), [BF-083](tasks/BF-083.md), [BF-084](tasks/BF-084.md), [BF-085](tasks/BF-085.md) |
| [F3](../../audit/initial-audit.md#L274) Route files own feature workflows | Medium | [BF-089](tasks/BF-089.md), [BF-090](tasks/BF-090.md), [BF-091](tasks/BF-091.md), [BF-094](tasks/BF-094.md) |
| [F4](../../audit/initial-audit.md#L282) Locale, semantics and mobile handling drift | Medium | [BF-086](tasks/BF-086.md), [BF-087](tasks/BF-087.md), [BF-088](tasks/BF-088.md) |
| [B1](../../audit/initial-audit.md#L290) Repeated service registration makes security changes easy to miss | Medium | [BF-056](tasks/BF-056.md), [BF-092](tasks/BF-092.md), [BF-093](tasks/BF-093.md), [BF-095](tasks/BF-095.md) |
| [B2](../../audit/initial-audit.md#L298) Domain errors and operational failures are conflated | Medium | [BF-009](tasks/BF-009.md), [BF-010](tasks/BF-010.md), [BF-067](tasks/BF-067.md), [BF-068](tasks/BF-068.md) |
| [R1](../../audit/initial-audit.md#L308) A checkout cannot reproduce the reviewed integration yet | High | [BF-069](tasks/BF-069.md) |
| [R2](../../audit/initial-audit.md#L316) Runtime and peer ranges need a supported baseline | Medium | [BF-070](tasks/BF-070.md), [BF-071](tasks/BF-071.md), [BF-101](tasks/BF-101.md), [BF-102](tasks/BF-102.md) |
| [R3](../../audit/initial-audit.md#L324) Production configuration lacks a single validated contract | High | [BF-028](tasks/BF-028.md), [BF-035](tasks/BF-035.md), [BF-056](tasks/BF-056.md), [BF-057](tasks/BF-057.md), [BF-079](tasks/BF-079.md), [BF-080](tasks/BF-080.md) |
| [R4](../../audit/initial-audit.md#L332) The default checks need hidden setup | Medium | [BF-072](tasks/BF-072.md), [BF-073](tasks/BF-073.md), [BF-074](tasks/BF-074.md), [BF-076](tasks/BF-076.md) |
| [R5](../../audit/initial-audit.md#L340) Coverage misses the browser-to-backend boundary | High | [BF-008](tasks/BF-008.md), [BF-042](tasks/BF-042.md), [BF-075](tasks/BF-075.md), [BF-076](tasks/BF-076.md), [BF-077](tasks/BF-077.md), [BF-078](tasks/BF-078.md), [BF-099](tasks/BF-099.md), [BF-100](tasks/BF-100.md), [BF-103](tasks/BF-103.md), [BF-080](tasks/BF-080.md) |
| [R6](../../audit/initial-audit.md#L348) Agent guidance conflicts with the implementation | High | [BF-081](tasks/BF-081.md), [BF-082](tasks/BF-082.md) |
| [R7](../../audit/initial-audit.md#L356) Unused client paths are tempting examples | Low | [BF-094](tasks/BF-094.md) |

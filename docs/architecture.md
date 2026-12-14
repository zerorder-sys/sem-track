# Data and calculation model

SemTrack runs a single Next.js Node process with a reusable, bounded Mongoose pool (12 connections). Pages use a server-validated actor; custom APIs independently load that actor through Auth.js. No authorization decision depends on the sidebar, a URL parameter or a client-provided role.

Encrypted JWTs are stored in HTTP-only cookies (`Secure` and host-prefixed on HTTPS). An absolute
eight-hour deadline applies even when the session endpoint refreshes the cookie. Each request must
match an active, unarchived account, its current `sessionVersion` and one of its ten most recent login
IDs. Sign-out removes that login ID. Account-wide revocation and password changes advance the version.
Staff page links include a separate random value that changes on each sign-in. It is never the login ID
or a credential. Opening `/` resolves the current dashboard.

```text
Department ── Class ── Batch ── CurriculumScheme(version)
                │         └── Semester(S1…S8, year, scheme)
                │                 │
                └──── Offering ────┴── Subject
                         │              └── assessment structure / overrides
                         ├── immutable policy snapshot
User(student) ── Enrollment
                    │    └── Examination(offering, category, attempt)
                    ├── Mark(student, exam, version)
                    │     └── CorrectionRequest / AuditLog
                    └── Result(attempt, calculated or official)
Announcement(audience + publish window) ── Notification(read receipt)
```

| Collection | Responsibility / important indexes |
|---|---|
| `users` | Both roles. Unique normalized username, partial unique registration number, unique sparse bootstrap key. Indexed role/class/semester/status. bcrypt hashes are excluded from normal reads. Account revocation increments `sessionVersion`. |
| `departments`, `batches`, `classes` | Department codes, cohort years and class membership. Class names unique within department and batch. Class revision serializes enrollment changes. |
| `curriculumSchemes` | Unique name/version. Bands, rounding, pass criteria, incomplete/failure and supplementary policies, source/verification state. Revising academic rules creates a new document. |
| `semesters` | Unique batch/semester number/academic year. Explicit scheme reference and lifecycle status. |
| `subjects` | Unique curriculum/department/code. Type, credits, raw assessments, scaled group totals, subject-specific pass or grading overrides. |
| `offerings` | Unique class/semester/subject. Immutable snapshot of effective academic policy, title, code and credits. Future catalog edits do not regrade old enrollments. |
| `enrollments` | Unique student/offering. Historical class, semester, subject and scheme version. Every student mark must join to an assigned offering. |
| `examinations` | Unique offering/attempt/category. Raw maximum, point contribution, decimal setting, examination date, opens/deadline, availability and lock. Indexed class/semester/deadline. |
| `marks` | Unique student/exam. Null or numeric value, original maximum, attendance, submission state, independent lock, verification data, optimistic version. Indexed by examination/state and enrollment. |
| `results` | Unique enrollment/attempt/official flag. Recalculation updates that attempt's estimate; later attempts and explicit official attestations are separate records. |
| `correctionRequests` | One open request per mark; proposed numeric score, original mark version, reason, reviewer, decision and time. |
| `announcements`, `notifications` | Optional audience dimensions intersect. Publication and expiry checked when reading. Personal review notices and per-user read receipts persist in MongoDB. |
| `auditLogs` | Append-only application history, indexed by timestamp and entity. Mark history stores before/after values and reason. Credential fields are recursively omitted. |
| `settings`, `loginLimits` | Branding and idempotent installation markers; HMAC-keyed, expiring rate-limit buckets. No cleartext login identifier or IP is required in the limiter. |

## Consistency

Unique indexes are created by bootstrap before traffic is accepted. Account provisioning/enrollment, bulk imports, promotions, mark changes/result recalculation/audits and correction decisions use replica-set transactions. Do not deploy on standalone MongoDB. A mark write touches the examination revision to serialize it against administrative locking and freezes its raw marking scale. The enrollment revision serializes concurrent result recalculations for the same course. Mark versions detect stale forms; a failed bulk write rolls back all members.

New accounts pick up assignments for their class and semester. Adding an offering creates its configured examinations and enrolls current class members. Class transfers retain records; prior class enrollments become historical. Promotions retain earlier semester records. Archives prevent new assignments; exam availability and mark locks are independent of submission states.

## Marks and GPA

1. `DRAFT → SUBMITTED → VERIFIED` or `REJECTED`. An unlocked rejection can return to draft or be resubmitted. Corrections do not silently unlock verified marks. Approved corrections produce a new submitted version requiring verification. Withdrawn or denied requests preserve history.
2. For each configured component, scaled contribution = `raw marks / maximum snapshot × weightage`. Weightage is in **scaled points**, not a percentage of the group. Contributions in each group must add up to its configured maximum. Internal and external groups may have different structures; either can contain zero components.
3. A submitted absence is a known academic zero; a missing, pending, rejected or draft value is **not** a zero. With insufficient input, the relevant group and result remain incomplete. Subject minima use absolute scaled internal, external and aggregate marks. Grade bands use total percentage. Rounding applies to groups, totals and GPA as configured.
4. `SGPA = Σ(credits × grade point) / Σ(counted credits)`. The scheme controls whether an incomplete course withholds GPA or is excluded, and whether a failed course contributes zero, is excluded, or withholds GPA. Zero-credit courses are not GPA denominators.
5. `CGPA = Σ(semester credits × semester GPA) / Σ(semester credits)`. A withheld semester withholds the cumulative estimate; a semester with no countable credits contributes nothing.
6. A completed failure permits a supplementary attempt. With carry-forward enabled, use the first attempt’s internal marks; otherwise require the configured components again. Select the best or latest **completed** attempt per policy. Incomplete retakes do not erase a completed outcome. A prior fail followed by an effective pass is a cleared backlog.
7. A verification flag describes the evidence. University results can only be entered separately by an administrator with a source reference; they do not silently replace locally calculated estimates. Example boundaries are **not official KTU rules**.

## Analytics and privacy

Scores from different maxima are normalized to percent. Class average is the mean of eligible scored assessment entries. Subject median, extremes and distribution operate on scores, not student rank. Pass/fail percentages use complete subject outcomes only. The denominator for pending entries is expected, eligible examinations across enrollments, so students who never created a mark are counted. Subject/class assignments, normalized data and expected rows come from the database.

Student comparison data aggregates within each assigned offering, first per contributor, then across contributors. A MongoDB aggregation suppresses groups with fewer than five contributors; it returns no individual peer record. Student API scopes do not accept cross-class exploration. General dashboard counts include only the selected scope where applicable; the recent administrative activity panel is institution-wide.

Marks pages use an indexed aggregation with `$facet` pagination before hydrating the page. General catalog and student lists use indexed server-side pagination. Class-level analytics and exports assemble the selected academic ledger in bounded queries; these operations target a normal institution cohort, not a warehouse-scale dataset. Charts are lazy-loaded. Private reads use no shared cache. Only theme preference is kept in browser local storage.

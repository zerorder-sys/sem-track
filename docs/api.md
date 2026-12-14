# REST API

Base path `/api`. Auth.js credentials endpoints use the standard Auth.js protocol. All other JSON responses are `{ "success": true, "data": ... }` or `{ "success": false, "error": { "code": 422, "message": "..." } }`. Exports and templates return file bodies. All private responses are `no-store`.

Only readiness and the sign-in protocol are public. The session endpoint returns an empty object without a valid login. All other endpoints require an encrypted HTTP-only session cookie. Browser requests from other origins are rejected. Mutations require an exact `Origin` match with `NEXTAUTH_URL` and `application/json` for application requests with bodies. Auth.js sign-in and sign-out additionally use its CSRF token. Requests use whitelisted strict Zod schemas; Mongo queries are constructed on the server. Dates are ISO 8601 UTC/offset timestamps. IDs are 24-hex Mongo ObjectIds. An administrator is authorized across one institution. A student’s identity is taken only from the validated session.

Statuses: 200 success, 201 created, 400 malformed JSON/current credential error, 401 expired or invalid session, 403 denied/origin/required rotation, 404 unavailable resource, 409 duplicate/locked/stale state, 413 oversized body, 415 wrong media type, 422 validation, 429 too many password changes, 503 readiness failure. Sign-in intentionally gives generic credential feedback, including on throttling or a failed verification check.

## Infrastructure and auth

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | DB ping plus initialized admin; no academic records. |
| GET/POST | `/auth/*` | Auth.js providers, CSRF, credentials callback, session and sign-out. UI uses `signIn("credentials", ...)`. |
| GET | `/auth/captcha` | Issues a five-minute signed login challenge: `{challenge:"What is 4 + 5?",token,expiresAt}` (`expiresAt` is epoch milliseconds). Credentials sign-in must include `captchaToken` and `captchaAnswer`; a missing, wrong, reused or expired challenge fails with the same generic sign-in error. The UI detects expiry, explains it and refreshes the question before submitting credentials. Authentic challenges are consumed once even for a wrong answer. The token contains an answer verifier, not the answer; single-use state is shared in MongoDB and removed by TTL. |
| GET | `/auth/me` | Current validated actor; allowed during forced rotation. |
| POST | `/auth/change-password` | `{currentPassword,newPassword}`. Changes hash, revokes every session, requires sign-in. |
| POST | `/auth/skip-password-change` | `{skip:true}`. Completes optional first-login setup for the authenticated initial administrator or newly created student. Keeps the current password and session; persists the choice. Reset-required accounts cannot skip. |

## Student

Prefix `/student`. Each route revalidates active account status, role and session version. List pages use `page` (1-based) and `limit` (1–100).

| Method | Path | Details |
|---|---|---|
| GET | `/dashboard`, `/performance` | Estimated GPA, series means, history, insights, anonymous comparison, pending entries and notices. Optional `semesterId`. |
| GET | `/semesters`, `/semesters/:id/subjects` | Current/previous assignments only. Subjects include frozen curriculum rules. |
| GET | `/marks` | Paginated **expected** assessments, including ones with no marks document. Optional semester/subject/exam/state/search. |
| POST | `/marks` | Save one owned assessment; schema below. |
| PATCH | `/marks/:id` | Same schema; both exam ownership and existing mark identity must match. |
| POST | `/marks/submit` | `{items:[…]}`; validates and submits 1–60 records atomically. |
| GET | `/marks/:id/history` | Own mark changes, including scores and review reason. |
| GET | `/results`, `/backlogs`, `/calculator` | Own attempts, counted credits/GPA, backlog clearance, calculator inputs. |
| POST, GET | `/correction-requests` | `{markId,requestedMarks,reason}`; list own decisions. |
| DELETE | `/correction-requests/:id` | Withdraw an owned, open request; retain the record. |
| GET | `/announcements`, `/notifications` | Active/visible notices, read status, unread count; latter also includes personal notices. |
| POST | `/notifications/:id/read` | `{announcement:true}` for an announcement ID; `false` for a personal notice ID. |
| GET | `/profile` | Own account, roll/registration identifiers, assignment, private goal. |
| PATCH | `/goal`, `/welcome` | `{goal:8.5}` or `null` to clear; `{skip:true}` dismisses the optional cohort password prompt. |
| GET | `/reports` | Authorized personal download; see reports below. |

Example mark body (substitute an assigned examination ID):

```json
{"examinationId":"000000000000000000000001","marksObtained":35,"attendanceStatus":"PRESENT","version":0,"submit":false}
```

For a new entry use version 0; for edits use the version returned by the previous save. A blank draft uses `null`. `ABSENT` and `PENDING` require `null`. Decimal-enabled exams support hundredths. Dates, status transitions, ownership, maxima, credit points and totals are server-controlled.

## Administration

Prefix `/admin`. Exact create schemas, enums and validation messages are in [`lib/validation.ts`](../lib/validation.ts). All list filters are typed, never raw MongoDB expressions.

| Method | Path | Purpose |
|---|---|---|
| GET | `/dashboard`, `/analytics` | Live operational statistics and normalized class analytics. |
| GET | `/options` | Private catalog identifiers/labels for forms and filters. |
| GET, POST | `/students` | Search/paginate students; create from profile fields with optional `initialPassword`. One-time generated credentials only on creation. |
| GET, PATCH, DELETE | `/students/:id` | Read/edit institutional profile or archive. Profile edits invalidate old sessions. |
| POST | `/students/:id/reset-password` | `{}` generates a temporary password; `{password:"…"}` sets one without echoing it. Revokes sessions and requires rotation. |
| POST | `/students/:id/revoke`, `/students/:id/archive` | `{}`. Revoke current sessions or archive/deactivate account. |
| GET, POST | `/accounts` | Administrator only. List staff accounts or create one with `{fullName,username,role:"ADMIN"\|"MANAGER",isActive?,initialPassword?}`. A generated password is returned once when omitted. |
| GET, PATCH, DELETE | `/accounts/:id` | Administrator only. Read/edit `{fullName?,role?,isActive?}` or archive a staff account. The last active administrator cannot be removed. |
| POST | `/accounts/:id/reset-password`, `/accounts/:id/revoke`, `/accounts/:id/archive` | Administrator only. Reset (generated when `{}`), revoke sessions or archive. A reset requires a password change at next sign-in. |
| GET | `/students/template`, `/subjects/template` | Download CSV header. |
| POST | `/students/import`, `/subjects/import` | `{csv,commit:false}` for preview/row errors; `{csv,commit:true}` revalidates and commits. Maximum 100 rows; no partial import. |
| GET, POST | `/{resource}` | List/create a department, batch, class, semester, subject, scheme, examination or announcement. |
| GET, PATCH, DELETE | `/{resource}/:id` | Read/update/archive. Exam archival disables and locks entry. Existing academic records are retained. |
| GET, POST | `/offerings` | List assignments; `{classId,semesterId,subjectId}` freezes policy, configures exams and enrolls eligible students. |
| POST | `/semesters/:id/clone` | `{classId,toClassId,semesterId}`: copy source subject assignments into the destination class/semester. Review fresh dates/locks. |
| POST | `/classes/promote` | `{classId,semesterId}` for an active next semester of the same batch. |
| POST | `/classes/issue-codes` | `{classId}`. Issue personal codes only for unissued, active shared-password accounts. |
| POST | `/examinations/:id/lock` | `{isLocked:true}` (or `false`); independent of submission state. |
| GET, POST | `/marks` | Expected rows including missing records; administrative entry `{enrollmentId,examinationId,marksObtained,attendanceStatus,reason}`. |
| PATCH | `/marks/:id` | `{action,version,...}`. `EDIT` requires marks, attendance, reason; `REJECT` requires reason; also `VERIFY`, `LOCK`, `UNLOCK`. |
| POST | `/marks/:id/verify`, `/marks/bulk-verify` | `{version}` or `{items:[{id,version}]}`; atomic bulk review. |
| GET | `/marks/:id/history` | Audit history of the mark. |
| GET | `/correction-requests`, `/correction-requests/:id` | List/read requests. |
| POST / PATCH | `/correction-requests/:id/review` / `/correction-requests/:id` | `{approve,reason}`; approval requires the originally requested mark version. |
| POST | `/official-results` | Enrollment ID, attempt, official internal/external marks, grade, grade point, status and source reference. Stored independently of estimates. |
| GET | `/audit-logs`, `/reports` | Paginated logs or scoped file export. |
| GET, PATCH | `/settings` | `{institutionName,appName,logo}`. Logo is empty or a bounded inline PNG/WebP data URL. |

`{resource}` values: `departments`, `batches`, `classes`, `semesters`, `subjects`, `schemes`, `examinations`, `announcements`. Scheme academic edits create a new version. `audience` in an announcement is an object with optional `classId`, `departmentId`, `batchId`; empty means the institution. Criteria intersect. An unverified scheme must not be represented as official. Managers may use administration endpoints except `/accounts` and `/settings`, which are administrator-only.

## Filters and files

Common admin filters: `departmentId`, `batchId`, `classId`, `semesterId`, `subjectId`, `examinationId`, `studentId`, `status`, `q`, `page`, `limit`, as applicable. `GET /admin/students` uses `semesterId` for the current semester and accepts `sort=rollNumber` for roll-number A–Z; the default is newest first. List envelopes contain `items,total,page,limit`. Exports apply to **all matching records**, not the visible list page.

`format=csv|xlsx|pdf`; `report=marks|pending|results|performance|gpa`. Example: `/api/admin/reports?report=pending&format=xlsx&classId=...`. Subject and exam filters narrow the displayed records; a student's semester GPA still counts all their eligible subjects in the selected semester. Student requests for another student's report are denied. CSV formula prefixes are neutralized, XLSX writes text as string cells, and report generation uses in-memory buffers.

Student CSV header:
```csv
fullName,username,rollNumber,registrationNumber,department,batch,class,currentSemester
```
Resolve department by code/name/ID, batch and class by name/ID, semester by `S1`–`S8`, number or ID; ambiguous references require an ID. Subject imports use `name,code,credits,type,department,curriculumSchemeId,assessmentRules,passCriteria`. Encode assessment rules as a quoted JSON CSV field (double internal quote characters); blank pass criteria inherit from the curriculum.

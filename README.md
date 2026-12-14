# SemTrack

A private academic workspace for KTU B.Tech students and their institution. SemTrack records semester assessments, distinguishes drafts from verified marks, and calculates credit-weighted estimates using the institution’s **versioned curriculum**, not a hardcoded KTU grading table.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/zerorder-sys/sem-track)

**Documentation:** [Database & calculation model](docs/architecture.md) · [REST API](docs/api.md) · [Privacy, backups & recovery](docs/operations.md)

## Workspace

- **Students:** overview, marks with autosave and atomic bulk submission, semester history and examination calendar, analytics, SGPA/CGPA, backlog attempts, live target calculator, announcements, notification receipts, profile, private CGPA goal and settings.
- **Administrators:** departments, batches, classes, curriculum versions, semesters and promotions, subject assignments, examination schedules/locks, sortable student records by newest or roll number, individual and CSV account provisioning, administrator/manager staff accounts, access revocation, verification and correction queues, attested university records, scoped analytics, report exports, branding and audit history. Managers can use administration pages but cannot manage staff accounts or system settings.
- **Academic records:** absence, pending results and numeric zero are distinct. Each offering freezes its academic rules. A supplementary attempt has its own examination and result records. A verified input does not turn an estimate into an official university result.
- **Exports:** private CSV, Excel XLSX and PDF, with the selected scope, institution, generation time and academic statistics. Students only receive their own records.
- **Interface:** default dark theme, optional light theme, collapsible sidebar, mobile navigation, self-hosted Inter, accessible dialogs and an installable PWA. The only offline-cached document is a public connection fallback.

### Appearance

The default **Azure Flow** wallpaper uses layered blue waves to reveal the glass refraction.
Open **Appearance settings** to choose a wallpaper, upload one, change theme, or adjust graphics quality.
Cards and sections keep the wallpaper sharp. In Chromium, a curved SVG lens bends the background
at their edges; Balanced uses a smaller map than High. Other browsers use a clear, beveled CSS finish.
Reduced transparency gives opaque surfaces; reduced motion disables interactive movement.
The wallpapers are self-hosted and require no external image service.

## Local setup

Use **Node.js 24.15.0** (the Render pin), npm, and a MongoDB replica set. Atlas works locally; Render is not required. A standalone `mongod` cannot run the multi-document transactions used here.

```sh
git clone https://github.com/zerorder-sys/sem-track.git
cd sem-track
npm ci
```

Copy `.env.example` to `.env.local` (`cp .env.example .env.local`, or `Copy-Item .env.example .env.local` in PowerShell). Generate an authentication secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and put it in that private file.

**Optional local MongoDB:** `docker compose up -d --wait`. The supplied Compose service initializes a single-node replica set and keeps data in a named volume. Set `MONGODB_URI=mongodb://127.0.0.1:27017/semtrack?replicaSet=rs0&directConnection=true`. This development-only service has no database password and binds its published port to loopback. `docker compose stop` preserves the volume.

Configure the initial administrator, then:

```sh
npm run bootstrap:admin
npm run dev
```

Open **http://localhost:3000** and sign in. Sign-in includes a short arithmetic verification check; its signed, single-use challenge expires after five minutes and a fresh question is issued after a failed attempt. No CAPTCHA provider or extra API keys are needed. On first login, the initial administrator and newly created students can **Change password** or **Skip for now** to open their dashboard. Skipping is saved to the account and keeps the current password; **Settings → Change password** remains available later. Academic APIs become available after either choice. An administrator-initiated password reset still requires a change. There is no public signup or default admin login. A deployment containing only an admin correctly shows empty academic records.

Staff use the same sign-in page as students. Bookmark `/` to open the appropriate dashboard. Staff links
are specific to the current login. Only administrators can open **Staff accounts → Create**; new accounts
default to **Manager**. Leave the initial password empty to generate a password shown once.

### Environment

| Variable | Use |
|---|---|
| `MONGODB_URI` | Required. Dedicated Atlas database URI including the database name, or local replica-set URI. Remote production connections require TLS. |
| `AUTH_SECRET` | Required. At least 32 characters of cryptographically random secret material; keep stable across deployments. |
| `AUTH_TRUST_HOST` | Set to `true` behind the configured trusted ingress. Custom mutation origins are checked against the canonical origin, not arbitrary forwarded headers. |
| `NEXTAUTH_URL` | Canonical origin. `http://localhost:3000` locally. Render startup derives this from `RENDER_EXTERNAL_URL`; set explicitly for a custom HTTPS domain. |
| `ADMIN_USERNAME`, `ADMIN_INITIAL_PASSWORD` | Only required to create the first admin. Passwords: minimum 12 characters, maximum 72 UTF-8 bytes for bcrypt. May be removed after successful initialization. |
| `ADMIN_NAME` | Optional, defaults to `Administrator`. |
| `APP_NAME`, `APP_TIMEZONE` | Initial brand (`SemTrack`) and supported display timezone (`Asia/Kolkata`). Timestamps are stored in UTC. |
| `ENABLE_DEMO_DATA` | Defaults to `false`; setting it alone does not seed anything. |
| `AUTHORIZED_COHORT_FILE`, `COHORT_INITIAL_PASSWORD` | Optional, private first-deployment roster and its supplied shared starting password. See below. |
| `PORT` | Production listener; supplied by Render. Defaults to 3000. |

Bootstrap creates indexes and a single initial administrator. It never overwrites passwords. It also enables first-login skipping for older accounts still on their original session version; previously reset or revoked accounts stay restricted. Every production start runs it before starting Next.js on `0.0.0.0:$PORT`. Builds do not open MongoDB connections.

### Authorized 2026–2030 class roster

The supplied **59-account** roster is prepared in the original local workspace as `.private/cohort.csv`. **It is intentionally absent from this Git repository.** College email addresses are the usernames; the three-digit list sequence was used for the initial roll number because the source did not identify official roll numbers. Check these before use. No university registration numbers were inferred.

1. Obtain the college’s authorization for real records and credentials. Use synthetic data for development and testing.
2. Locally, set `AUTHORIZED_COHORT_FILE=.private/cohort.csv`. On Render, add the file as a **Secret File** named `cohort.csv` and set `AUTHORIZED_COHORT_FILE=/etc/secrets/cohort.csv`. The header is `fullName,username,rollNumber`. Do not add a password column.
3. Set `COHORT_INITIAL_PASSWORD` privately to the starting password supplied with the roster. Run bootstrap or deploy. It creates the department, batch, S1–S8, class and accounts in one transaction. S1 is active; S2–S8 are planned, with academic years derived from the batch admission year. No actual subjects or official grading scheme are inferred. A username collision aborts the import without resetting an existing account.
4. In **Classes and batches → Issue class access codes**, select the class. Deliver each unique code privately to its owner. Codes are shown once; only verifiers are stored. If a code is lost, use the student password-reset workflow.
5. Students enter their college email, supplied starting password and **Have a class access code?** value. They can **Skip for now**, change their password immediately, or change it later in Settings. Keeping the shared password also keeps the personal code requirement. Setting a personal password removes the code requirement and revokes earlier sessions.
6. After initialization, remove the roster secret file and both optional cohort variables. Subsequent boots do not reprovision accounts. Administrative password resets still require a change.

For **individual temporary passwords**, run `npm run import:cohort -- .private/cohort.csv` from the local workspace.
This uses the same roster and academic setup, saves one generated password per student to the ignored
`.private/student-logins.csv`, and needs no class access code. Students can change their password or skip
on first login. The command preserves existing accounts and refuses to overwrite an existing login file.

## Academic setup

1. Create a **department** and an **academic scheme**. Review grading thresholds, absolute group pass minima, weights and rounding against the relevant university regulations. Only attest a verified scheme with a checked source URL. The form examples are explicitly unverified.
2. Create a **batch**, **semester** (S1–S8, academic year, scheme) and **class**; set the class’s current semester.
3. Create subjects with credits, type, internal/external totals and component definitions. `maximumMarks` is the raw input scale; `weightage` is the component’s contribution in scaled points. Contributions must sum to their group maximum.
4. Under **Subjects → Assign subject**, choose class, semester and subject. This creates the frozen offering, enrolls current students, and creates exactly the configured assessments. Repeat for another class. Students created later are enrolled automatically.
5. Configure each examination’s dates, availability, decimal permission and raw maximum. The score scale freezes after the first saved mark. For a supplementary attempt, create the required category with the next attempt number.
6. Create students individually or import the downloadable CSV template. Preview and resolve all validation errors before committing. An import is all-or-nothing. Temporary credentials are delivered once, privately. The UI never retrieves an existing password.
7. Review submitted marks. Rejections reopen an eligible, unlocked entry. Corrections to locked or verified marks require a reason and administrator decision. Administrative mark entry and edits are audited.
8. To promote a class, create the next active semester and its subject assignments, then use **Promote class**. It moves active students in the class’s previous current semester; other students retain their assignments. Historical data stays available.

For the initially provisioned roster, configure the appropriate curriculum **before** assigning subjects. No verified KTU scheme is shipped.

### KTU Semester 1 subjects

The reviewed KTU 2024 S1 CSE (Cyber Security) course set is available as a repeatable configuration:

```sh
npm run configure:ktu-s1
npm run configure:ktu-s1 -- --apply
```

The preview and apply commands accept `--department=CSE-CS`, `--batch="2026–2030"`,
`--class="Cyber Security"` and `--semester=1`. The script creates or updates the five
subjects, assigns each offering to the class and creates its examinations. Assessment
components follow the maxima printed on the college sheets: Internal 1 and Internal 2
at 40 raw marks each, assignments as a grouped 15-point component (100, 15 or 30 raw
marks depending on the course), attendance at 5, and the end-semester examination at 60.
Courses whose sheets report only an internal total use one 40-mark internal component
instead of inventing a series split.

The script does not verify the curriculum scheme, grading scale or KTU pass rules. The
existing scheme stays unverified, and the semester examination stays pending until a
verified ESE mark is entered.

### College internal marks

**Internal marks** shows the attendance, activity scores and totals printed on imported college sheets.
Staff can select a class sheet. Students see only their own rows on sheets with an identified course.
These records do not generate university grades or change the editable examination ledger.
The dashboard and analytics views summarize Internal 1, Internal 2, the printed internal total
and attendance from the same sheets; they do not infer a series split when the sheet has none.

To import a prepared private assessment JSON file, run `npm run import:assessments -- <file>` to
preview the roster matches, then append `--apply` to commit. Matching uses names within the specified
class and explicit spelling aliases; printed roll numbers stay with the sheet. A conflict aborts the
batch, and repeating an identical import leaves the existing records intact.

### Optional synthetic demonstration

Against a **development** database with the admin already bootstrapped, set `ENABLE_DEMO_DATA=true`, then run:

```sh
npm run seed:demo
```

Creates one clearly labelled demonstration department/batch/class, S1, three example subjects, ten fictional learners, exams, marks and an announcement. Re-running does not reset accounts. Issue a demo learner a temporary password from Students to sign in. The script refuses production mode; neither startup nor deployment calls it.

## Deploy to Render

1. Push this repository to GitHub, or fork it and change the deploy-button repo URL. Authorize Render to read the repository.
2. Create an Atlas deployment (a free cluster is suitable for evaluation). Create a dedicated database user with `readWrite` on **only the SemTrack database**, including index creation. Use a separate identity for backups.
3. Select the Render region. In Atlas Network Access, allow the **outbound IP/CIDR ranges for that Render region/service**; see [Render outbound addresses](https://render.com/docs/outbound-ip-addresses). If the ranges are only visible after creating the service, configure them then retry deployment. Add only your own IP temporarily if local access is needed.
4. Obtain the Atlas `mongodb+srv://` connection string, URL-encode any reserved characters in its credentials and include the database name. Keep it in secret configuration.
5. Click **Deploy to Render** above. Enter `MONGODB_URI`, `ADMIN_USERNAME` and `ADMIN_INITIAL_PASSWORD`. Render generates `AUTH_SECRET`. Optional private cohort provisioning is separate.
6. Deploy. `/api/health` returns 200 only with a reachable database and an initialized active administrator. If bootstrap fails, verify Atlas access, replica-set connectivity and privileges in the service logs.
7. Open the generated HTTPS URL and log in. Choose **Change password** or **Skip for now** on the first-login screen; the password can also be changed later in Settings. Remove the initial-password environment value after initialization. Import students and configure the academic semesters.

**Custom domain:** Set `NEXTAUTH_URL` on the web service to the exact public HTTPS origin and redeploy.
Check that `/api/auth/providers` reports that origin in the credentials callback URL. A mismatch can
allow reads but reject saves, including staff creation, with `403 Invalid request origin`.

`render.yaml` is a single dynamic Node web service. Its build installs the lockfile dependencies, runs ESLint and creates the production build with TypeScript checks. No build-time DB connection, paid API key, email provider or persistent Render disk is used. Atlas owns persistent data. The Blueprint uses `autoDeployTrigger: 'off'`; change to `commit` for every push or `checksPass` after GitHub checks, then sync the Blueprint. See the [Blueprint specification](https://render.com/docs/blueprint-spec) and [free service restrictions](https://render.com/docs/free).

**Operational limits:** the free web service can spin down after inactivity, incur cold starts, and is subject to workspace quotas, resource limits and service restrictions. Atlas free-tier capacity and backup features are limited. Do not assume an availability SLA, fixed latency, or point-in-time recovery on free plans. Use a supported backup process and prove a restore before storing real academic records.

## Quality checks

```sh
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest starts a disposable **real MongoDB 8.0.16 replica set**. The first test run downloads a platform-specific MongoDB binary; allow network access and sufficient temporary disk space. Playwright starts the production build through the Render startup command on port 3198, with a separate disposable DB, random test passwords and synthetic fixtures. To use installed Chrome set `PLAYWRIGHT_CHANNEL=chrome`. No Atlas or Render account is used by the tests. `npm audit --omit=dev` checks production dependencies.

## Repository

```text
app/                 App Router pages, private layouts, REST and Auth.js handlers
components/          Dashboard views, forms, navigation, tables, charts, shadcn/ui primitives
lib/                 Connection, permissions, security, validation, calculations and summaries
models/              Strict Mongoose collections and indexes
services/            Transactional academic, account, analytics, import and reporting operations
types/               Session and academic view contracts
scripts/             Environment loading, bootstrap, demo seed and cross-platform production start
public/              Manifest, app icons, offline fallback and service worker
assets/fonts/        Licensed static report font
tests/               Vitest and Playwright suites
docs/                Architecture, API and data-management guide
render.yaml          Render Blueprint
compose.yaml         Optional local MongoDB replica set
```

The admin role is institution-wide; separate institutions should have separate deployments/databases. Grade regulations and official result sources require institutional review. No integration with a university records system is implied. Optional extensions include institutional SSO, department-scoped staff roles and opt-in email delivery.

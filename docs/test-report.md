# SemTrack verification — 6 December 2026

## Result

**All 52 automated tests passed: 36 Vitest tests and 16 Playwright browser tests.**
The current production build includes single-use arithmetic CAPTCHA verification, clear recovery when
a verification question expires, refined glass optics, the self-hosted Azure Flow wallpaper, and a fix
that preserves selected marks while confirming bulk verification. The dependency audit reports zero
vulnerabilities after scoped ExcelJS dependency updates.

### Earlier Atlas verification (3 December)

The original Atlas authentication failure was resolved after the database password was corrected.
Follow-up checks connected to the `semtrack` database, initialized `dev.admin`, and returned **200 ready**
from `/api/health`. A real browser sign-in reached the administrator workspace. The private 59-student
cohort was then imported. At the administrator's request, all 59 student accounts were later set to one
shared default password for local testing, and the private login file was updated to match.

A credential-export bug had prefixed one generated password with a spreadsheet-safety apostrophe. The
writer now quotes credential values verbatim and generated passwords always start with a letter or digit.
All 59 student accounts authenticate with the requested shared default password, and a real browser
sign-in reached the student dashboard.

## Environment and checks

- Browser tests exercised the production build through the Render startup command.
- Test storage was a disposable real MongoDB 8.0.16 replica set with synthetic users and records.
- Chrome covered desktop (1440px) and mobile (390px) layouts.
- All 28 dashboard pages were visited at both widths: **56 page checks**, including API responses,
  loading states, application/console errors and horizontal overflow.
- Desktop administrator and mobile student screenshots were also reviewed.
- Glass checks exercised High → Balanced → High, reduced transparency on both cards and the
  appearance panel, reduced-motion persistence, and a reload without hydration/console errors.
- The new local blue-wave asset and aligned lens edges were reviewed in Chrome.
- ESLint, TypeScript, production build and `git diff --check` passed.
- `npm audit --omit=dev` reported **zero vulnerabilities**.
- A synthetic buffered XLSX write/read round trip and archive glob check passed after updating
  ExcelJS's scoped `glob` and `unzipper` dependencies.

## Verified workflows

| Area | Coverage |
|---|---|
| Authentication | Invalid credentials, admin/student roles, protected routes, logout, session revocation, first-login skip and persistence, immediate/later password changes, required changes after resets, same-origin mutation checks. |
| CAPTCHA | Correct/wrong/malformed/expired/tampered tokens; one-time use including concurrent submissions and wrong answers; direct callback rejection without a valid challenge; UI recovery after loading failure, expiry and incorrect answers. |
| Password controls | Independent show/hide controls, keyboard activation, generated credentials, resets and personal class access codes. |
| Student accounts | Creation, duplicate rejection, CSV preview/commit, rejected duplicate imports, initial credentials, archive/deactivation and invalidation of existing sessions. |
| Staff accounts | Administrator-created administrator/manager accounts, generated or supplied initial passwords, optional first-login skip, administrator-only account management, manager access restrictions, reset rotation, archive/session revocation and last-active-administrator protection. |
| Shared-password accounts | Private code issuance, rejection without a code, login with a code, dismissible welcome prompt and conversion to a personal password without a code. |
| Academic setup | Department, curriculum, batch, semester, class and subject forms; assignments, automatic enrollment, cloned configurations, promotion, exam locks, curriculum revisions and preservation of offering snapshots/history. |
| Marks | Autosave and persistence, manual save, individual/bulk submission, bulk verification, correction approval/denial/withdrawal, edit history, administrative entry, deadlines/locks, stale/concurrent writes and atomic rollback. |
| Results | Configured weighting and rounding, missing versus zero/absence, incomplete/draft/rejected scores, grade/pass boundaries, credit-weighted SGPA/CGPA, supplementary attempts and backlog clearance. |
| Official records | Explicit attestation, separate display from calculated estimates and audit entries. |
| Reports | Browser PDF/CSV/XLSX downloads, file signatures/content, private response headers, scoped results and cross-account access rejection. |
| Student tools | Persisted CGPA goal, what-if calculator with unchanged saved marks, profile, notices, read receipts, notifications, theme persistence and mobile navigation. |
| Glass appearance | Size-matched Chromium refraction, quality switching and restoration, reduced transparency, motion preferences, default blue-wave wallpaper and no duplicated card rims. |
| Operations | Administrator branding, audit history, bootstrap idempotency, opt-in demo seeding, database reconnect persistence and credential omission from audit payloads. |
| Offline behavior | Public offline fallback; only `/offline.html` stored in the service-worker cache. |

## Earlier configured local environment (3 December)

| Request/check | Result |
|---|---|
| `/login` | 200 |
| `/privacy` | 200 |
| `/manifest.webmanifest` | 200 |
| `/offline.html` | 200 |
| `/api/health` | 200, ready |
| Atlas database authentication | Accepted after correcting the private connection string |
| Administrator initialization | Completed |
| `dev.admin` browser sign-in | Passed; administrator workspace reached |
| Private cohort import | 59 students imported; department, batch, class and S1–S8 created |
| Student sign-in | All 59 accounts set to the requested shared default password; a real browser sign-in reached the student dashboard |
| Student list sorting | Roll-number A–Z and default newest-first ordering verified in the browser |

The broad feature suite used the isolated test database; the Atlas follow-up verified initialization,
readiness, administrator and student sign-in, and import of the private 59-student roster. A deployed
Render service was not verified. Firefox, Safari and physical mobile devices were outside this run.

## Reproduce

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
$env:PLAYWRIGHT_CHANNEL = "chrome"
npm.cmd run test:e2e
npm.cmd audit --omit=dev
```

Browser coverage is in `tests/e2e/features.spec.ts` and `tests/e2e/workspace.spec.ts`.
Database and calculation coverage is in `tests/integration.test.ts` and `tests/calculations.test.ts`.
CAPTCHA token coverage is in `tests/captcha.test.ts`.

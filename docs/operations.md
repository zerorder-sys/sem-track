# Institutional operations

## Before using real records

The institution is the data controller. Obtain written authorization for the purpose, administrator access, hosting region, retention and student/guardian notice or consent where required. Assign a responsible contact to handle correction, access and deletion requests. The public `/privacy` page describes what the service collects. Never seed demonstration environments from production backups or place real rosters, access codes, password lists or exports in Git.

Use a dedicated, least-privileged Atlas database user and an allowlist limited to approved service egress. Keep Atlas, Render and GitHub administrative accounts individually controlled with MFA. Share temporary credentials privately with the intended student. Each shared-password cohort account has a separate personal code until the student chooses a personal password.

## Backup and restore

1. Define recovery point/time objectives and a retention period with the institution. Use available Atlas snapshots or a scheduled encrypted logical backup to **institution-controlled** storage. The free Render service has no persistent local backup disk.
2. Use a separate least-privileged backup identity. For a logical backup, take a consistent snapshot using supported Atlas tooling or pause academic writes during an authorized maintenance window. Use `mongodump --config <private-tools-config> --archive=<private-archive> --gzip` with MongoDB Database Tools. Place the URI in a permission-restricted config, not in source or shell history. Encrypt the archive before moving it and control access to its keys separately.
3. Test restore into an **isolated, empty database**. Use `mongorestore --config <private-restore-config> --archive=<private-archive> --gzip`, selecting/mapping the intended database namespace if restoring under a new name. Do not restore over live data as an initial validation step.
4. Point a non-public recovery instance at the restored database with a **different `AUTH_SECRET`**. Check bootstrap idempotency, collection/index counts, ownership constraints, marks histories, attempt counts and sample report reconciliation against the backup manifest. Revoke restored sessions before returning it to service.
5. Record the restore date, operator, verified sample and any gap. A production cutover needs institutional approval and a new database backup. Retain the former database read-only for the approved rollback window.

Keep credentials and encryption keys recoverable via your institutional secret-management process. Password hashes, institutional marks and account identifiers in a backup remain sensitive even if the application cannot read the original passwords.

## Retention, archive and authorized erasure

Routine deactivation/archival increments session version, blocks sign-in and retains history. It is **not deletion**. Establish retention separately for active accounts, graduated cohorts, detailed audit logs, database backups and exported files. Login quota buckets expire automatically after their fixed window; academic records have no automatic expiry.

For an approved erasure request:

1. Verify requester identity and authorization outside the app, identify the immutable user ID and confirm statutory academic retention/legal holds.
2. Archive the account and revoke sessions. Inventory its enrollments, marks, results, correction requests, notifications/read receipts, and audit records referring to the user as actor, entity or in before/after values. Inspect names/identifiers in free-text review notes and exported reports.
3. An authorized DBA prepares and reviews a **user-ID-scoped** transaction or a pseudonymization plan in a restored test database. Remove/anonymize dependent private records in that transaction. Keep shared classes, examinations, subject offerings, schemes and other students’ records intact. Replace identifying audit payloads where retention permits; preserve a minimal non-identifying authorization record.
4. Compare before/after scoped counts, verify no institutional identifier or personal record is retrievable, verify other students are unaffected, then apply the approved procedure in production. There is no unaudited bulk-delete endpoint.
5. Notify report recipients and apply the approved backup expiry schedule. Document the erasure marker for reapplication after restores; do not return deleted records from a historical backup to production.

## Incident and upgrade handling

- On a suspected account compromise, revoke sessions or reset the affected student's password. A password change or deactivation prevents an old encrypted session from authorizing another request. Rotate `AUTH_SECRET` to invalidate all sessions if the application secret is compromised. Rotate Atlas credentials separately.
- Check `/api/health`, Render startup logs and Atlas connection permissions. Safe production errors do not log request bodies or database URIs. A failed bootstrap keeps the server from accepting traffic; a duplicate username on an authorized cohort import should be resolved deliberately, not overwritten.
- Schedule dependency/security updates, run the complete tests, validate the current Render schema, back up the database and deploy a tested commit. Never delete database records to make a redeploy succeed.
- Sensitive content is not offline-enabled. Existing in-browser drafts may be lost if connectivity fails before a save is acknowledged. A student should check the saved state before leaving; no marks are stored in localStorage or Cache Storage.

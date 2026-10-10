# Managed pilot release and maintenance runbook

Updated: 10 October 2026. Product display name: FI/OS.

Follow [production setup](PRODUCTION_SETUP.md) for the agreed London deployment
and ordered Firebase, business Microsoft/TOTP, hosting and hosted-test gates.
The business tenant and monthly budget remain pending. Do not treat local
compilation or configuration preflight as hosted acceptance.

## Deployment gate

1. Configure the Firebase project, Identity Platform, Microsoft provider and
   required TOTP. Use a permitted Microsoft tenant and Firebase redirect domain.
   Bootstrap a named administrator; test a lead, reviewer and auditor account.
2. Deploy Firestore rules/indexes and Storage rules. Keep browser access denied.
   Give the server identity only the required database, Auth and private-bucket
   IAM permissions. Place Firebase and Storage in the agreed region.
3. Set managed authentication, `FIO_STORAGE_MODE=firebase`, the private bucket,
   and private-network `FIO_CLAMAV_HOST`/port. Keep demo authentication disabled
   in the client deployment. Configure HTTPS, secrets, managed backups and
   request-budget TTL for `requestBudgets.expiresAt`.
4. Establish opening usage for any existing organisation before enabling pilot
   allowances. Agree the limits and explicit workspace retention expiry with
   the client. A product retention label does not itself authorize deletion.
5. In the hosted browser, complete Microsoft and TOTP; upload an approved
   synthetic CSV, process it, inspect source lineage, record a correction and
   review decision, complete Control/Assess/Investigate approval, create an
   export version and download it. Compare checksum and audit events.
6. Verify tenant isolation, disabled membership and revoked sessions, Storage
   browser denial, real scanner rejection using an approved antivirus test
   sample, and fail-closed scanner downtime. Confirm no source values or secrets
   enter infrastructure logs.
7. Restore a synthetic backup in the hosted infrastructure and verify source
   bytes, evidence/reviews and export checksums. Record backup schedule,
   retention, recovery owner, measured recovery time and permitted data loss.
8. Measure hosted page and API latency at agreed load. Have named finance,
   security and accessibility reviewers sign off the pilot template, labelled
   rule set and interface. Set `FIO_FIREBASE_MANAGED_JOURNEY_READY=true` only
   after this evidence is recorded.

## Local regression commands

Node 22.15+ and Java 21+ are required. Install the lockfile with `npm ci`.
Run static checks, `npm test`, `npm run build` and `npm run test:e2e`.
Playwright uses `.next-e2e` so a port-3108 preview can continue independently.

For the compiled-server boundary check, use a separate local terminal with
Firebase credentials absent, after the production build:

```powershell
$env:FIO_AUTH_MODE = "firebase"
$env:FIO_ALLOW_DEMO_AUTH = "false"
$env:FIO_FIREBASE_MANAGED_JOURNEY_READY = "false"
npm run start --workspace @fio/web -- --port 3109
```

Then run `node scripts/verify-production-boundary.mjs` from another terminal.
It checks unconfigured readiness, security headers, authentication rejection,
foreign-origin rejection and the blocked login screen. It accepts only a
loopback URL and does not exercise configured hosted identity.

Start Firestore in a separate terminal:

```powershell
npx firebase emulators:start --only firestore --project demo-fio-final
```

Then run the guarded local integration suite:

```powershell
$env:FIREBASE_PROJECT_ID = "demo-fio-final"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
npm run test:cloud
```

The suite refuses a non-demo project or non-loopback emulator. It creates only
generated test tenants and public-data fixtures. Unset emulator variables before
using managed credentials. Public CSV fixtures are committed; regenerating the
UCI fixture requires the official workbook in `.local/datasets/online-retail`
and the read-only `scripts/prepare-public-data.py` adapter.

## Offline workspace maintenance

The CLI is an operator tool, not a browser API. Stop all web/worker processes
and disable incoming requests before setting `FIO_MAINTENANCE_MODE=offline`.
Use scoped Firebase credentials and an active organisation administrator UID.
Keep the 32-byte backup encryption key in a separate secret store. Never place
it alongside the encrypted backup or print it to logs.

```powershell
# Set the project credentials, private storage configuration and backup key
# through the secret store/environment, then use explicit target identifiers.
node --conditions=react-server --import tsx scripts/workspace-maintenance.ts backup ORG_ID WORKSPACE_ID ADMIN_UID PRIVATE_BACKUP_PATH
node --conditions=react-server --import tsx scripts/workspace-maintenance.ts purge ORG_ID WORKSPACE_ID ADMIN_UID
node --conditions=react-server --import tsx scripts/workspace-maintenance.ts restore ORG_ID WORKSPACE_ID ADMIN_UID PRIVATE_BACKUP_PATH
```

Backup verifies source checksums before encryption. The offline utility supports
at most 15,000 documents and 50 MB of source bytes; larger engagements require
managed Firestore and Storage backups. Product records currently use JSON-safe
strings/numbers for their dates and amounts; portable backup must be reviewed
if richer Firestore types are introduced.

Purge requires archive state, explicit expired `retentionExpiresAt`, no
`legalHold`, no Control processing lock and zero unfinished jobs. It makes the
workspace inaccessible first, deletes private bytes and descendant records,
then retains a small deletion tombstone and safe audit events. Usage remains a
historical cumulative ledger. Infrastructure audit retention and backup expiry
are governed separately by the client's policy.

Restore verifies authenticated encryption, project/organisation/workspace scope
and every file checksum before writes. It requires a missing or fully deleted
workspace and makes the workspace accessible only after its records and files
are restored. Keep the service offline on failure. A partial restore remains
inaccessible and requires operator cleanup of the specific restore target before
retrying; never overwrite an active workspace to recover from a failed restore.

If a worker crashes while holding a Control lock, stop that worker and the web
service, verify its job and partial records, then clear only that workspace's
lock and retry the job. The processing service preserves existing records and
checks every bulk-write result. Do not clear a lock while its owner can run.

## Incident handling

Use the returned correlation ID, safe error code, job state, audit history and
usage ledger for support. Avoid attaching source documents, tokens, QR setup
keys or credentials to logs or tickets. A checksum failure blocks export/source
processing; preserve the affected records and investigate storage integrity
before issuing a replacement reviewed version.

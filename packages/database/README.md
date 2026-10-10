# Phase 2 and Phase 3 database foundation

The application uses PostgreSQL as its authoritative store. Migration
`0001_phase_2_identity_tenancy.sql` creates the identity, tenancy,
workspace-access, idempotency and audit foundation.
`0002_phase_3_workspaces_uploads.sql` adds versioned workspace ownership,
source-file reservations and processing jobs. `0003_phase_3_evidence_foundation.sql`
adds source-linked evidence items and append-only reviewer decisions.

Run the application with a non-superuser database account. PostgreSQL
superusers bypass row-level security. The migration forces row-level security
for table owners, while every application transaction also sets
`app.organisation_id` and `app.user_id` locally before accessing tenant data.

```powershell
docker compose up -d database
$env:DATABASE_URL = "postgresql://fio_app:fio_local_dev@127.0.0.1:5432/finance_integrity_os"
npm run db:migrate
npm run db:seed
```

`db:seed` writes synthetic `.invalid` identities and two example workspaces.
Set `SEED_ADMIN_AUTH0_SUB` to the Auth0 subject used for a local managed-auth
smoke test. Never place that value or any provider secret in source control.

Source file, job, evidence and evidence-review records all carry tenant and
workspace identifiers. Composite foreign keys stop records from linking across
workspaces, and forced row-level security applies to every Phase 3 table.
Evidence reviews reject updates and deletes. The current evidence item holds the
latest reviewed state while the review table preserves each prior decision.

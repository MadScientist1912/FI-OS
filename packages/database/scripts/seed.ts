import { randomUUID } from "node:crypto";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const providerSubject =
  process.env.SEED_ADMIN_AUTH0_SUB ?? "auth0|replace-with-real-subject";
const pool = new Pool({ connectionString });
const client = await pool.connect();

try {
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO users
      (id, identity_provider, identity_provider_subject, email, display_name)
     VALUES ('usr_demo_admin', 'auth0', $1, 'admin@example.invalid', 'Demo administrator')
     ON CONFLICT (id) DO UPDATE SET identity_provider_subject = EXCLUDED.identity_provider_subject`,
    [providerSubject],
  );

  for (const organisation of [
    { id: "org_demo_001", name: "Example Advisory LLP" },
    { id: "org_isolation_002", name: "Isolation Test Practice" },
  ]) {
    await client.query("SELECT set_config('app.organisation_id', $1, true)", [
      organisation.id,
    ]);
    await client.query(
      `INSERT INTO organisations (id, name)
       VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
      [organisation.id, organisation.name],
    );
  }

  await client.query(
    "SELECT set_config('app.organisation_id', 'org_demo_001', true)",
  );
  await client.query(
    `INSERT INTO memberships (id, organisation_id, user_id, role)
     VALUES ('mem_demo_admin', 'org_demo_001', 'usr_demo_admin', 'admin')
     ON CONFLICT (organisation_id, user_id) DO NOTHING`,
  );
  await client.query(
    `INSERT INTO workspaces
      (id, organisation_id, client_name, client_reference, reporting_period_end,
       retention_policy_code, status, created_by)
     VALUES
      ('wsp_demo_001', 'org_demo_001', 'Northstar Components Ltd', 'DEMO-001',
       '2026-03-31', 'pilot_90_days', 'active', 'usr_demo_admin'),
      ('wsp_demo_002', 'org_demo_001', 'Beacon Retail Group', 'DEMO-002',
       '2026-06-30', 'pilot_90_days', 'draft', 'usr_demo_admin')
     ON CONFLICT (id) DO NOTHING`,
  );
  await client.query(
    `INSERT INTO workspace_memberships
      (id, organisation_id, workspace_id, user_id, role)
     VALUES
      ('wsm_demo_001', 'org_demo_001', 'wsp_demo_001', 'usr_demo_admin', 'lead'),
      ('wsm_demo_002', 'org_demo_001', 'wsp_demo_002', 'usr_demo_admin', 'lead')
     ON CONFLICT (organisation_id, workspace_id, user_id) DO NOTHING`,
  );
  await client.query(
    `INSERT INTO audit_events
      (id, organisation_id, actor_user_id, action, subject_type, subject_id,
       correlation_id, safe_metadata)
     VALUES ($1, 'org_demo_001', 'usr_demo_admin', 'organisation.seeded',
       'organisation', 'org_demo_001', $2, '{"source":"synthetic_seed"}'::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    ["aud_seed_phase_2", `cor_${randomUUID()}`],
  );
  await client.query("COMMIT");
  console.log("Seeded synthetic Phase 2 identity and tenancy records");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}

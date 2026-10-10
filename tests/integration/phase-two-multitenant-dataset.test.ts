import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const TENANT_COUNT = 20;
const WORKSPACES_PER_TENANT = 8;

async function setTenant(
  database: PGlite,
  organisationId: string,
  userId: string,
) {
  await database.query(
    "SELECT set_config('app.organisation_id', $1, false), set_config('app.user_id', $2, false)",
    [organisationId, userId],
  );
}

test("20-organisation dataset enforces RLS and explicit workspace access", async () => {
  const database = new PGlite();
  try {
    const migration = await readFile(
      "packages/database/migrations/0001_phase_2_identity_tenancy.sql",
      "utf8",
    );
    await database.exec(migration);

    for (let tenantIndex = 0; tenantIndex < TENANT_COUNT; tenantIndex += 1) {
      const suffix = tenantIndex.toString().padStart(2, "0");
      const organisationId = `org_volume_${suffix}`;
      const userId = `usr_volume_${suffix}`;
      await database.query(
        `INSERT INTO users
          (id, identity_provider, identity_provider_subject, email, display_name)
         VALUES ($1, 'auth0', $2, $3, $4)`,
        [
          userId,
          `auth0|volume-${suffix}`,
          `volume-${suffix}@example.invalid`,
          `Volume user ${suffix}`,
        ],
      );
      await setTenant(database, organisationId, userId);
      await database.query(
        "INSERT INTO organisations (id, name) VALUES ($1, $2)",
        [organisationId, `Volume organisation ${suffix}`],
      );
      await database.query(
        `INSERT INTO memberships (id, organisation_id, user_id, role)
         VALUES ($1, $2, $3, 'lead')`,
        [`mem_volume_${suffix}`, organisationId, userId],
      );

      for (
        let workspaceIndex = 0;
        workspaceIndex < WORKSPACES_PER_TENANT;
        workspaceIndex += 1
      ) {
        const workspaceId = `wsp_volume_${suffix}_${workspaceIndex}`;
        await database.query(
          `INSERT INTO workspaces
            (id, organisation_id, client_name, client_reference,
             reporting_period_end, retention_policy_code, status, created_by)
           VALUES ($1, $2, $3, $4, '2026-03-31', 'pilot_90_days', 'active', $5)`,
          [
            workspaceId,
            organisationId,
            `Client ${suffix}-${workspaceIndex}`,
            `REF_${suffix}_${workspaceIndex}`,
            userId,
          ],
        );
        if (workspaceIndex % 2 === 0) {
          await database.query(
            `INSERT INTO workspace_memberships
              (id, organisation_id, workspace_id, user_id, role)
             VALUES ($1, $2, $3, $4, 'lead')`,
            [
              `wsm_volume_${suffix}_${workspaceIndex}`,
              organisationId,
              workspaceId,
              userId,
            ],
          );
        }
      }
    }

    await database.exec(`
      CREATE ROLE fio_volume_application NOLOGIN;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
        TO fio_volume_application;
      SET ROLE fio_volume_application;
    `);

    for (let tenantIndex = 0; tenantIndex < TENANT_COUNT; tenantIndex += 1) {
      const suffix = tenantIndex.toString().padStart(2, "0");
      const organisationId = `org_volume_${suffix}`;
      const userId = `usr_volume_${suffix}`;
      await setTenant(database, organisationId, userId);

      const tenantVisible = await database.query<{
        id: string;
        organisation_id: string;
      }>("SELECT id, organisation_id FROM workspaces ORDER BY id");
      assert.equal(tenantVisible.rows.length, WORKSPACES_PER_TENANT);
      assert.equal(
        tenantVisible.rows.every(
          (row) => row.organisation_id === organisationId,
        ),
        true,
      );

      const explicitlyAssigned = await database.query<{ id: string }>(
        `SELECT w.id
           FROM workspaces w
           JOIN workspace_memberships wm
             ON wm.organisation_id = w.organisation_id
            AND wm.workspace_id = w.id
          WHERE wm.user_id = $1
            AND wm.status = 'active'
          ORDER BY w.id`,
        [userId],
      );
      assert.equal(explicitlyAssigned.rows.length, WORKSPACES_PER_TENANT / 2);

      const foreignSuffix = ((tenantIndex + 1) % TENANT_COUNT)
        .toString()
        .padStart(2, "0");
      const hidden = await database.query<{ id: string }>(
        "SELECT id FROM workspaces WHERE id = $1",
        [`wsp_volume_${foreignSuffix}_0`],
      );
      assert.equal(hidden.rows.length, 0);

      await database.query(
        `INSERT INTO idempotency_keys
          (organisation_id, idempotency_key, operation, request_hash,
           response_status, response_body, expires_at)
         VALUES ($1, 'shared_volume_key', 'workspace.create', $2,
           201, $3::jsonb, now() + interval '1 hour')`,
        [organisationId, `hash-${suffix}`, JSON.stringify({ tenantIndex })],
      );
      const visibleKey = await database.query<{
        organisation_id: string;
        request_hash: string;
      }>(
        `SELECT organisation_id, request_hash
           FROM idempotency_keys
          WHERE idempotency_key = 'shared_volume_key'`,
      );
      assert.deepEqual(visibleKey.rows, [
        { organisation_id: organisationId, request_hash: `hash-${suffix}` },
      ]);
    }
  } finally {
    await database.close();
  }
});

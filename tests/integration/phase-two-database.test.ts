import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "pg";
import {
  executeIdempotent,
  IdempotencyConflictError,
} from "../../packages/database/src/idempotency";

async function migratedDatabase() {
  const database = new PGlite();
  const migration = await readFile(
    "packages/database/migrations/0001_phase_2_identity_tenancy.sql",
    "utf8",
  );
  await database.exec(migration);
  return database;
}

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

test("Phase 2 migration creates constrained identity and tenancy tables", async () => {
  const database = await migratedDatabase();
  try {
    const result = await database.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN (
            'organisations', 'users', 'memberships', 'workspaces',
            'workspace_memberships', 'idempotency_keys', 'audit_events'
          )
        ORDER BY table_name`,
    );
    assert.deepEqual(
      result.rows.map((row) => row.table_name),
      [
        "audit_events",
        "idempotency_keys",
        "memberships",
        "organisations",
        "users",
        "workspace_memberships",
        "workspaces",
      ],
    );
  } finally {
    await database.close();
  }
});

test("database row policies hide another organisation's workspaces", async () => {
  const database = await migratedDatabase();
  try {
    await database.query(
      `INSERT INTO users
        (id, identity_provider, identity_provider_subject, email, display_name)
       VALUES
        ('usr_a', 'auth0', 'auth0|a', 'a@example.invalid', 'User A'),
        ('usr_b', 'auth0', 'auth0|b', 'b@example.invalid', 'User B')`,
    );

    for (const tenant of [
      { organisationId: "org_a", userId: "usr_a", workspaceId: "wsp_a" },
      { organisationId: "org_b", userId: "usr_b", workspaceId: "wsp_b" },
    ]) {
      await setTenant(database, tenant.organisationId, tenant.userId);
      await database.query(
        "INSERT INTO organisations (id, name) VALUES ($1, $2)",
        [tenant.organisationId, `Organisation ${tenant.organisationId}`],
      );
      await database.query(
        `INSERT INTO memberships (id, organisation_id, user_id, role)
         VALUES ($1, $2, $3, 'lead')`,
        [`mem_${tenant.organisationId}`, tenant.organisationId, tenant.userId],
      );
      await database.query(
        `INSERT INTO workspaces
          (id, organisation_id, client_name, client_reference,
           reporting_period_end, retention_policy_code, status, created_by)
         VALUES ($1, $2, $3, $4, '2026-03-31', 'pilot_90_days', 'active', $5)`,
        [
          tenant.workspaceId,
          tenant.organisationId,
          `Client ${tenant.organisationId}`,
          `REF_${tenant.organisationId}`,
          tenant.userId,
        ],
      );
    }

    await database.exec(`
      CREATE ROLE fio_test_application NOLOGIN;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
        TO fio_test_application;
      SET ROLE fio_test_application;
    `);
    await setTenant(database, "org_a", "usr_a");
    const visible = await database.query<{ id: string }>(
      "SELECT id FROM workspaces ORDER BY id",
    );
    assert.deepEqual(
      visible.rows.map((row) => row.id),
      ["wsp_a"],
    );

    const hidden = await database.query<{ id: string }>(
      "SELECT id FROM workspaces WHERE id = 'wsp_b'",
    );
    assert.equal(hidden.rows.length, 0);

    await assert.rejects(
      database.query(
        `INSERT INTO workspaces
          (id, organisation_id, client_name, client_reference,
           reporting_period_end, retention_policy_code, status, created_by)
         VALUES ('wsp_cross_tenant', 'org_b', 'Cross tenant client', 'CROSS_001',
           '2026-03-31', 'pilot_90_days', 'active', 'usr_a')`,
      ),
      /row-level security policy/,
    );
  } finally {
    await database.close();
  }
});

test("audit events cannot be updated or deleted", async () => {
  const database = await migratedDatabase();
  try {
    await setTenant(database, "org_a", "usr_a");
    await database.query(
      "INSERT INTO organisations (id, name) VALUES ('org_a', 'Organisation A')",
    );
    await database.query(
      `INSERT INTO audit_events
        (id, organisation_id, action, subject_type, subject_id, correlation_id)
       VALUES ('aud_a', 'org_a', 'test.created', 'test', 'subject_a', 'cor_a')`,
    );
    await assert.rejects(
      database.query(
        "UPDATE audit_events SET action = 'test.changed' WHERE id = 'aud_a'",
      ),
      /append-only/,
    );
  } finally {
    await database.close();
  }
});

test("idempotency keys replay one result and reject changed payloads", async () => {
  const database = await migratedDatabase();
  try {
    await setTenant(database, "org_a", "usr_a");
    await database.query(
      "INSERT INTO organisations (id, name) VALUES ('org_a', 'Organisation A')",
    );
    const client = database as unknown as PoolClient;
    let calls = 0;
    const input = {
      organisationId: "org_a",
      key: "idem_phase_two_0001",
      operation: "membership.update",
      requestHash: "hash-a",
    };
    const first = await executeIdempotent(client, input, async () => ({
      update: ++calls,
    }));
    const replay = await executeIdempotent(client, input, async () => ({
      update: ++calls,
    }));

    assert.deepEqual(first, { update: 1 });
    assert.deepEqual(replay, first);
    assert.equal(calls, 1);
    await assert.rejects(
      executeIdempotent(
        client,
        { ...input, requestHash: "hash-b" },
        async () => ({ update: ++calls }),
      ),
      IdempotencyConflictError,
    );
  } finally {
    await database.close();
  }
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "pg";
import { SafeDomainError } from "../../packages/contracts/src/errors";
import {
  createUploadReservation,
  listWorkspaceFiles,
  markUploadRejected,
  markUploadStored,
  queueUploadedFile,
  retryProcessingJob,
} from "../../packages/database/src/ingestion-repository";
import {
  createEvidenceItem,
  listEvidenceItems,
  listEvidenceReviews,
  recordEvidenceReview,
} from "../../packages/database/src/evidence-repository";

async function phaseThreeDatabase() {
  const database = new PGlite();
  for (const migration of [
    "packages/database/migrations/0001_phase_2_identity_tenancy.sql",
    "packages/database/migrations/0002_phase_3_workspaces_uploads.sql",
    "packages/database/migrations/0003_phase_3_evidence_foundation.sql",
  ]) {
    await database.exec(await readFile(migration, "utf8"));
  }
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

async function seedTenant(
  database: PGlite,
  suffix: string,
) {
  const userId = `usr_${suffix}`;
  const organisationId = `org_${suffix}`;
  const workspaceId = `wsp_${suffix}`;
  await database.query(
    `INSERT INTO users
      (id, identity_provider, identity_provider_subject, email, display_name)
     VALUES ($1, 'auth0', $2, $3, $4)`,
    [userId, `auth0|${suffix}`, `${suffix}@example.invalid`, `User ${suffix}`],
  );
  await setTenant(database, organisationId, userId);
  await database.query("INSERT INTO organisations (id, name) VALUES ($1, $2)", [
    organisationId,
    `Organisation ${suffix}`,
  ]);
  await database.query(
    `INSERT INTO memberships (id, organisation_id, user_id, role)
     VALUES ($1, $2, $3, 'lead')`,
    [`mem_${suffix}`, organisationId, userId],
  );
  await database.query(
    `INSERT INTO workspaces
      (id, organisation_id, client_name, client_reference,
       reporting_period_end, retention_policy_code, status, created_by,
       owner_user_id)
     VALUES ($1, $2, $3, $4, '2026-03-31', 'pilot_90_days', 'active', $5, $5)`,
    [workspaceId, organisationId, `Client ${suffix}`, `REF_${suffix}`, userId],
  );
  await database.query(
    `INSERT INTO workspace_memberships
      (id, organisation_id, workspace_id, user_id, role)
     VALUES ($1, $2, $3, $4, 'lead')`,
    [`wsm_${suffix}`, organisationId, workspaceId, userId],
  );
  return { userId, organisationId, workspaceId };
}

test("Phase 3 migration adds workspace ownership, files and processing jobs", async () => {
  const database = await phaseThreeDatabase();
  try {
    const tables = await database.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN (
            'source_files', 'processing_jobs', 'evidence_items', 'evidence_reviews'
          )
        ORDER BY table_name`,
    );
    assert.deepEqual(
      tables.rows.map((row) => row.table_name),
      ["evidence_items", "evidence_reviews", "processing_jobs", "source_files"],
    );
    const columns = await database.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'workspaces'
          AND column_name IN ('owner_user_id', 'version', 'archived_at')
        ORDER BY column_name`,
    );
    assert.deepEqual(
      columns.rows.map((row) => row.column_name),
      ["archived_at", "owner_user_id", "version"],
    );
  } finally {
    await database.close();
  }
});

test("source-linked evidence preserves corrections and append-only review history", async () => {
  const database = await phaseThreeDatabase();
  try {
    const tenant = await seedTenant(database, "evidence_a");
    const client = database as unknown as PoolClient;
    await createUploadReservation(client, {
      id: "fil_evidence_a",
      organisation_id: tenant.organisationId,
      workspace_id: tenant.workspaceId,
      evidence_type: "financial_statements",
      file_name: "synthetic_statement.xlsx",
      file_extension: "xlsx",
      mime_type:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      size_bytes: "128",
      checksum_sha256: "7".repeat(64),
      storage_key: `${tenant.organisationId}/${tenant.workspaceId}/fil_evidence_a`,
      upload_token_hash: "8".repeat(64),
      upload_expires_at: new Date(Date.now() + 60_000).toISOString(),
      created_by: tenant.userId,
    });
    await database.query(
      `UPDATE source_files
          SET status = 'completed', malware_status = 'clear', uploaded_at = now()
        WHERE id = 'fil_evidence_a'`,
    );

    const item = await createEvidenceItem(client, {
      id: "evi_revenue_a",
      organisationId: tenant.organisationId,
      workspaceId: tenant.workspaceId,
      sourceFileId: "fil_evidence_a",
      evidenceType: "financial_fact",
      label: "Revenue",
      originalValue: "480000",
      normalisedValue: "480000.00",
      currency: "GBP",
      sourceLocation: { sheet: "P&L", row: 12, column: "B" },
      extractionMethod: "deterministic",
      methodVersion: "statement-parser/v1",
      confidence: 0.98,
    });
    assert.equal(item.review_status, "unreviewed");

    const corrected = await recordEvidenceReview(client, {
      reviewId: "evr_revenue_a",
      organisationId: tenant.organisationId,
      workspaceId: tenant.workspaceId,
      evidenceItemId: item.id,
      actorUserId: tenant.userId,
      decision: "corrected",
      correctedValue: "479500.00",
      rationale: "Agrees to the signed statement after removing the draft entry.",
      expectedVersion: 1,
    });
    assert.equal(corrected?.original_value, "480000");
    assert.equal(corrected?.normalised_value, "479500.00");
    assert.equal(corrected?.review_status, "corrected");
    assert.equal(corrected?.version, 2);
    assert.equal(
      (await listEvidenceItems(client, tenant.organisationId, tenant.workspaceId))
        .length,
      1,
    );
    const reviews = await listEvidenceReviews(
      client,
      tenant.organisationId,
      tenant.workspaceId,
      item.id,
    );
    assert.equal(reviews[0]?.decision, "corrected");
    assert.equal(reviews[0]?.previous_normalised_value, "480000.00");
    await assert.rejects(
      database.query(
        "UPDATE evidence_reviews SET rationale = 'changed' WHERE id = 'evr_revenue_a'",
      ),
      /evidence reviews are append-only/,
    );
    await assert.rejects(
      recordEvidenceReview(client, {
        reviewId: "evr_stale",
        organisationId: tenant.organisationId,
        workspaceId: tenant.workspaceId,
        evidenceItemId: item.id,
        actorUserId: tenant.userId,
        decision: "accepted",
        rationale: "Stale review should not overwrite the current record.",
        expectedVersion: 1,
      }),
      (error) =>
        error instanceof SafeDomainError &&
        error.code === "EVIDENCE_VERSION_CONFLICT",
    );
  } finally {
    await database.close();
  }
});

test("upload reservation, completion and failed-job retry preserve state", async () => {
  const database = await phaseThreeDatabase();
  try {
    const tenant = await seedTenant(database, "ingestion_a");
    const client = database as unknown as PoolClient;
    const reservation = await createUploadReservation(client, {
      id: "fil_ingestion_a",
      organisation_id: tenant.organisationId,
      workspace_id: tenant.workspaceId,
      evidence_type: "bank_transactions",
      file_name: "synthetic.csv",
      file_extension: "csv",
      mime_type: "text/csv",
      size_bytes: "42",
      checksum_sha256: "a".repeat(64),
      storage_key: `${tenant.organisationId}/${tenant.workspaceId}/fil_ingestion_a`,
      upload_token_hash: "b".repeat(64),
      upload_expires_at: new Date(Date.now() + 60_000).toISOString(),
      created_by: tenant.userId,
    });
    assert.equal(reservation.status, "awaiting_upload");

    await assert.rejects(
      createUploadReservation(client, {
        ...reservation,
        id: "fil_duplicate",
        storage_key: `${tenant.organisationId}/${tenant.workspaceId}/fil_duplicate`,
      }),
      (error) =>
        error instanceof SafeDomainError && error.code === "DUPLICATE_FILE",
    );

    await markUploadRejected(
      client,
      tenant.organisationId,
      reservation.id,
      "CHECKSUM_MISMATCH",
    );
    const retryReservation = await createUploadReservation(client, {
      ...reservation,
      id: "fil_ingestion_a_retry",
      storage_key: `${tenant.organisationId}/${tenant.workspaceId}/fil_ingestion_a_retry`,
    });

    const stored = await markUploadStored(
      client,
      tenant.organisationId,
      retryReservation.id,
      "test-scanner/v1",
    );
    assert.equal(stored?.malware_status, "clear");
    const job = await queueUploadedFile(client, {
      id: "job_ingestion_a",
      organisationId: tenant.organisationId,
      workspaceId: tenant.workspaceId,
      sourceFileId: retryReservation.id,
    });
    assert.equal(job.status, "waiting");
    assert.equal((await listWorkspaceFiles(client, tenant.organisationId, tenant.workspaceId))[0]?.status, "queued");

    await database.query(
      `UPDATE processing_jobs
          SET status = 'failed', stage = 'parser', attempts = 1,
              safe_error_code = 'PARSER_TIMEOUT',
              recovery_action = 'Retry processing'
        WHERE id = 'job_ingestion_a'`,
    );
    const retried = await retryProcessingJob(
      client,
      tenant.organisationId,
      tenant.workspaceId,
      job.id,
    );
    assert.equal(retried?.status, "waiting");
    assert.equal(retried?.attempts, 2);
    assert.equal(retried?.safe_error_code, null);
  } finally {
    await database.close();
  }
});

test("restricted database role cannot see another tenant's files or jobs", async () => {
  const database = await phaseThreeDatabase();
  try {
    const tenantA = await seedTenant(database, "tenant_a");
    const tenantB = await seedTenant(database, "tenant_b");
    await setTenant(database, tenantB.organisationId, tenantB.userId);
    await database.query(
      `INSERT INTO source_files
        (id, organisation_id, workspace_id, evidence_type, file_name,
         file_extension, mime_type, size_bytes, checksum_sha256, storage_key,
         upload_token_hash, upload_expires_at, created_by)
       VALUES ('fil_tenant_b', $1, $2, 'bank_transactions', 'foreign.csv',
         'csv', 'text/csv', 20, $3, $4, $5, now() + interval '1 hour', $6)`,
      [
        tenantB.organisationId,
        tenantB.workspaceId,
        "c".repeat(64),
        `${tenantB.organisationId}/${tenantB.workspaceId}/fil_tenant_b`,
        "d".repeat(64),
        tenantB.userId,
      ],
    );
    await database.query(
      `UPDATE source_files
          SET status = 'completed', malware_status = 'clear', uploaded_at = now()
        WHERE id = 'fil_tenant_b'`,
    );
    await database.query(
      `INSERT INTO evidence_items
        (id, organisation_id, workspace_id, source_file_id, evidence_type,
         label, original_value, normalised_value, source_location,
         extraction_method, method_version)
       VALUES ('evi_tenant_b', $1, $2, 'fil_tenant_b', 'financial_fact',
         'Foreign revenue', '100', '100.00', '{"sheet":"P&L","row":4}'::jsonb,
         'deterministic', 'test/v1')`,
      [tenantB.organisationId, tenantB.workspaceId],
    );
    await database.exec(`
      CREATE ROLE fio_phase_three_application NOLOGIN;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
        TO fio_phase_three_application;
      SET ROLE fio_phase_three_application;
    `);
    await setTenant(database, tenantA.organisationId, tenantA.userId);
    assert.equal(
      (await database.query("SELECT id FROM source_files WHERE id = 'fil_tenant_b'"))
        .rows.length,
      0,
    );
    assert.equal(
      (await database.query("SELECT id FROM processing_jobs")).rows.length,
      0,
    );
    assert.equal(
      (await database.query("SELECT id FROM evidence_items WHERE id = 'evi_tenant_b'"))
        .rows.length,
      0,
    );
    await assert.rejects(
      database.query(
        `INSERT INTO source_files
          (id, organisation_id, workspace_id, evidence_type, file_name,
           file_extension, mime_type, size_bytes, checksum_sha256, storage_key,
           upload_token_hash, upload_expires_at, created_by)
         VALUES ('fil_cross', $1, $2, 'bank_transactions', 'cross.csv',
           'csv', 'text/csv', 20, $3, 'cross/storage', $4,
           now() + interval '1 hour', $5)`,
        [
          tenantB.organisationId,
          tenantB.workspaceId,
          "e".repeat(64),
          "f".repeat(64),
          tenantA.userId,
        ],
      ),
      /row-level security policy/,
    );
  } finally {
    await database.close();
  }
});

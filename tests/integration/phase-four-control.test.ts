import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "pg";
import { processControlJob } from "../../packages/control/src/processor";

async function databaseForPhaseFour() {
  const database = new PGlite();
  for (const migration of [
    "0001_phase_2_identity_tenancy.sql",
    "0002_phase_3_workspaces_uploads.sql",
    "0003_phase_3_evidence_foundation.sql",
    "0004_phase_4_control.sql",
  ]) {
    await database.exec(await readFile(`packages/database/migrations/${migration}`, "utf8"));
  }
  return database;
}

async function seed(database: PGlite) {
  await database.query(`INSERT INTO users
    (id, identity_provider, identity_provider_subject, email, display_name)
    VALUES ('usr_control', 'auth0', 'auth0|control', 'control@example.invalid', 'Control Lead')`);
  await database.query("SELECT set_config('app.organisation_id', 'org_control', false)");
  await database.query("SELECT set_config('app.user_id', 'usr_control', false)");
  await database.query("INSERT INTO organisations (id, name) VALUES ('org_control', 'Control Org')");
  await database.query(`INSERT INTO memberships (id, organisation_id, user_id, role)
    VALUES ('mem_control', 'org_control', 'usr_control', 'lead')`);
  await database.query(`INSERT INTO workspaces
    (id, organisation_id, client_name, client_reference, reporting_period_end,
     retention_policy_code, status, created_by, owner_user_id)
    VALUES ('wsp_control', 'org_control', 'Synthetic Client', 'C-1',
     '2026-03-31', 'pilot_90_days', 'active', 'usr_control', 'usr_control')`);
  await database.query(`INSERT INTO workspace_memberships
    (id, organisation_id, workspace_id, user_id, role)
    VALUES ('wsm_control', 'org_control', 'wsp_control', 'usr_control', 'lead')`);
}

async function source(database: PGlite, id: string, evidenceType: string) {
  await database.query(`INSERT INTO source_files
    (id, organisation_id, workspace_id, evidence_type, file_name, file_extension,
     mime_type, size_bytes, checksum_sha256, storage_key, status, malware_status,
     upload_token_hash, upload_expires_at, uploaded_at, created_by)
    VALUES ($1, 'org_control', 'wsp_control', $2, $3, 'csv', 'text/csv',
      128, $4, $5, 'queued', 'clear', $6, now() + interval '1 hour', now(),
      'usr_control')`, [id, evidenceType, `${id}.csv`, createHash("sha256").update(id).digest("hex"),
      `org_control/wsp_control/${id}`, "a".repeat(64)]);
  const jobId = `job_${id}`;
  await database.query(`INSERT INTO processing_jobs
    (id, organisation_id, workspace_id, source_file_id)
    VALUES ($1, 'org_control', 'wsp_control', $2)`, [jobId, id]);
  return jobId;
}

async function runControl(database: PGlite, jobId: string, csv: string) {
  return processControlJob(database as unknown as PoolClient, {
    organisationId: "org_control", workspaceId: "wsp_control",
    jobId, actorUserId: "usr_control", correlationId: "test-phase-four",
    readSource: async () => new TextEncoder().encode(csv),
  });
}

test("Phase 4 imports source rows, proposes matches and tracks exception history", async () => {
  const database = await databaseForPhaseFour();
  process.env.FIO_SUPPLIER_FINGERPRINT_KEY = "p".repeat(32);
  try {
    await seed(database);
    const bankJob = await source(database, "fil_bank_a", "bank_transactions");
    const bank = await runControl(database, bankJob,
      "date,reference,counterparty,amount,currency\n" +
      "2026-03-01,INV-1,Acme,100.00,GBP\n" +
      "2026-03-02,INV-2,Beta,70.00,GBP\n" +
      "2026-03-01,INV-1,Acme,100.00,GBP\n" +
      "2026-03-05,INV-3,Gamma,25.00,GBP\n" +
      "2026-03-06,INV-4,Delta,40.00,GBP\n");
    assert.equal(bank?.imported, 5);
    assert.equal(bank?.proposals, 0);
    const ledgerJob = await source(database, "fil_ledger_b", "general_ledger");
    const ledger = await runControl(database, ledgerJob,
      "date,reference,counterparty,amount,currency\n" +
      "2026-03-01,INV1,Acme,100.00,GBP\n" +
      "2026-03-04,INV2,Beta,70.40,GBP\n" +
      "2026-03-06,INV4,Delta,40.00,GBP\n");
    assert.equal(ledger?.proposals, 2);
    const proposals = await database.query<{ method: string }>(
      "SELECT method FROM match_proposals ORDER BY method");
    assert.deepEqual(proposals.rows.map((row) => row.method), ["exact", "tolerance"]);
    const exceptions = await database.query<{ exception_type: string }>(
      "SELECT exception_type FROM control_exceptions ORDER BY exception_type");
    assert.ok(exceptions.rows.some((row) => row.exception_type === "duplicate"));
    assert.ok(exceptions.rows.some((row) => row.exception_type === "unmatched"));
    const evidence = await database.query<{ source_location: { row: number } }>(
      "SELECT source_location FROM evidence_items WHERE evidence_type = 'control_transaction'");
    assert.equal(evidence.rows.length, 8);
    assert.ok(evidence.rows.every((row) => row.source_location.row >= 2));
    const replay = await runControl(database, ledgerJob, "invalid");
    assert.equal(replay?.replay, true);

    const laterLedgerJob = await source(database, "fil_ledger_f", "general_ledger");
    await runControl(database, laterLedgerJob,
      "date,reference,counterparty,amount,currency\n2026-03-05,INV3,Gamma,25.00,GBP\n");
    const autoResolved = await database.query<{ status: string }>(
      `SELECT ce.status FROM control_exceptions ce
       JOIN control_transactions ct ON ct.id = ce.transaction_id
       WHERE ce.exception_type = 'unmatched' AND ct.reference = 'INV-3'`);
    assert.equal(autoResolved.rows[0]?.status, "resolved");
    assert.equal((await database.query(
      "SELECT * FROM exception_events WHERE action = 'resolved'")).rows.length, 1);

    const supplierFirst = await source(database, "fil_supplier_c", "supplier_master");
    await runControl(database, supplierFirst,
      "supplier_id,account_number,sort_code,effective_date\nSUP-1,12345678,112233,2026-03-01\n");
    const supplierSecond = await source(database, "fil_supplier_d", "supplier_master");
    await runControl(database, supplierSecond,
      "supplier_id,account_number,sort_code,effective_date\nSUP-1,87654321,112233,2026-03-08\n");
    const changed = await database.query<{ exception_type: string }>(
      "SELECT exception_type FROM control_exceptions WHERE exception_type = 'supplier_change'");
    assert.equal(changed.rows.length, 1);
    const snapshot = await database.query<{ account_fingerprint: string; account_last_four: string }>(
      "SELECT account_fingerprint, account_last_four FROM supplier_snapshots LIMIT 1");
    assert.equal(snapshot.rows[0]?.account_last_four.length, 4);
    assert.equal(snapshot.rows[0]?.account_fingerprint.length, 64);
    const rawAccount = await database.query<{ count: string }>(
      "SELECT count(*) FROM evidence_items WHERE original_value LIKE '%12345678%'");
    assert.equal(Number(rawAccount.rows[0]?.count), 0);

    const history = await database.query("SELECT * FROM control_runs");
    assert.equal(history.rows.length, 5);
    assert.equal((await database.query("SELECT * FROM audit_events WHERE action = 'control.imported'")).rows.length, 5);
  } finally {
    await database.close();
  }
});

test("unsupported layout fails closed and tenant boundaries hide Control rows", async () => {
  const database = await databaseForPhaseFour();
  try {
    await seed(database);
    const jobId = await source(database, "fil_invalid_e", "bank_transactions");
    const result = await runControl(database, jobId, "wrong,columns\n1,2\n");
    assert.equal(result?.status, "needs_input");
    assert.equal(result && "safeErrorCode" in result && result.safeErrorCode,
      "CONTROL_LAYOUT_NEEDS_INPUT");
    assert.equal((await database.query("SELECT * FROM control_transactions")).rows.length, 0);
    await database.query("SELECT set_config('app.organisation_id', 'org_other', false)");
    assert.equal((await database.query("SELECT * FROM control_runs")).rows.length, 0);
    assert.equal((await database.query("SELECT * FROM control_exceptions")).rows.length, 0);
  } finally {
    await database.close();
  }
});

test("Control history is append-only and lineage cannot cross a workspace", async () => {
  const database = await databaseForPhaseFour();
  try {
    await seed(database);
    const bankJob = await source(database, "fil_history_g", "bank_transactions");
    await runControl(database, bankJob,
      "date,reference,counterparty,amount,currency\n2026-03-01,REF-1,Acme,10.00,GBP\n");
    const ledgerJob = await source(database, "fil_history_h", "general_ledger");
    await runControl(database, ledgerJob,
      "date,reference,counterparty,amount,currency\n2026-03-01,REF1,Acme,10.00,GBP\n");
    const proposal = (await database.query<{ id: string }>(
      "SELECT id FROM match_proposals LIMIT 1")).rows[0]!;
    await database.query(`INSERT INTO match_decisions
      (id, organisation_id, workspace_id, proposal_id, actor_user_id,
       decision, rationale, proposal_version)
      VALUES ('mdec_history', 'org_control', 'wsp_control', $1, 'usr_control',
       'accepted', 'Verified source rows', 2)`, [proposal.id]);
    await assert.rejects(database.query(
      "UPDATE match_decisions SET rationale = 'altered' WHERE id = 'mdec_history'"),
    );
    const evidence = (await database.query<{ id: string }>(
      "SELECT id FROM evidence_items WHERE evidence_type = 'control_transaction' LIMIT 1"
    )).rows[0]!;
    await database.query(`INSERT INTO workspaces
      (id, organisation_id, client_name, client_reference, reporting_period_end,
       retention_policy_code, status, created_by, owner_user_id)
      VALUES ('wsp_other', 'org_control', 'Other Client', 'C-2', '2026-03-31',
        'pilot_90_days', 'active', 'usr_control', 'usr_control')`);
    await assert.rejects(database.query(`INSERT INTO control_transactions
      (id, organisation_id, workspace_id, source_file_id, evidence_item_id,
       source_row, side, transaction_date, reference, amount_minor, currency)
      VALUES ('ctx_cross', 'org_control', 'wsp_other', 'fil_history_g', $1,
       9, 'bank', '2026-03-01', 'REF1', 1000, 'GBP')`, [evidence.id]));
    const bank = (await database.query<{ id: string; source_file_id: string;
      evidence_item_id: string }>(
      "SELECT id, source_file_id, evidence_item_id FROM control_transactions WHERE side = 'bank' LIMIT 1"
    )).rows[0]!;
    await database.query(`INSERT INTO control_exceptions
      (id, organisation_id, workspace_id, exception_key, exception_type,
       severity, reason, source_file_id, evidence_item_id, transaction_id)
      VALUES ('exc_history', 'org_control', 'wsp_control', 'history', 'unmatched',
       'medium', 'Synthetic history check', $1, $2, $3)`, [bank.source_file_id,
      bank.evidence_item_id, bank.id]);
    await database.query(`INSERT INTO exception_events
      (id, organisation_id, workspace_id, exception_id, actor_user_id,
       action, comment)
      VALUES ('eev_history', 'org_control', 'wsp_control', 'exc_history',
       'usr_control', 'comment', 'Verified')`);
    await assert.rejects(database.query(
      "DELETE FROM exception_events WHERE id = 'eev_history'"));
    await database.query(`INSERT INTO control_exports
      (id, organisation_id, workspace_id, version, checksum_sha256,
       csv_body, created_by)
      VALUES ('cexp_history', 'org_control', 'wsp_control', 1, $1,
       'synthetic', 'usr_control')`, ["a".repeat(64)]);
    await assert.rejects(database.query(
      "UPDATE control_exports SET csv_body = 'altered' WHERE id = 'cexp_history'"));
  } finally {
    await database.close();
  }
});

import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { SafeDomainError } from "../../contracts/src/errors";
import {
  CONTROL_RULE_VERSION,
  duplicateRows,
  normalizeReference,
  parseSupplierCsv,
  parseTransactionCsv,
  proposeMatches,
  type MatchableTransaction,
  type ParsedSupplier,
} from "./rules";

type JobSource = {
  id: string;
  status: string;
  version: number;
  attempts: number;
  max_attempts: number;
  source_file_id: string;
  storage_key: string;
  file_extension: string;
  evidence_type: string;
  source_status: string;
  malware_status: string;
};

export async function processControlJob(
  client: PoolClient,
  input: {
    organisationId: string;
    workspaceId: string;
    jobId: string;
    actorUserId: string;
    correlationId: string;
    readSource: (storageKey: string) => Promise<Uint8Array>;
  },
) {
  const { organisationId, workspaceId, jobId, actorUserId, correlationId } = input;
  const jobResult = await client.query<JobSource>(
    `SELECT pj.id, pj.status, pj.version, pj.attempts, pj.max_attempts,
            pj.source_file_id,
            sf.storage_key, sf.file_extension, sf.evidence_type,
            sf.status AS source_status, sf.malware_status
       FROM processing_jobs pj
       JOIN source_files sf ON sf.id = pj.source_file_id
      WHERE pj.organisation_id = $1 AND pj.workspace_id = $2 AND pj.id = $3
      FOR UPDATE OF pj, sf`,
    [organisationId, workspaceId, jobId],
  );
  const job = jobResult.rows[0];
  if (!job) return null;
  if (job.status === "completed") {
    return { status: "completed", imported: 0, proposals: 0, exceptions: 0, replay: true };
  }
  if (!["waiting", "needs_input", "warning", "failed"].includes(job.status)) {
    throw new SafeDomainError(409, "JOB_NOT_READY", "The job is not ready for processing",
      "Refresh its status before trying again");
  }
  if (job.attempts >= job.max_attempts) {
    throw new SafeDomainError(409, "RETRY_LIMIT_REACHED",
      "The processing retry limit was reached",
      "Register a corrected source file");
  }
  if (!["queued", "needs_input", "warning"].includes(job.source_status) ||
      job.malware_status !== "clear") {
    throw new SafeDomainError(409, "SOURCE_NOT_READY", "The source file did not pass intake",
      "Register a corrected source file");
  }
  if (job.file_extension !== "csv" || ![
    "bank_transactions", "general_ledger", "supplier_master",
  ].includes(job.evidence_type)) {
    return markNeedsInput(client, input, "CONTROL_FORMAT_UNSUPPORTED",
      "Control processing currently supports approved bank, ledger and supplier CSV layouts");
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(
      await input.readSource(job.storage_key),
    );
  } catch {
    return markNeedsInput(client, input, "SOURCE_UNAVAILABLE",
      "The private source could not be read; ask the workspace lead to check storage");
  }
  let transactions: ReturnType<typeof parseTransactionCsv> = [];
  let suppliers: ParsedSupplier[] = [];
  try {
    if (job.evidence_type === "supplier_master") {
      suppliers = parseSupplierCsv(text, process.env.FIO_SUPPLIER_FINGERPRINT_KEY ?? "");
    } else {
      transactions = parseTransactionCsv(text,
        job.evidence_type === "bank_transactions" ? "bank" : "ledger");
    }
  } catch (error) {
    if (error instanceof SafeDomainError) {
      return markNeedsInput(client, input, error.code, error.message);
    }
    throw error;
  }

  await client.query(
    `UPDATE processing_jobs
        SET status = 'validating', stage = 'validated_csv', progress_percent = 30,
            attempts = attempts + 1, version = version + 1, updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3`,
    [organisationId, workspaceId, jobId],
  );
  await client.query(
    `UPDATE processing_jobs SET status = 'processing', stage = 'control_rules',
            progress_percent = 60, version = version + 1, updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3`,
    [organisationId, workspaceId, jobId],
  );
  await client.query(
    `UPDATE source_files SET status = 'completed', updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3`,
    [organisationId, workspaceId, job.source_file_id],
  );

  let exceptionCount = 0;
  for (const row of transactions) {
    const evidenceId = `evi_${randomUUID().replaceAll("-", "")}`;
    const transactionId = `ctx_${randomUUID().replaceAll("-", "")}`;
    await client.query(
      `INSERT INTO evidence_items
        (id, organisation_id, workspace_id, source_file_id, evidence_type,
         label, original_value, normalised_value, currency, source_location,
         extraction_method, method_version, confidence)
       VALUES ($1, $2, $3, $4, 'control_transaction', $5, $6, $7, $8,
         $9::jsonb, 'deterministic', $10, 1)`,
      [evidenceId, organisationId, workspaceId, job.source_file_id,
        `${row.side === "bank" ? "Bank" : "Ledger"} transaction ${row.reference}`,
        String(row.amountMinor / 100), String(row.amountMinor / 100), row.currency,
        JSON.stringify({ row: row.row, section: row.reference }), CONTROL_RULE_VERSION],
    );
    await client.query(
      `INSERT INTO control_transactions
        (id, organisation_id, workspace_id, source_file_id, evidence_item_id,
         source_row, side, transaction_date, reference, counterparty,
         amount_minor, currency)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10, $11, $12)`,
      [transactionId, organisationId, workspaceId, job.source_file_id,
        evidenceId, row.row, row.side, row.date, row.reference,
        row.counterparty, row.amountMinor, row.currency],
    );
  }

  for (const row of suppliers) {
    const previous = await client.query<{ account_fingerprint: string }>(
      `SELECT account_fingerprint FROM supplier_snapshots
        WHERE organisation_id = $1 AND workspace_id = $2 AND supplier_key = $3
        ORDER BY effective_date DESC, created_at DESC LIMIT 1`,
      [organisationId, workspaceId, row.supplierKey],
    );
    const snapshotId = `sup_${randomUUID().replaceAll("-", "")}`;
    const evidenceId = `evi_${randomUUID().replaceAll("-", "")}`;
    await client.query(
      `INSERT INTO evidence_items
        (id, organisation_id, workspace_id, source_file_id, evidence_type,
         label, original_value, normalised_value, source_location,
         extraction_method, method_version, confidence)
       VALUES ($1, $2, $3, $4, 'supplier_account', $5, $6, $6,
         $7::jsonb, 'deterministic', $8, 1)`,
      [evidenceId, organisationId, workspaceId, job.source_file_id,
        `Supplier ${row.supplierKey} account`, `Account ending ${row.accountLastFour}`,
        JSON.stringify({ row: row.row, section: row.supplierKey }), CONTROL_RULE_VERSION],
    );
    await client.query(
      `INSERT INTO supplier_snapshots
        (id, organisation_id, workspace_id, source_file_id, source_row,
         supplier_key, account_fingerprint, account_last_four, effective_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date)`,
      [snapshotId, organisationId, workspaceId, job.source_file_id,
        row.row, row.supplierKey, row.accountFingerprint,
        row.accountLastFour, row.effectiveDate],
    );
    if (previous.rows[0] && previous.rows[0].account_fingerprint !== row.accountFingerprint) {
      await createException(client, {
        organisationId, workspaceId, key: `supplier:${snapshotId}`,
        type: "supplier_change", severity: "high", sourceFileId: job.source_file_id,
        evidenceItemId: evidenceId, supplierSnapshotId: snapshotId,
        reason: `Supplier ${row.supplierKey} payment details changed; independently verify before release`,
      });
      exceptionCount++;
    }
  }

  let proposedCount = 0;
  if (transactions.length > 0) {
    const all = await client.query<{
      id: string; evidence_item_id: string; source_file_id: string;
      source_row: number; side: "bank" | "ledger"; transaction_date: string;
      reference: string; counterparty: string; amount_minor: string; currency: string;
    }>(
      `SELECT id, evidence_item_id, source_file_id, source_row, side,
              transaction_date::text, reference, counterparty, amount_minor, currency
         FROM control_transactions
        WHERE organisation_id = $1 AND workspace_id = $2
        ORDER BY transaction_date, id`,
      [organisationId, workspaceId],
    );
    const allRows: MatchableTransaction[] = all.rows.map((row) => ({
      id: row.id, evidenceItemId: row.evidence_item_id, sourceFileId: row.source_file_id,
      row: row.source_row, side: row.side, date: row.transaction_date,
      reference: row.reference, normalizedReference: normalizeReference(row.reference),
      counterparty: row.counterparty, amountMinor: Number(row.amount_minor),
      currency: row.currency,
    }));
    const existing = await client.query<{ bank_transaction_id: string; ledger_transaction_id: string }>(
      `SELECT bank_transaction_id, ledger_transaction_id FROM match_proposals
        WHERE organisation_id = $1 AND workspace_id = $2`,
      [organisationId, workspaceId],
    );
    const usedBanks = new Set(existing.rows.map((row) => row.bank_transaction_id));
    const usedLedgers = new Set(existing.rows.map((row) => row.ledger_transaction_id));
    const bankRows = allRows.filter((row) => row.side === "bank");
    const ledgerRows = allRows.filter((row) => row.side === "ledger");
    const matches = proposeMatches(bankRows, ledgerRows, usedBanks, usedLedgers);
    for (const match of matches) {
      await client.query(
        `INSERT INTO match_proposals
          (id, organisation_id, workspace_id, bank_transaction_id,
           ledger_transaction_id, method, score, rule_version, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [`mat_${randomUUID().replaceAll("-", "")}`, organisationId, workspaceId,
          match.bankId, match.ledgerId, match.method,
          Math.round(match.score), CONTROL_RULE_VERSION, match.reason],
      );
      usedBanks.add(match.bankId);
      usedLedgers.add(match.ledgerId);
      proposedCount++;
    }
    for (const pair of duplicateRows(allRows)) {
      if (pair.row.sourceFileId !== job.source_file_id) continue;
      await createException(client, {
        organisationId, workspaceId, key: `duplicate:${pair.row.id}`,
        type: "duplicate", severity: "high", sourceFileId: pair.row.sourceFileId,
        evidenceItemId: pair.row.evidenceItemId, transactionId: pair.row.id,
        reason: `Possible duplicate of transaction ${pair.first.id}; compare both cited source rows`,
      });
      exceptionCount++;
    }
    if (bankRows.length > 0 && ledgerRows.length > 0) {
      const duplicateIds = new Set(duplicateRows(allRows).map((pair) => pair.row.id));
      for (const row of allRows) {
        if (duplicateIds.has(row.id) ||
          (row.side === "bank" ? usedBanks : usedLedgers).has(row.id)) continue;
        const key = `unmatched:${row.id}`;
        const created = await createException(client, {
          organisationId, workspaceId, key, type: "unmatched", severity: "medium",
          sourceFileId: row.sourceFileId, evidenceItemId: row.evidenceItemId,
          transactionId: row.id,
          reason: `No unique ${row.side === "bank" ? "ledger" : "bank"} counterpart meets the approved rule`,
        });
        if (created) exceptionCount++;
      }
      for (const match of matches) {
        for (const id of [match.bankId, match.ledgerId]) {
          const resolved = await client.query<{ id: string }>(
            `UPDATE control_exceptions
                SET status = 'resolved', resolution_decision = 'matched_later',
                    resolution_rationale = 'A unique deterministic proposal was created',
                    resolved_by = $4, resolved_at = now(), version = version + 1,
                    updated_at = now()
              WHERE organisation_id = $1 AND workspace_id = $2
                AND exception_key = $3 AND status = 'open'
              RETURNING id`,
            [organisationId, workspaceId, `unmatched:${id}`, actorUserId],
          );
          if (resolved.rows[0]) {
            await client.query(
              `INSERT INTO exception_events
                (id, organisation_id, workspace_id, exception_id,
                 actor_user_id, action, comment, safe_metadata)
               VALUES ($1, $2, $3, $4, $5, 'resolved', $6, $7::jsonb)`,
              [`eev_${randomUUID().replaceAll("-", "")}`, organisationId,
                workspaceId, resolved.rows[0].id, actorUserId,
                "A unique deterministic proposal was created",
                JSON.stringify({ decision: "matched_later", rule_version: CONTROL_RULE_VERSION })],
            );
          }
        }
      }
    }
  }

  await client.query(
    `INSERT INTO control_runs
      (id, organisation_id, workspace_id, processing_job_id, rule_version,
       imported_count, proposed_count, exception_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [`crun_${randomUUID().replaceAll("-", "")}`, organisationId, workspaceId,
      jobId, CONTROL_RULE_VERSION, transactions.length + suppliers.length,
      proposedCount, exceptionCount],
  );
  await client.query(
    `UPDATE processing_jobs SET status = 'completed', stage = 'control_complete',
            progress_percent = 100, safe_error_code = NULL, recovery_action = NULL,
            completed_at = now(), version = version + 1, updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3`,
    [organisationId, workspaceId, jobId],
  );
  await audit(client, organisationId, workspaceId, actorUserId,
    "control.imported", "processing_job", jobId, correlationId,
    { imported_count: transactions.length + suppliers.length,
      proposed_count: proposedCount, exception_count: exceptionCount,
      rule_version: CONTROL_RULE_VERSION });
  return { status: "completed", imported: transactions.length + suppliers.length,
    proposals: proposedCount, exceptions: exceptionCount, replay: false };
}

async function markNeedsInput(
  client: PoolClient,
  input: { organisationId: string; workspaceId: string; jobId: string;
    actorUserId: string; correlationId: string },
  code: string,
  message: string,
) {
  await client.query(
    `UPDATE processing_jobs
        SET status = 'needs_input', stage = 'mapping',
            safe_error_code = $4, recovery_action = $5,
            attempts = attempts + 1, version = version + 1, updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3`,
    [input.organisationId, input.workspaceId, input.jobId, code, message],
  );
  await client.query(
    `UPDATE source_files SET status = 'needs_input', updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2
        AND id = (SELECT source_file_id FROM processing_jobs WHERE id = $3)`,
    [input.organisationId, input.workspaceId, input.jobId],
  );
  await audit(client, input.organisationId, input.workspaceId, input.actorUserId,
    "control.needs_input", "processing_job", input.jobId,
    input.correlationId, { safe_error_code: code });
  return { status: "needs_input", imported: 0, proposals: 0,
    exceptions: 0, replay: false, safeErrorCode: code, recoveryAction: message };
}

async function createException(client: PoolClient, input: {
  organisationId: string; workspaceId: string; key: string;
  type: "duplicate" | "unmatched" | "supplier_change";
  severity: "medium" | "high"; sourceFileId: string;
  evidenceItemId?: string; transactionId?: string;
  supplierSnapshotId?: string; reason: string;
}) {
  const result = await client.query(
    `INSERT INTO control_exceptions
      (id, organisation_id, workspace_id, exception_key, exception_type,
       severity, reason, source_file_id, evidence_item_id, transaction_id,
       supplier_snapshot_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (organisation_id, workspace_id, exception_key) DO NOTHING
     RETURNING id`,
    [`exc_${randomUUID().replaceAll("-", "")}`, input.organisationId,
      input.workspaceId, input.key, input.type, input.severity, input.reason,
      input.sourceFileId, input.evidenceItemId ?? null,
      input.transactionId ?? null, input.supplierSnapshotId ?? null],
  );
  return result.rowCount === 1;
}

export async function audit(client: PoolClient, organisationId: string,
  workspaceId: string, actorUserId: string, action: string,
  subjectType: string, subjectId: string, correlationId: string,
  safeMetadata: Record<string, unknown> = {}) {
  await client.query(
    `INSERT INTO audit_events
      (id, organisation_id, workspace_id, actor_user_id, action,
       subject_type, subject_id, correlation_id, safe_metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [`aud_${randomUUID()}`, organisationId, workspaceId, actorUserId,
      action, subjectType, subjectId, correlationId,
      JSON.stringify(safeMetadata)],
  );
}

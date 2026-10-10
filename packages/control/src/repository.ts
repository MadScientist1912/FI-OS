import type { PoolClient } from "pg";
import type { ControlSummary } from "../../contracts/src/control";

export async function controlSummary(client: PoolClient,
  organisationId: string, workspaceId: string): Promise<ControlSummary> {
  const [transactions, proposals, exceptions, jobs, exports] = await Promise.all([
    client.query<{
      id: string; source_file_id: string; evidence_item_id: string;
      side: "bank" | "ledger"; source_row: number;
      date: string; reference: string; counterparty: string;
      amount_minor: string; currency: string;
    }>(
      `SELECT id, source_file_id, evidence_item_id, side, source_row,
              transaction_date::text AS date, reference, counterparty,
              amount_minor, currency
         FROM control_transactions
        WHERE organisation_id = $1 AND workspace_id = $2
        ORDER BY transaction_date DESC, id DESC LIMIT 500`,
      [organisationId, workspaceId]),
    client.query<{
      id: string; bank_transaction_id: string; ledger_transaction_id: string;
      bank_reference: string; ledger_reference: string;
      method: "exact" | "tolerance"; score: number; rule_version: string;
      reason: string; status: "proposed" | "accepted" | "rejected"; version: number;
    }>(
      `SELECT mp.id, mp.bank_transaction_id, mp.ledger_transaction_id,
              bank.reference AS bank_reference, ledger.reference AS ledger_reference,
              mp.method, mp.score, mp.rule_version, mp.reason, mp.status, mp.version
         FROM match_proposals mp
         JOIN control_transactions bank ON bank.id = mp.bank_transaction_id
         JOIN control_transactions ledger ON ledger.id = mp.ledger_transaction_id
        WHERE mp.organisation_id = $1 AND mp.workspace_id = $2
        ORDER BY mp.created_at DESC, mp.id DESC LIMIT 500`,
      [organisationId, workspaceId]),
    client.query<{
      id: string; exception_type: ControlSummary["exceptions"][number]["type"];
      severity: ControlSummary["exceptions"][number]["severity"];
      status: ControlSummary["exceptions"][number]["status"];
      reason: string; source_file_id: string; evidence_item_id: string | null;
      owner_user_id: string | null; owner_name: string | null;
      due_date: string | null; resolution_decision: string | null; version: number;
      case_handoff_id: string | null;
    }>(
      `SELECT ce.id, ce.exception_type, ce.severity, ce.status, ce.reason,
              ce.source_file_id, ce.evidence_item_id, ce.owner_user_id,
              owner.display_name AS owner_name, ce.due_date::text,
              ce.resolution_decision, ce.version, ch.id AS case_handoff_id
         FROM control_exceptions ce LEFT JOIN users owner ON owner.id = ce.owner_user_id
         LEFT JOIN control_case_handoffs ch ON ch.exception_id = ce.id
        WHERE ce.organisation_id = $1 AND ce.workspace_id = $2
        ORDER BY CASE WHEN ce.status IN ('open','in_review') THEN 0 ELSE 1 END,
                 CASE ce.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                 ce.created_at DESC LIMIT 500`,
      [organisationId, workspaceId]),
    client.query<{
      id: string; file_name: string; evidence_type: string;
      status: string; stage: string; safe_error_code: string | null;
      recovery_action: string | null;
    }>(
      `SELECT pj.id, sf.file_name, sf.evidence_type, pj.status, pj.stage,
              pj.safe_error_code, pj.recovery_action
         FROM processing_jobs pj JOIN source_files sf ON sf.id = pj.source_file_id
        WHERE pj.organisation_id = $1 AND pj.workspace_id = $2
          AND sf.evidence_type IN ('bank_transactions','general_ledger','supplier_master')
        ORDER BY pj.created_at DESC LIMIT 100`,
      [organisationId, workspaceId]),
    client.query<{ id: string; version: number; checksum_sha256: string }>(
      `SELECT id, version, checksum_sha256 FROM control_exports
        WHERE organisation_id = $1 AND workspace_id = $2
        ORDER BY version DESC LIMIT 1`,
      [organisationId, workspaceId]),
  ]);
  return {
    transactions: transactions.rows.map((row) => ({
      id: row.id, sourceFileId: row.source_file_id,
      evidenceItemId: row.evidence_item_id, side: row.side,
      sourceRow: row.source_row, date: row.date, reference: row.reference,
      counterparty: row.counterparty, amountMinor: Number(row.amount_minor),
      currency: row.currency,
    })),
    proposals: proposals.rows.map((row) => ({
      id: row.id, bankTransactionId: row.bank_transaction_id,
      ledgerTransactionId: row.ledger_transaction_id,
      bankReference: row.bank_reference, ledgerReference: row.ledger_reference,
      method: row.method, score: row.score, ruleVersion: row.rule_version,
      reason: row.reason, status: row.status, version: row.version,
    })),
    exceptions: exceptions.rows.map((row) => ({
      id: row.id, type: row.exception_type, severity: row.severity,
      status: row.status, reason: row.reason, sourceFileId: row.source_file_id,
      evidenceItemId: row.evidence_item_id, ownerUserId: row.owner_user_id,
      ownerName: row.owner_name, dueDate: row.due_date,
      resolutionDecision: row.resolution_decision, version: row.version,
      caseHandoffId: row.case_handoff_id,
    })),
    jobs: jobs.rows.map((row) => ({
      id: row.id, fileName: row.file_name, evidenceType: row.evidence_type,
      status: row.status, stage: row.stage, safeErrorCode: row.safe_error_code,
      recoveryAction: row.recovery_action,
    })),
    latestExport: exports.rows[0] ? {
      id: exports.rows[0].id, version: exports.rows[0].version,
      checksumSha256: exports.rows[0].checksum_sha256,
    } : null,
  };
}

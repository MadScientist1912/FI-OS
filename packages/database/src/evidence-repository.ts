import type { PoolClient } from "pg";
import { SafeDomainError } from "../../contracts/src/errors";
import type {
  AuditEventSummary,
  EvidenceDecision,
  EvidenceReviewStatus,
  ExtractionMethod,
  SourceLocation,
} from "../../contracts/src/evidence";

export type EvidenceItemRow = {
  id: string;
  organisation_id: string;
  workspace_id: string;
  source_file_id: string;
  source_file_name: string;
  evidence_type: string;
  label: string;
  original_value: string;
  normalised_value: string | null;
  currency: string | null;
  source_location: SourceLocation;
  extraction_method: ExtractionMethod;
  method_version: string;
  confidence: string | number | null;
  review_status: EvidenceReviewStatus;
  reviewer_correction: string | null;
  reviewer_rationale: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  version: number;
  created_at: string;
};

export type EvidenceReviewRow = {
  id: string;
  evidence_item_id: string;
  actor_name: string;
  previous_status: EvidenceReviewStatus;
  decision: EvidenceDecision;
  previous_normalised_value: string | null;
  resulting_normalised_value: string | null;
  correction: string | null;
  rationale: string;
  evidence_version: number;
  occurred_at: string;
};

const evidenceSelect = `
  SELECT ei.*, sf.file_name AS source_file_name
    FROM evidence_items ei
    JOIN source_files sf
      ON sf.organisation_id = ei.organisation_id
     AND sf.workspace_id = ei.workspace_id
     AND sf.id = ei.source_file_id`;

export async function createEvidenceItem(
  client: PoolClient,
  input: {
    id: string;
    organisationId: string;
    workspaceId: string;
    sourceFileId: string;
    evidenceType: string;
    label: string;
    originalValue: string;
    normalisedValue?: string | null;
    currency?: string | null;
    sourceLocation: SourceLocation;
    extractionMethod: ExtractionMethod;
    methodVersion: string;
    confidence?: number | null;
  },
) {
  const result = await client.query<EvidenceItemRow>(
    `INSERT INTO evidence_items
      (id, organisation_id, workspace_id, source_file_id, evidence_type,
       label, original_value, normalised_value, currency, source_location,
       extraction_method, method_version, confidence)
     SELECT $1, sf.organisation_id, sf.workspace_id, sf.id, $5, $6, $7, $8,
            $9, $10::jsonb, $11, $12, $13
       FROM source_files sf
      WHERE sf.organisation_id = $2 AND sf.workspace_id = $3 AND sf.id = $4
        AND sf.status = 'completed'
     RETURNING *,
       (SELECT file_name FROM source_files WHERE id = $4) AS source_file_name`,
    [
      input.id,
      input.organisationId,
      input.workspaceId,
      input.sourceFileId,
      input.evidenceType,
      input.label,
      input.originalValue,
      input.normalisedValue ?? null,
      input.currency ?? null,
      JSON.stringify(input.sourceLocation),
      input.extractionMethod,
      input.methodVersion,
      input.confidence ?? null,
    ],
  );
  if (!result.rows[0]) {
    throw new SafeDomainError(
      409,
      "EVIDENCE_SOURCE_NOT_READY",
      "Evidence can only be registered from a completed source file",
      "Complete the controlled processing job before registering evidence",
    );
  }
  return result.rows[0];
}

export async function listEvidenceItems(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
) {
  const result = await client.query<EvidenceItemRow>(
    `${evidenceSelect}
      WHERE ei.organisation_id = $1 AND ei.workspace_id = $2
      ORDER BY
        CASE WHEN ei.review_status = 'unreviewed' THEN 0 ELSE 1 END,
        ei.created_at DESC, ei.id DESC`,
    [organisationId, workspaceId],
  );
  return result.rows;
}

export async function findEvidenceItem(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
  evidenceItemId: string,
  forUpdate = false,
) {
  const result = await client.query<EvidenceItemRow>(
    `${evidenceSelect}
      WHERE ei.organisation_id = $1 AND ei.workspace_id = $2 AND ei.id = $3
      ${forUpdate ? "FOR UPDATE OF ei" : ""}`,
    [organisationId, workspaceId, evidenceItemId],
  );
  return result.rows[0] ?? null;
}

export async function listEvidenceReviews(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
  evidenceItemId: string,
) {
  const result = await client.query<EvidenceReviewRow>(
    `SELECT er.*, u.display_name AS actor_name
       FROM evidence_reviews er
       JOIN users u ON u.id = er.actor_user_id
      WHERE er.organisation_id = $1 AND er.workspace_id = $2
        AND er.evidence_item_id = $3
      ORDER BY er.occurred_at DESC, er.id DESC`,
    [organisationId, workspaceId, evidenceItemId],
  );
  return result.rows;
}

export async function recordEvidenceReview(
  client: PoolClient,
  input: {
    reviewId: string;
    organisationId: string;
    workspaceId: string;
    evidenceItemId: string;
    actorUserId: string;
    decision: EvidenceDecision;
    correctedValue?: string | null;
    rationale: string;
    expectedVersion: number;
  },
) {
  const current = await findEvidenceItem(
    client,
    input.organisationId,
    input.workspaceId,
    input.evidenceItemId,
    true,
  );
  if (!current) return null;
  if (current.version !== input.expectedVersion) {
    throw new SafeDomainError(
      409,
      "EVIDENCE_VERSION_CONFLICT",
      "The evidence item changed before this review was applied",
      "Refresh the evidence item and review the latest version",
    );
  }
  if (input.decision === "corrected" && !input.correctedValue?.trim()) {
    throw new SafeDomainError(
      400,
      "CORRECTION_REQUIRED",
      "A corrected evidence value is required",
      "Enter the reviewed value and try again",
    );
  }

  const resultingValue =
    input.decision === "corrected"
      ? input.correctedValue!.trim()
      : current.normalised_value;
  const nextVersion = current.version + 1;
  await client.query(
    `INSERT INTO evidence_reviews
      (id, organisation_id, workspace_id, evidence_item_id, actor_user_id,
       previous_status, decision, previous_normalised_value,
       resulting_normalised_value, correction, rationale, evidence_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      input.reviewId,
      input.organisationId,
      input.workspaceId,
      input.evidenceItemId,
      input.actorUserId,
      current.review_status,
      input.decision,
      current.normalised_value,
      resultingValue,
      input.decision === "corrected" ? input.correctedValue!.trim() : null,
      input.rationale.trim(),
      nextVersion,
    ],
  );
  const updated = await client.query<EvidenceItemRow>(
    `UPDATE evidence_items
        SET review_status = $4,
            normalised_value = $5,
            reviewer_correction = CASE
              WHEN $4 = 'corrected' THEN $5
              ELSE reviewer_correction
            END,
            reviewer_rationale = $6,
            reviewed_by = $7,
            reviewed_at = now(),
            version = version + 1,
            updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3
        AND version = $8
      RETURNING *,
        (SELECT file_name FROM source_files WHERE id = source_file_id)
          AS source_file_name`,
    [
      input.organisationId,
      input.workspaceId,
      input.evidenceItemId,
      input.decision,
      resultingValue,
      input.rationale.trim(),
      input.actorUserId,
      input.expectedVersion,
    ],
  );
  return updated.rows[0] ?? null;
}

export async function listWorkspaceAuditEvents(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
) {
  const result = await client.query<{
    id: string;
    action: string;
    actor_name: string;
    subject_type: string;
    subject_id: string;
    safe_metadata: Record<string, unknown>;
    occurred_at: string;
  }>(
    `SELECT ae.id, ae.action, actor.display_name AS actor_name,
            ae.subject_type, ae.subject_id, ae.safe_metadata, ae.occurred_at
       FROM audit_events ae
       JOIN users actor ON actor.id = ae.actor_user_id
      WHERE ae.organisation_id = $1 AND ae.workspace_id = $2
      ORDER BY ae.occurred_at DESC, ae.id DESC
      LIMIT 100`,
    [organisationId, workspaceId],
  );
  return result.rows.map<AuditEventSummary>((row) => ({
    id: row.id,
    action: row.action,
    actorName: row.actor_name,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    safeMetadata: row.safe_metadata,
    occurredAt: row.occurred_at,
  }));
}

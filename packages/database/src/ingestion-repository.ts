import type { PoolClient } from "pg";
import { SafeDomainError } from "../../contracts/src/errors";
import type {
  EvidenceType,
  ProcessingJobStatus,
  SourceFileStatus,
} from "../../contracts/src/ingestion";
import { requireProcessingTransition } from "../../ingestion/src/policy";

export type SourceFileRow = {
  id: string;
  organisation_id: string;
  workspace_id: string;
  evidence_type: EvidenceType;
  file_name: string;
  file_extension: "csv" | "xlsx" | "pdf";
  mime_type: string;
  size_bytes: string;
  checksum_sha256: string;
  storage_key: string;
  status: SourceFileStatus;
  malware_status: "pending" | "clear" | "rejected" | "error";
  scanner_version: string | null;
  upload_token_hash: string;
  upload_expires_at: string;
  uploaded_at: string | null;
  created_by: string;
  created_at: string;
};

export type ProcessingJobRow = {
  id: string;
  organisation_id: string;
  workspace_id: string;
  source_file_id: string;
  file_name: string;
  status: ProcessingJobStatus;
  stage: string;
  attempts: number;
  max_attempts: number;
  progress_percent: number;
  safe_error_code: string | null;
  recovery_action: string | null;
  version: number;
  created_at: string;
  updated_at: string;
};

export async function createUploadReservation(
  client: PoolClient,
  input: Omit<
    SourceFileRow,
    | "status"
    | "malware_status"
    | "scanner_version"
    | "uploaded_at"
    | "created_at"
  >,
) {
  try {
    const result = await client.query<SourceFileRow>(
      `INSERT INTO source_files
        (id, organisation_id, workspace_id, evidence_type, file_name,
         file_extension, mime_type, size_bytes, checksum_sha256, storage_key,
         upload_token_hash, upload_expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        input.id,
        input.organisation_id,
        input.workspace_id,
        input.evidence_type,
        input.file_name,
        input.file_extension,
        input.mime_type,
        input.size_bytes,
        input.checksum_sha256,
        input.storage_key,
        input.upload_token_hash,
        input.upload_expires_at,
        input.created_by,
      ],
    );
    return result.rows[0]!;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      throw new SafeDomainError(
        409,
        "DUPLICATE_FILE",
        "This file has already been registered in the workspace",
        "Open the existing file or choose a different source",
      );
    }
    throw error;
  }
}

export async function findUploadReservation(
  client: PoolClient,
  organisationId: string,
  fileId: string,
  tokenHash: string,
) {
  const result = await client.query<SourceFileRow>(
    `SELECT * FROM source_files
      WHERE organisation_id = $1 AND id = $2 AND upload_token_hash = $3`,
    [organisationId, fileId, tokenHash],
  );
  return result.rows[0] ?? null;
}

export async function markUploadStored(
  client: PoolClient,
  organisationId: string,
  fileId: string,
  scannerVersion: string,
) {
  const result = await client.query<SourceFileRow>(
    `UPDATE source_files
        SET status = 'uploaded', malware_status = 'clear', scanner_version = $3,
            uploaded_at = now(), updated_at = now()
      WHERE organisation_id = $1 AND id = $2 AND status = 'awaiting_upload'
      RETURNING *`,
    [organisationId, fileId, scannerVersion],
  );
  return result.rows[0] ?? null;
}

export async function markUploadRejected(
  client: PoolClient,
  organisationId: string,
  fileId: string,
  safeErrorCode: string,
) {
  await client.query(
    `UPDATE source_files
        SET status = 'failed', malware_status = $3, updated_at = now()
      WHERE organisation_id = $1 AND id = $2 AND status = 'awaiting_upload'`,
    [
      organisationId,
      fileId,
      safeErrorCode === "THREAT_DETECTED" ? "rejected" : "error",
    ],
  );
}

export async function listWorkspaceFiles(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
) {
  const result = await client.query<SourceFileRow>(
    `SELECT * FROM source_files
      WHERE organisation_id = $1 AND workspace_id = $2 AND status <> 'deleted'
      ORDER BY created_at DESC, id DESC`,
    [organisationId, workspaceId],
  );
  return result.rows;
}

export async function queueUploadedFile(
  client: PoolClient,
  input: {
    id: string;
    organisationId: string;
    workspaceId: string;
    sourceFileId: string;
  },
) {
  const source = await client.query<Pick<SourceFileRow, "status" | "malware_status">>(
    `SELECT status, malware_status FROM source_files
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3`,
    [input.organisationId, input.workspaceId, input.sourceFileId],
  );
  if (
    source.rows[0]?.status !== "uploaded" ||
    source.rows[0].malware_status !== "clear"
  ) {
    throw new SafeDomainError(
      409,
      "UPLOAD_NOT_READY",
      "The file is not ready to enter processing",
      "Complete the secure upload before creating a processing job",
    );
  }
  const result = await client.query<ProcessingJobRow>(
    `INSERT INTO processing_jobs
      (id, organisation_id, workspace_id, source_file_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (organisation_id, source_file_id)
       DO UPDATE SET updated_at = processing_jobs.updated_at
     RETURNING processing_jobs.*,
       (SELECT file_name FROM source_files WHERE id = $4) AS file_name`,
    [input.id, input.organisationId, input.workspaceId, input.sourceFileId],
  );
  await client.query(
    `UPDATE source_files SET status = 'queued', updated_at = now()
      WHERE organisation_id = $1 AND id = $2`,
    [input.organisationId, input.sourceFileId],
  );
  return result.rows[0]!;
}

export async function findProcessingJob(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
  jobId: string,
) {
  const result = await client.query<ProcessingJobRow>(
    `SELECT pj.*, sf.file_name
       FROM processing_jobs pj
       JOIN source_files sf ON sf.id = pj.source_file_id
      WHERE pj.organisation_id = $1 AND pj.workspace_id = $2 AND pj.id = $3`,
    [organisationId, workspaceId, jobId],
  );
  return result.rows[0] ?? null;
}

export async function listWorkspaceJobs(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
) {
  const result = await client.query<ProcessingJobRow>(
    `SELECT pj.*, sf.file_name
       FROM processing_jobs pj
       JOIN source_files sf ON sf.id = pj.source_file_id
      WHERE pj.organisation_id = $1 AND pj.workspace_id = $2
      ORDER BY pj.created_at DESC, pj.id DESC`,
    [organisationId, workspaceId],
  );
  return result.rows;
}

export async function retryProcessingJob(
  client: PoolClient,
  organisationId: string,
  workspaceId: string,
  jobId: string,
) {
  const current = await findProcessingJob(
    client,
    organisationId,
    workspaceId,
    jobId,
  );
  if (!current) return null;
  requireProcessingTransition(current.status, "waiting");
  if (current.attempts >= current.max_attempts) {
    throw new SafeDomainError(
      409,
      "RETRY_LIMIT_REACHED",
      "The processing job has reached its retry limit",
      "Contact support with the job and correlation identifiers",
    );
  }
  const result = await client.query<ProcessingJobRow>(
    `UPDATE processing_jobs
        SET status = 'waiting', stage = 'queued', attempts = attempts + 1,
            progress_percent = 0, safe_error_code = NULL,
            recovery_action = NULL, lease_owner = NULL,
            lease_expires_at = NULL, version = version + 1, updated_at = now()
      WHERE organisation_id = $1 AND workspace_id = $2 AND id = $3
        AND version = $4
      RETURNING *,
        (SELECT file_name FROM source_files WHERE id = source_file_id) AS file_name`,
    [organisationId, workspaceId, jobId, current.version],
  );
  return result.rows[0] ?? null;
}

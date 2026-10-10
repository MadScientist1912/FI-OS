import type {
  ProcessingJobSummary,
  SourceFileSummary,
} from "@fio/contracts/ingestion";
import type {
  CloudProcessingJobRow,
  CloudSourceFileRow,
} from "@fio/cloud/ingestion";

export function presentSourceFile(row: CloudSourceFileRow): SourceFileSummary {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    evidenceType: row.evidence_type,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    checksumSha256: row.checksum_sha256,
    status: row.status,
    malwareStatus: row.malware_status,
    createdAt: row.created_at,
    uploadedAt: row.uploaded_at,
  };
}

export function presentProcessingJob(
  row: CloudProcessingJobRow,
): ProcessingJobSummary & { fileName: string } {
  return {
    id: row.id,
    sourceFileId: row.source_file_id,
    fileName: row.file_name,
    status: row.status,
    stage: row.stage,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    progressPercent: row.progress_percent,
    safeErrorCode: row.safe_error_code,
    recoveryAction: row.recovery_action,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const evidenceTypes = [
  "bank_transactions",
  "general_ledger",
  "supplier_master",
  "financial_statements",
  "supporting_document",
] as const;

export const sourceFileStatuses = [
  "awaiting_upload",
  "uploaded",
  "queued",
  "processing",
  "needs_input",
  "completed",
  "warning",
  "failed",
  "deleted",
] as const;

export const processingJobStatuses = [
  "waiting",
  "validating",
  "processing",
  "needs_input",
  "completed",
  "warning",
  "failed",
  "deleted",
] as const;

export type EvidenceType = (typeof evidenceTypes)[number];
export type SourceFileStatus = (typeof sourceFileStatuses)[number];
export type ProcessingJobStatus = (typeof processingJobStatuses)[number];

export type SourceFileSummary = {
  id: string;
  workspaceId: string;
  evidenceType: EvidenceType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  status: SourceFileStatus;
  malwareStatus: "pending" | "clear" | "rejected" | "error";
  createdAt: string;
  uploadedAt: string | null;
};

export type ProcessingJobSummary = {
  id: string;
  sourceFileId: string;
  status: ProcessingJobStatus;
  stage: string;
  attempts: number;
  maxAttempts: number;
  progressPercent: number;
  safeErrorCode: string | null;
  recoveryAction: string | null;
  createdAt: string;
  updatedAt: string;
};


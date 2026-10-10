import { createHash } from "node:crypto";
import type {
  EvidenceType,
  ProcessingJobStatus,
} from "../../contracts/src/ingestion";
import { SafeDomainError } from "../../contracts/src/errors";

export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const approvedFileTypes = {
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
} as const;

export type ApprovedExtension = keyof typeof approvedFileTypes;

export type UploadMetadata = {
  evidenceType: EvidenceType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
};

export type ValidatedUploadMetadata = UploadMetadata & {
  extension: ApprovedExtension;
};

export function maximumUploadBytes() {
  const configured = Number(process.env.FIO_MAX_UPLOAD_BYTES);
  return Number.isSafeInteger(configured) && configured > 0
    ? configured
    : DEFAULT_MAX_UPLOAD_BYTES;
}

export function validateUploadMetadata(
  metadata: UploadMetadata,
  maxBytes = maximumUploadBytes(),
): ValidatedUploadMetadata {
  const fileName = metadata.fileName.trim();
  if (
    fileName.length < 1 ||
    fileName.length > 180 ||
    /[\u0000-\u001f<>:"/\\|?*]/.test(fileName)
  ) {
    throw new SafeDomainError(
      400,
      "INVALID_FILE_NAME",
      "The file name is not accepted",
      "Rename the file using letters, numbers, spaces, dots, hyphens or underscores",
    );
  }
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (!extension || !(extension in approvedFileTypes)) {
    throw new SafeDomainError(
      415,
      "UNSUPPORTED_FILE_TYPE",
      "Only approved CSV, XLSX and PDF files can be uploaded",
      "Choose an approved file type and try again",
    );
  }
  const approvedExtension = extension as ApprovedExtension;
  if (metadata.mimeType !== approvedFileTypes[approvedExtension]) {
    throw new SafeDomainError(
      415,
      "FILE_TYPE_MISMATCH",
      "The file type does not match its extension",
      "Export the source again in an approved format",
    );
  }
  if (!Number.isSafeInteger(metadata.sizeBytes) || metadata.sizeBytes < 1) {
    throw new SafeDomainError(
      400,
      "INVALID_FILE_SIZE",
      "The file is empty or its size is invalid",
      "Choose a non-empty file and try again",
    );
  }
  if (metadata.sizeBytes > maxBytes) {
    throw new SafeDomainError(
      413,
      "FILE_TOO_LARGE",
      "The file exceeds the configured upload limit",
      `Choose a file no larger than ${Math.floor(maxBytes / 1024 / 1024)} MB`,
    );
  }
  if (!/^[a-f0-9]{64}$/.test(metadata.checksumSha256)) {
    throw new SafeDomainError(
      400,
      "INVALID_CHECKSUM",
      "A valid SHA-256 checksum is required",
      "Recalculate the file checksum and request a new upload",
    );
  }
  return { ...metadata, fileName, extension: approvedExtension };
}

export function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function screenUploadedBytes(
  bytes: Uint8Array,
  metadata: ValidatedUploadMetadata,
) {
  if (bytes.byteLength !== metadata.sizeBytes) {
    throw new SafeDomainError(
      422,
      "FILE_SIZE_MISMATCH",
      "The transferred file size did not match the upload request",
      "Request a new upload and transfer the complete file",
    );
  }
  if (sha256(bytes) !== metadata.checksumSha256) {
    throw new SafeDomainError(
      422,
      "CHECKSUM_MISMATCH",
      "The transferred file failed its integrity check",
      "Request a new upload and transfer the file again",
    );
  }
  const prefix = bytes.subarray(0, Math.min(bytes.length, 16));
  const decoded = new TextDecoder("latin1").decode(bytes);
  if (decoded.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE")) {
    throw new SafeDomainError(
      422,
      "THREAT_DETECTED",
      "The file did not pass the security screen",
      "Remove the file and contact your security administrator",
    );
  }
  if (metadata.extension === "pdf" && !decoded.startsWith("%PDF-")) {
    throw new SafeDomainError(
      422,
      "FILE_SIGNATURE_MISMATCH",
      "The file content does not match the declared PDF type",
      "Export the document as a supported PDF and try again",
    );
  }
  if (
    metadata.extension === "xlsx" &&
    !(prefix[0] === 0x50 && prefix[1] === 0x4b)
  ) {
    throw new SafeDomainError(
      422,
      "FILE_SIGNATURE_MISMATCH",
      "The file content does not match the declared XLSX type",
      "Export the workbook as XLSX and try again",
    );
  }
  if (
    metadata.extension === "csv" &&
    (bytes.includes(0) || decoded.startsWith("%PDF-") ||
      (prefix[0] === 0x50 && prefix[1] === 0x4b))
  ) {
    throw new SafeDomainError(
      422,
      "FILE_SIGNATURE_MISMATCH",
      "The file content does not match the declared CSV type",
      "Export the data as UTF-8 CSV and try again",
    );
  }
  return { checksumSha256: metadata.checksumSha256, scanner: "local-guard/v1" };
}

const allowedTransitions: Readonly<
  Record<ProcessingJobStatus, ReadonlySet<ProcessingJobStatus>>
> = {
  waiting: new Set(["validating", "deleted"]),
  validating: new Set(["processing", "needs_input", "warning", "failed", "deleted"]),
  processing: new Set(["completed", "needs_input", "warning", "failed", "deleted"]),
  needs_input: new Set(["waiting", "deleted"]),
  completed: new Set(["deleted"]),
  warning: new Set(["waiting", "completed", "deleted"]),
  failed: new Set(["waiting", "deleted"]),
  deleted: new Set(),
};

export function requireProcessingTransition(
  current: ProcessingJobStatus,
  next: ProcessingJobStatus,
) {
  if (!allowedTransitions[current].has(next)) {
    throw new SafeDomainError(
      409,
      "INVALID_JOB_TRANSITION",
      "The processing job cannot move to the requested state",
      "Refresh the job status before trying again",
    );
  }
}


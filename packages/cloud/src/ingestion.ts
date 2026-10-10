import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type {
  EvidenceType,
  ProcessingJobStatus,
  SourceFileStatus,
} from "@fio/contracts/ingestion";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import { SafeDomainError } from "@fio/contracts/errors";
import { requireProcessingTransition, type ValidatedUploadMetadata } from "@fio/ingestion";
import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseDatabase } from "./admin";
import { parseAssessmentCsv } from "@fio/assess/csv";
import { processCloudControlJob } from "./control";
import { requireCloudWorkspace } from "./repository";
import { reserveUsage } from "./usage";
import { consumeRequestBudget } from "./rate-limit";

export type CloudSourceFileRow = {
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

export type CloudProcessingJobRow = {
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

const now = () => new Date().toISOString();

export async function createCloudUploadReservation(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  metadata: ValidatedUploadMetadata;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "evidence.review");
  await consumeRequestBudget(input.principal, "upload");
  const db = getFirebaseDatabase();
  const fileId = `fil_${randomUUID().replaceAll("-", "")}`;
  const uploadToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(uploadToken).digest("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const checksumId = createHash("sha256")
    .update(`${input.principal.organisationId}:${input.workspaceId}:${input.metadata.checksumSha256}`)
    .digest("hex");
  return db.runTransaction(async (transaction) => {
    const idemRef = db.collection("idempotency").doc(
      `${input.principal.organisationId}_${input.idempotencyKey}`,
    );
    const checksumRef = db.collection("sourceFileChecksums").doc(checksumId);
    const [idem, duplicate] = await Promise.all([
      transaction.get(idemRef),
      transaction.get(checksumRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (duplicate.exists) {
      throw new SafeDomainError(
        409,
        "DUPLICATE_FILE",
        "This file has already been registered in the workspace",
        "Open the existing file or choose a different source",
      );
    }
    const createdAt = now();
    const fileRef = db.collection("sourceFiles").doc(fileId);
    const file = {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      evidenceType: input.metadata.evidenceType,
      fileName: input.metadata.fileName,
      fileExtension: input.metadata.extension,
      mimeType: input.metadata.mimeType,
      sizeBytes: input.metadata.sizeBytes,
      checksumSha256: input.metadata.checksumSha256,
      storageKey: `${input.principal.organisationId}/${input.workspaceId}/${fileId}`,
      status: "awaiting_upload",
      malwareStatus: "pending",
      scannerVersion: null,
      uploadTokenHash: tokenHash,
      uploadExpiresAt: expiresAt,
      uploadedAt: null,
      createdBy: input.principal.userId,
      createdAt,
      updatedAt: createdAt,
    };
    const result = {
      file_id: fileId,
      upload_url: `/api/v1/uploads/${fileId}`,
      upload_token: uploadToken,
      expires_at: expiresAt,
    };
    await reserveUsage(transaction, input.principal, { uploadBytes: input.metadata.sizeBytes }, "file.reserve", fileId);
    transaction.create(fileRef, file);
    transaction.create(checksumRef, {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      sourceFileId: fileId,
      status: "active",
      createdAt,
    });
    transaction.create(db.collection("auditEvents").doc(), audit(
      input.principal,
      input.workspaceId,
      "source_file.upload_requested",
      "source_file",
      fileId,
      input.correlationId,
      {
        evidenceType: input.metadata.evidenceType,
        extension: input.metadata.extension,
        sizeBytes: input.metadata.sizeBytes,
      },
    ));
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "source_file.upload_request",
      requestHash: input.requestHash,
      result,
      createdAt,
    });
    return result;
  });
}

export async function findCloudUploadReservation(
  principal: AuthenticatedPrincipal,
  fileId: string,
  tokenHash: string,
) {
  const snapshot = await getFirebaseDatabase().collection("sourceFiles").doc(fileId).get();
  const row = snapshot.data();
  if (
    !snapshot.exists ||
    row?.organisationId !== principal.organisationId ||
    row?.uploadTokenHash !== tokenHash
  ) return null;
  return sourceFileRow(snapshot.id, row);
}

export async function markCloudUploadStored(input: {
  principal: AuthenticatedPrincipal;
  fileId: string;
  scannerVersion: string;
  correlationId: string;
}) {
  const db = getFirebaseDatabase();
  const ref = db.collection("sourceFiles").doc(input.fileId);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (
      !snapshot.exists ||
      snapshot.data()?.organisationId !== input.principal.organisationId ||
      snapshot.data()?.status !== "awaiting_upload"
    ) return null;
    const row = snapshot.data()!;
    const uploadedAt = now();
    transaction.update(ref, {
      status: "uploaded",
      malwareStatus: "clear",
      scannerVersion: input.scannerVersion,
      uploadedAt,
      updatedAt: uploadedAt,
    });
    transaction.create(db.collection("auditEvents").doc(), audit(
      input.principal,
      String(row.workspaceId),
      "source_file.uploaded",
      "source_file",
      input.fileId,
      input.correlationId,
      {
        sizeBytes: Number(row.sizeBytes),
        scannerVersion: input.scannerVersion,
        checksumVerified: true,
      },
    ));
    return sourceFileRow(input.fileId, {
      ...row,
      status: "uploaded",
      malwareStatus: "clear",
      scannerVersion: input.scannerVersion,
      uploadedAt,
    });
  });
}

export async function markCloudUploadRejected(input: {
  principal: AuthenticatedPrincipal;
  file: CloudSourceFileRow;
  safeErrorCode: string;
  correlationId: string;
}) {
  const db = getFirebaseDatabase();
  const fileRef = db.collection("sourceFiles").doc(input.file.id);
  const checksumId = createHash("sha256")
    .update(`${input.file.organisation_id}:${input.file.workspace_id}:${input.file.checksum_sha256}`)
    .digest("hex");
  await db.runTransaction(async (batch) => {
  const current = await batch.get(fileRef);
  if (!current.exists || current.data()?.status !== "awaiting_upload" || current.data()?.organisationId !== input.principal.organisationId) return;
  batch.update(fileRef, {
    status: "failed",
    malwareStatus: input.safeErrorCode === "THREAT_DETECTED" ? "rejected" : "error",
    updatedAt: now(),
  });
  batch.delete(db.collection("sourceFileChecksums").doc(checksumId));
  batch.create(db.collection("auditEvents").doc(), audit(
    input.principal,
    input.file.workspace_id,
    "source_file.upload_rejected",
    "source_file",
    input.file.id,
    input.correlationId,
    { safeErrorCode: input.safeErrorCode },
  ));
  });
}

export async function listCloudFiles(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
) {
  const snapshots = await getFirebaseDatabase()
    .collection("sourceFiles")
    .where("organisationId", "==", principal.organisationId)
    .where("workspaceId", "==", workspaceId)
    .orderBy("createdAt", "desc")
    .get();
  return snapshots.docs
    .filter((document) => document.data().status !== "deleted")
    .map((document) => sourceFileRow(document.id, document.data()));
}

export async function listCloudJobs(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
) {
  const db = getFirebaseDatabase();
  const snapshots = await db
    .collection("processingJobs")
    .where("organisationId", "==", principal.organisationId)
    .where("workspaceId", "==", workspaceId)
    .orderBy("createdAt", "desc")
    .get();
  const fileIds = Array.from(new Set(snapshots.docs.map((doc) => String(doc.data().sourceFileId))));
  const files = fileIds.length
    ? await db.getAll(...fileIds.map((id) => db.collection("sourceFiles").doc(id)))
    : [];
  return snapshots.docs.map((document) => processingJobRow(
    document.id,
    document.data(),
    String(files.find((file) => file.id === document.data().sourceFileId)?.data()?.fileName ?? "Source file"),
  ));
}

export async function queueCloudFile(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  fileId: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "evidence.review");
  const db = getFirebaseDatabase();
  const fileRef = db.collection("sourceFiles").doc(input.fileId);
  const jobRef = db.collection("processingJobs").doc(`job_${input.fileId.slice(4)}`);
  const idemRef = db.collection("idempotency").doc(
    `${input.principal.organisationId}_${input.idempotencyKey}`,
  );
  return db.runTransaction(async (transaction) => {
    const [file, existingJob, idem] = await Promise.all([
      transaction.get(fileRef),
      transaction.get(jobRef),
      transaction.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    const source = file.data();
    if (
      !file.exists ||
      source?.organisationId !== input.principal.organisationId ||
      source?.workspaceId !== input.workspaceId ||
      source?.status !== "uploaded" ||
      source?.malwareStatus !== "clear"
    ) {
      throw new SafeDomainError(
        409,
        "UPLOAD_NOT_READY",
        "The file is not ready to enter processing",
        "Complete the secure upload before creating a processing job",
      );
    }
    let job: CloudProcessingJobRow;
    if (existingJob.exists) {
      job = processingJobRow(jobRef.id, existingJob.data()!, String(source.fileName));
    } else {
      const createdAt = now();
      const stored = {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        sourceFileId: input.fileId,
        status: "waiting",
        stage: "queued",
        attempts: 0,
        maxAttempts: 3,
        progressPercent: 0,
        safeErrorCode: null,
        recoveryAction: null,
        version: 1,
        createdAt,
        updatedAt: createdAt,
      };
      await reserveUsage(transaction, input.principal, { processingJobs: 1 }, "processing.create", jobRef.id);
      transaction.create(jobRef, stored);
      transaction.update(fileRef, { status: "queued", updatedAt: createdAt });
      transaction.update(
        db.doc(`organisations/${input.principal.organisationId}/workspaces/${input.workspaceId}`),
        {
          "counters.sourceFiles": FieldValue.increment(1),
          "counters.openProcessingJobs": FieldValue.increment(1),
          latestProcessingStatus: "waiting",
          controlRevision: FieldValue.increment(1),
          updatedAt: createdAt,
        },
      );
      transaction.create(db.collection("auditEvents").doc(), audit(
        input.principal,
        input.workspaceId,
        "processing_job.created",
        "processing_job",
        jobRef.id,
        input.correlationId,
        { sourceFileId: input.fileId, jobType: "validate_and_ingest" },
      ));
      job = processingJobRow(jobRef.id, stored, String(source.fileName));
    }
    const result = { job };
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "source_file.complete",
      requestHash: input.requestHash,
      result,
      createdAt: now(),
    });
    return result;
  });
}

export async function findCloudJob(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  jobId: string,
) {
  const db = getFirebaseDatabase();
  const snapshot = await db.collection("processingJobs").doc(jobId).get();
  const row = snapshot.data();
  if (
    !snapshot.exists ||
    row?.organisationId !== principal.organisationId ||
    row?.workspaceId !== workspaceId
  ) return null;
  const file = await db.collection("sourceFiles").doc(String(row.sourceFileId)).get();
  return processingJobRow(jobId, row, String(file.data()?.fileName ?? "Source file"));
}

export async function retryCloudJob(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  jobId: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "evidence.review");
  const db = getFirebaseDatabase();
  const jobRef = db.collection("processingJobs").doc(input.jobId);
  const idemRef = db.collection("idempotency").doc(
    `${input.principal.organisationId}_${input.idempotencyKey}`,
  );
  await db.runTransaction(async (transaction) => {
    const [job, idem] = await Promise.all([
      transaction.get(jobRef),
      transaction.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return;
    }
    const row = job.data();
    if (
      !job.exists ||
      row?.organisationId !== input.principal.organisationId ||
      row?.workspaceId !== input.workspaceId
    ) throw new SafeDomainError(404, "RESOURCE_NOT_FOUND", "The requested resource is unavailable", "Return to the authorised workspace");
    requireProcessingTransition(row.status, "waiting");
    if (Number(row.attempts) >= Number(row.maxAttempts)) {
      throw new SafeDomainError(409, "RETRY_LIMIT_REACHED", "The processing job has reached its retry limit", "Contact support with the job and correlation identifiers");
    }
    transaction.update(jobRef, {
      status: "waiting",
      stage: "queued",
      attempts: Number(row.attempts),
      progressPercent: 0,
      safeErrorCode: null,
      recoveryAction: null,
      version: Number(row.version) + 1,
      updatedAt: now(),
    });
    transaction.create(db.collection("auditEvents").doc(), audit(
      input.principal,
      input.workspaceId,
      "processing_job.retried",
      "processing_job",
      input.jobId,
      input.correlationId,
      { attempt: Number(row.attempts) + 1 },
    ));
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "processing_job.retry",
      requestHash: input.requestHash,
      result: { jobId: input.jobId },
      createdAt: now(),
    });
  });
  return findCloudJob(input.principal, input.workspaceId, input.jobId);
}

export async function processCloudJob(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  jobId: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
  readSource: (storageKey: string) => Promise<Uint8Array>;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "evidence.review");
  await consumeRequestBudget(input.principal, "process");
  const db = getFirebaseDatabase();
  const jobRef = db.collection("processingJobs").doc(input.jobId);
  const jobSnapshot = await jobRef.get();
  const job = jobSnapshot.data();
  if (
    !jobSnapshot.exists ||
    job?.organisationId !== input.principal.organisationId ||
    job?.workspaceId !== input.workspaceId
  ) return null;
  if (job.status === "completed") {
    return { status: "completed", imported: 0, replay: true };
  }
  if (!["waiting", "needs_input", "warning", "failed"].includes(String(job.status))) {
    throw new SafeDomainError(409, "JOB_NOT_READY", "The job is not ready for processing", "Refresh its status before trying again");
  }
  if (Number(job.attempts ?? 0) >= Number(job.maxAttempts ?? 3)) {
    throw new SafeDomainError(409, "RETRY_LIMIT_REACHED", "The processing retry limit was reached", "Register a corrected source file");
  }
  const fileRef = db.collection("sourceFiles").doc(String(job.sourceFileId));
  const fileSnapshot = await fileRef.get();
  const file = fileSnapshot.data();
  if (
    !fileSnapshot.exists ||
    file?.organisationId !== input.principal.organisationId ||
    file?.workspaceId !== input.workspaceId ||
    file?.malwareStatus !== "clear"
  ) {
    throw new SafeDomainError(409, "SOURCE_NOT_READY", "The source file did not pass intake", "Register a corrected source file");
  }
  if (["bank_transactions", "general_ledger", "supplier_master"].includes(String(file.evidenceType))) {
    return processCloudControlJob(input);
  }
  if (file.evidenceType !== "financial_statements" || file.fileExtension !== "csv") {
    return markCloudNeedsInput({
      ...input,
      fileId: fileSnapshot.id,
      code: "PROCESSOR_UNAVAILABLE",
      recoveryAction:
        "The Firebase pilot processes approved financial-statement, bank, ledger and supplier CSV layouts",
    });
  }

  let extracted: Array<{
    id: string;
    label: string;
    originalValue: string;
    normalisedValue: string;
    amountMinor: string;
    currency: string;
    row: number;
  }>;
  try {
    const bytes = await input.readSource(String(file.storageKey));
    if (createHash("sha256").update(bytes).digest("hex") !== file.checksumSha256) throw new SafeDomainError(422, "SOURCE_INTEGRITY_FAILED", "The stored source checksum no longer matches", "Register a verified source");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    extracted = parseAssessmentCsv(text).map((item) => ({
      id: `evi_${randomUUID().replaceAll("-", "")}`,
      ...item,
    }));
  } catch (error) {
    if (error instanceof SafeDomainError) {
      return markCloudNeedsInput({
        ...input,
        fileId: fileSnapshot.id,
        code: error.code,
        recoveryAction: error.recoveryAction,
      });
    }
    throw error;
  }

  const idemRef = db.collection("idempotency").doc(
    `${input.principal.organisationId}_${input.idempotencyKey}`,
  );
  return db.runTransaction(async (transaction) => {
    const [currentJob, idem] = await Promise.all([
      transaction.get(jobRef),
      transaction.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (!currentJob.exists || currentJob.data()?.status === "completed") {
      return { status: "completed", imported: 0, replay: true };
    }
    const timestamp = now();
    const root = `organisations/${input.principal.organisationId}/workspaces/${input.workspaceId}`;
    for (const item of extracted) {
      transaction.create(db.doc(`${root}/evidenceItems/${item.id}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        sourceFileId: fileSnapshot.id,
        evidenceType: "financial_statements",
        label: item.label,
        originalValue: item.originalValue,
        normalisedValue: item.normalisedValue,
        amountMinor: item.amountMinor,
        currency: item.currency,
        sourceLocation: { row: item.row, column: "value" },
        extractionMethod: "deterministic",
        methodVersion: "financial-statement-csv/v1",
        confidence: 1,
        reviewStatus: "unreviewed",
        version: 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    transaction.update(jobRef, {
      status: "completed",
      stage: "evidence_registered",
      progressPercent: 100,
      attempts: Number(currentJob.data()?.attempts ?? 0) + 1,
      safeErrorCode: null,
      recoveryAction: null,
      version: Number(currentJob.data()?.version ?? 1) + 1,
      completedAt: timestamp,
      updatedAt: timestamp,
    });
    transaction.update(fileRef, { status: "completed", updatedAt: timestamp });
    transaction.update(db.doc(root), {
      "counters.openProcessingJobs": FieldValue.increment(-1),
      "counters.evidenceItems": FieldValue.increment(extracted.length),
      "counters.unreviewedEvidence": FieldValue.increment(extracted.length),
      evidenceRevision: FieldValue.increment(1),
      latestProcessingStatus: "completed",
      updatedAt: timestamp,
    });
    transaction.create(db.collection("auditEvents").doc(), audit(
      input.principal,
      input.workspaceId,
      "evidence.extracted",
      "processing_job",
      input.jobId,
      input.correlationId,
      { importedCount: extracted.length, methodVersion: "financial-statement-csv/v1" },
    ));
    const result = { status: "completed", imported: extracted.length, replay: false };
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "processing_job.process",
      requestHash: input.requestHash,
      result,
      createdAt: timestamp,
    });
    return result;
  });
}

async function markCloudNeedsInput(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  jobId: string;
  fileId: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
  code: string;
  recoveryAction: string;
}) {
  const db = getFirebaseDatabase();
  const jobRef = db.collection("processingJobs").doc(input.jobId);
  const idemRef = db.collection("idempotency").doc(
    `${input.principal.organisationId}_${input.idempotencyKey}`,
  );
  const result = {
    status: "needs_input",
    imported: 0,
    replay: false,
    safeErrorCode: input.code,
    recoveryAction: input.recoveryAction,
  };
  return db.runTransaction(async (transaction) => {
    const [job, idem] = await Promise.all([
      transaction.get(jobRef),
      transaction.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (!job.exists) throw new SafeDomainError(404, "RESOURCE_NOT_FOUND", "The requested resource is unavailable", "Return to the authorised workspace");
    if (["processing", "completed"].includes(job.data()?.status)) throw new SafeDomainError(409, "JOB_NOT_READY", "The job state changed", "Refresh its status");
    if (Number(job.data()?.attempts ?? 0) >= Number(job.data()?.maxAttempts ?? 3)) {
      throw new SafeDomainError(409, "RETRY_LIMIT_REACHED", "The processing retry limit was reached", "Register a corrected source file");
    }
    const timestamp = now();
    transaction.update(jobRef, {
      status: "needs_input",
      stage: "mapping",
      safeErrorCode: input.code,
      recoveryAction: input.recoveryAction,
      attempts: FieldValue.increment(1),
      version: FieldValue.increment(1),
      updatedAt: timestamp,
    });
    transaction.update(db.collection("sourceFiles").doc(input.fileId), {
      status: "needs_input",
      updatedAt: timestamp,
    });
    transaction.create(db.collection("auditEvents").doc(), audit(
      input.principal,
      input.workspaceId,
      "processing_job.needs_input",
      "processing_job",
      input.jobId,
      input.correlationId,
      { safeErrorCode: input.code },
    ));
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "processing_job.process",
      requestHash: input.requestHash,
      result,
      createdAt: timestamp,
    });
    return result;
  });
}

function sourceFileRow(id: string, row: FirebaseFirestore.DocumentData): CloudSourceFileRow {
  return {
    id,
    organisation_id: String(row.organisationId),
    workspace_id: String(row.workspaceId),
    evidence_type: row.evidenceType,
    file_name: String(row.fileName),
    file_extension: row.fileExtension,
    mime_type: String(row.mimeType),
    size_bytes: String(row.sizeBytes),
    checksum_sha256: String(row.checksumSha256),
    storage_key: String(row.storageKey),
    status: row.status,
    malware_status: row.malwareStatus,
    scanner_version: row.scannerVersion ?? null,
    upload_token_hash: String(row.uploadTokenHash),
    upload_expires_at: String(row.uploadExpiresAt),
    uploaded_at: row.uploadedAt ?? null,
    created_by: String(row.createdBy),
    created_at: String(row.createdAt),
  };
}

function processingJobRow(
  id: string,
  row: FirebaseFirestore.DocumentData,
  fileName: string,
): CloudProcessingJobRow {
  return {
    id,
    organisation_id: String(row.organisationId),
    workspace_id: String(row.workspaceId),
    source_file_id: String(row.sourceFileId),
    file_name: fileName,
    status: row.status,
    stage: String(row.stage),
    attempts: Number(row.attempts),
    max_attempts: Number(row.maxAttempts),
    progress_percent: Number(row.progressPercent),
    safe_error_code: row.safeErrorCode ?? null,
    recovery_action: row.recoveryAction ?? null,
    version: Number(row.version),
    created_at: String(row.createdAt),
    updated_at: String(row.updatedAt),
  };
}

function audit(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  action: string,
  subjectType: string,
  subjectId: string,
  correlationId: string,
  safeMetadata: Record<string, unknown>,
) {
  return {
    organisationId: principal.organisationId,
    workspaceId,
    actorUserId: principal.userId,
    action,
    subjectType,
    subjectId,
    correlationId,
    safeMetadata,
    occurredAt: now(),
  };
}

function idempotencyConflict() {
  return new SafeDomainError(
    409,
    "IDEMPOTENCY_CONFLICT",
    "This idempotency key was already used for another request",
    "Send the changed request with a new idempotency key",
  );
}

import "server-only";
import { reliableWrites } from "./reliable-writes";
import { consumeRequestBudget } from "./rate-limit";
import { reserveUsage } from "./usage";
import { requireCloudWorkspace } from "./repository";

import { createHash, randomUUID } from "node:crypto";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import type { ControlSummary } from "@fio/contracts/control";
import { SafeDomainError } from "@fio/contracts/errors";
import { ResourceUnavailableError } from "@fio/permissions";
import { buildControlCsv } from "@fio/control/export";
import {
  CONTROL_RULE_VERSION,
  duplicateRows,
  normalizeReference,
  parseSupplierCsv,
  parseTransactionCsv,
  proposeMatches,
  type MatchableTransaction,
  type ParsedSupplier,
} from "@fio/control/rules";
import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseDatabase } from "./admin";

const now = () => new Date().toISOString();

function rootPath(organisationId: string, workspaceId: string) {
  return `organisations/${organisationId}/workspaces/${workspaceId}`;
}

function stableId(prefix: string, ...parts: string[]) {
  return `${prefix}_${createHash("sha256").update(parts.join("\u001f")).digest("hex").slice(0, 32)}`;
}

function splitExportChunks(value: string) {
  const chunks: string[] = [];
  for (let start = 0; start < value.length;) {
    let end = Math.min(start + 200_000, value.length);
    const last = value.charCodeAt(end - 1);
    if (end < value.length && last >= 0xd800 && last <= 0xdbff) end--;
    chunks.push(value.slice(start, end));
    start = end;
  }
  return chunks.length ? chunks : [""];
}

function audit(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  action: string,
  subjectType: string,
  subjectId: string,
  correlationId: string,
  safeMetadata: Record<string, unknown> = {},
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

function idempotencyRef(organisationId: string, key: string) {
  return getFirebaseDatabase().collection("idempotency").doc(`${organisationId}_${key}`);
}

function idempotencyConflict() {
  return new SafeDomainError(
    409,
    "IDEMPOTENCY_CONFLICT",
    "This idempotency key was already used for another request",
    "Send the changed request with a new idempotency key",
  );
}

export async function cloudControlSummary(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
): Promise<ControlSummary> {
  const db = getFirebaseDatabase();
  const root = rootPath(principal.organisationId, workspaceId);
  const [transactions, proposals, exceptions, jobs, exports] = await Promise.all([
    db.collection(`${root}/controlTransactions`).get(),
    db.collection(`${root}/matchProposals`).get(),
    db.collection(`${root}/controlExceptions`).get(),
    db.collection("processingJobs")
      .where("organisationId", "==", principal.organisationId)
      .where("workspaceId", "==", workspaceId)
      .orderBy("createdAt", "desc")
      .get(),
    db.collection(`${root}/controlExports`).get(),
  ]);
  const jobFileIds = Array.from(new Set(jobs.docs.map((item) => String(item.data().sourceFileId))));
  const sourceFiles = jobFileIds.length
    ? await db.getAll(...jobFileIds.map((id) => db.collection("sourceFiles").doc(id)))
    : [];
  const sourceById = new Map(sourceFiles.map((item) => [item.id, item.data()]));
  const controlJobs = jobs.docs
    .map((item) => ({ id: item.id, row: item.data(), file: sourceById.get(String(item.data().sourceFileId)) }))
    .filter((item) => ["bank_transactions", "general_ledger", "supplier_master"].includes(String(item.file?.evidenceType)))
    .slice(0, 100);
  const ownerIds = Array.from(new Set(exceptions.docs
    .map((item) => item.data().ownerUserId)
    .filter((value): value is string => typeof value === "string" && value.length > 0)));
  const owners = ownerIds.length
    ? await db.getAll(...ownerIds.map((id) => db.collection("users").doc(id)))
    : [];
  const ownerNames = new Map(owners.map((item) => [item.id, String(item.data()?.displayName ?? "Workspace member")]));

  const transactionRows = transactions.docs
    .map((item) => ({ id: item.id, ...item.data() }) as { id: string } & FirebaseFirestore.DocumentData)
    .sort((left, right) => String(right.date).localeCompare(String(left.date)) || right.id.localeCompare(left.id))
    .slice(0, 500);
  const proposalRows = proposals.docs
    .map((item) => ({ id: item.id, ...item.data() }) as { id: string } & FirebaseFirestore.DocumentData)
    .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)) || right.id.localeCompare(left.id))
    .slice(0, 500);
  const severityOrder = { high: 0, medium: 1, low: 2 } as const;
  const exceptionRows = exceptions.docs
    .map((item) => ({ id: item.id, ...item.data() }) as { id: string } & FirebaseFirestore.DocumentData)
    .sort((left, right) => {
      const leftOpen = ["open", "in_review"].includes(String(left.status)) ? 0 : 1;
      const rightOpen = ["open", "in_review"].includes(String(right.status)) ? 0 : 1;
      return leftOpen - rightOpen ||
        (severityOrder[left.severity as keyof typeof severityOrder] ?? 3) -
          (severityOrder[right.severity as keyof typeof severityOrder] ?? 3) ||
        String(right.createdAt).localeCompare(String(left.createdAt));
    })
    .slice(0, 500);
  const latestExport = exports.docs
    .map((item) => ({ id: item.id, ...item.data() }) as { id: string } & FirebaseFirestore.DocumentData)
    .sort((left, right) => Number(right.version) - Number(left.version))[0];

  return {
    transactions: transactionRows.map((row) => ({
      id: row.id,
      sourceFileId: String(row.sourceFileId),
      evidenceItemId: String(row.evidenceItemId),
      side: row.side as "bank" | "ledger",
      sourceRow: Number(row.sourceRow),
      date: String(row.date),
      reference: String(row.reference),
      counterparty: String(row.counterparty),
      amountMinor: Number(row.amountMinor),
      currency: String(row.currency),
    })),
    proposals: proposalRows.map((row) => ({
      id: row.id,
      bankTransactionId: String(row.bankTransactionId),
      ledgerTransactionId: String(row.ledgerTransactionId),
      bankReference: String(row.bankReference),
      ledgerReference: String(row.ledgerReference),
      method: row.method as "exact" | "tolerance",
      score: Number(row.score),
      ruleVersion: String(row.ruleVersion),
      reason: String(row.reason),
      status: row.status as "proposed" | "accepted" | "rejected",
      version: Number(row.version),
    })),
    exceptions: exceptionRows.map((row) => ({
      id: row.id,
      type: row.exceptionType as ControlSummary["exceptions"][number]["type"],
      severity: row.severity as ControlSummary["exceptions"][number]["severity"],
      status: row.status as ControlSummary["exceptions"][number]["status"],
      reason: String(row.reason),
      sourceFileId: String(row.sourceFileId),
      evidenceItemId: typeof row.evidenceItemId === "string" ? row.evidenceItemId : null,
      ownerUserId: typeof row.ownerUserId === "string" ? row.ownerUserId : null,
      ownerName: typeof row.ownerUserId === "string" ? ownerNames.get(row.ownerUserId) ?? null : null,
      dueDate: typeof row.dueDate === "string" ? row.dueDate : null,
      resolutionDecision: typeof row.resolutionDecision === "string" ? row.resolutionDecision : null,
      caseHandoffId: typeof row.caseHandoffId === "string" ? row.caseHandoffId : null,
      version: Number(row.version),
    })),
    jobs: controlJobs.map(({ id, row, file }) => ({
      id,
      fileName: String(file?.fileName ?? "Source file"),
      evidenceType: String(file?.evidenceType ?? "unknown"),
      status: String(row.status),
      stage: String(row.stage),
      safeErrorCode: typeof row.safeErrorCode === "string" ? row.safeErrorCode : null,
      recoveryAction: typeof row.recoveryAction === "string" ? row.recoveryAction : null,
    })),
    latestExport: latestExport ? {
      id: latestExport.id,
      version: Number(latestExport.version),
      checksumSha256: String(latestExport.checksumSha256),
    } : null,
  };
}

export async function processCloudControlJob(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  jobId: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
  readSource: (storageKey: string) => Promise<Uint8Array>;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "control.review");
  const db = getFirebaseDatabase();
  const root = rootPath(input.principal.organisationId, input.workspaceId);
  const jobRef = db.collection("processingJobs").doc(input.jobId);
  const jobSnapshot = await jobRef.get();
  const job = jobSnapshot.data();
  if (!jobSnapshot.exists || job?.organisationId !== input.principal.organisationId || job?.workspaceId !== input.workspaceId) return null;
  if (job.status === "completed") return { status: "completed", imported: 0, proposals: 0, exceptions: 0, replay: true };
  const fileRef = db.collection("sourceFiles").doc(String(job.sourceFileId));
  const fileSnapshot = await fileRef.get();
  const file = fileSnapshot.data();
  if (!fileSnapshot.exists || file?.organisationId !== input.principal.organisationId || file?.workspaceId !== input.workspaceId || file?.malwareStatus !== "clear") {
    throw new SafeDomainError(409, "SOURCE_NOT_READY", "The source file did not pass intake", "Register a corrected source file");
  }
  if (file.fileExtension !== "csv" || !["bank_transactions", "general_ledger", "supplier_master"].includes(String(file.evidenceType))) {
    return markControlNeedsInput(input, fileSnapshot.id, "CONTROL_FORMAT_UNSUPPORTED", "Control processing supports the approved bank, ledger and supplier CSV layouts");
  }

  let text: string;
  try {
    const bytes = await input.readSource(String(file.storageKey));
    if (createHash("sha256").update(bytes).digest("hex") !== file.checksumSha256) return markControlNeedsInput(input, fileSnapshot.id, "SOURCE_INTEGRITY_FAILED", "The stored source checksum no longer matches; register a verified source");
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return markControlNeedsInput(input, fileSnapshot.id, "SOURCE_UNAVAILABLE", "The private source could not be read; ask the workspace lead to check storage");
  }
  let transactions: ReturnType<typeof parseTransactionCsv> = [];
  let suppliers: ParsedSupplier[] = [];
  try {
    if (file.evidenceType === "supplier_master") {
      suppliers = parseSupplierCsv(text, process.env.FIO_SUPPLIER_FINGERPRINT_KEY ?? "");
    } else {
      transactions = parseTransactionCsv(text, file.evidenceType === "bank_transactions" ? "bank" : "ledger");
    }
  } catch (error) {
    if (error instanceof SafeDomainError) return markControlNeedsInput(input, fileSnapshot.id, error.code, error.recoveryAction);
    throw error;
  }

  const idemRef = idempotencyRef(input.principal.organisationId, input.idempotencyKey);
  const claim = await db.runTransaction(async (transaction) => {
    const workspaceLock = await transaction.get(db.doc(root));
    if (workspaceLock.data()?.processingLock) throw new SafeDomainError(409, "WORKSPACE_PROCESSING", "Another control job is running", "Wait for it to finish and retry");
    const [currentJob, idem] = await Promise.all([transaction.get(jobRef), transaction.get(idemRef)]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return { replay: idem.data()?.result };
    }
    const current = currentJob.data();
    if (!currentJob.exists || !["waiting", "needs_input", "warning", "failed"].includes(String(current?.status))) {
      throw new SafeDomainError(409, "JOB_NOT_READY", "The job is not ready for processing", "Refresh its status before trying again");
    }
    if (Number(current?.attempts ?? 0) >= Number(current?.maxAttempts ?? 3)) {
      throw new SafeDomainError(409, "RETRY_LIMIT_REACHED", "The processing retry limit was reached", "Register a corrected source file");
    }
    transaction.update(db.doc(root), { processingLock: input.jobId, processingLockSince: now(), controlRevision: FieldValue.increment(1) });
    transaction.update(jobRef, {
      status: "processing",
      stage: "control_rules",
      progressPercent: 40,
      attempts: Number(current?.attempts ?? 0) + 1,
      version: Number(current?.version ?? 1) + 1,
      updatedAt: now(),
    });
    return { replay: null };
  });
  if (claim.replay) return claim.replay;

  try {
    const importedAt = now();
    const writer = reliableWrites();
    for (const row of transactions) {
      const transactionId = stableId("ctx", fileSnapshot.id, row.side, String(row.row));
      const evidenceId = stableId("evi", "control", fileSnapshot.id, String(row.row));
      writer.set(db.doc(`${root}/evidenceItems/${evidenceId}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        sourceFileId: fileSnapshot.id,
        evidenceType: "control_transaction",
        label: `${row.side === "bank" ? "Bank" : "Ledger"} transaction ${row.reference}`,
        originalValue: String(row.amountMinor / 100),
        normalisedValue: String(row.amountMinor / 100),
        amountMinor: String(row.amountMinor),
        currency: row.currency,
        sourceLocation: { row: row.row, section: row.reference },
        extractionMethod: "deterministic",
        methodVersion: CONTROL_RULE_VERSION,
        confidence: 1,
        reviewStatus: "unreviewed",
        version: 1,
        createdAt: importedAt,
        updatedAt: importedAt,
      });
      writer.set(db.doc(`${root}/controlTransactions/${transactionId}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        sourceFileId: fileSnapshot.id,
        evidenceItemId: evidenceId,
        sourceRow: row.row,
        side: row.side,
        date: row.date,
        reference: row.reference,
        normalizedReference: row.normalizedReference,
        counterparty: row.counterparty,
        amountMinor: row.amountMinor,
        currency: row.currency,
        createdAt: importedAt,
      });
    }

    const priorSupplierSnapshot = await db.collection(`${root}/supplierSnapshots`).get();
    const previousBySupplier = new Map<string, FirebaseFirestore.DocumentData>();
    for (const item of priorSupplierSnapshot.docs) {
      const row = item.data();
      if (row.sourceFileId === fileSnapshot.id) continue;
      const previous = previousBySupplier.get(String(row.supplierKey));
      if (!previous || String(row.effectiveDate).localeCompare(String(previous.effectiveDate)) > 0) previousBySupplier.set(String(row.supplierKey), row);
    }
    const supplierExceptions: Array<{ key: string; data: FirebaseFirestore.DocumentData }> = [];
    for (const row of suppliers) {
      const snapshotId = stableId("sup", fileSnapshot.id, String(row.row));
      const evidenceId = stableId("evi", "supplier", fileSnapshot.id, String(row.row));
      writer.set(db.doc(`${root}/evidenceItems/${evidenceId}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        sourceFileId: fileSnapshot.id,
        evidenceType: "supplier_account",
        label: `Supplier ${row.supplierKey} account`,
        originalValue: `Account ending ${row.accountLastFour}`,
        normalisedValue: `Account ending ${row.accountLastFour}`,
        sourceLocation: { row: row.row, section: row.supplierKey },
        extractionMethod: "deterministic",
        methodVersion: CONTROL_RULE_VERSION,
        confidence: 1,
        reviewStatus: "unreviewed",
        version: 1,
        createdAt: importedAt,
        updatedAt: importedAt,
      });
      writer.set(db.doc(`${root}/supplierSnapshots/${snapshotId}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        sourceFileId: fileSnapshot.id,
        sourceRow: row.row,
        supplierKey: row.supplierKey,
        accountFingerprint: row.accountFingerprint,
        accountLastFour: row.accountLastFour,
        effectiveDate: row.effectiveDate,
        createdAt: importedAt,
      });
      const previous = previousBySupplier.get(row.supplierKey);
      if (previous && previous.accountFingerprint !== row.accountFingerprint) {
        const key = `supplier:${snapshotId}`;
        supplierExceptions.push({ key, data: exceptionData({
          principal: input.principal,
          workspaceId: input.workspaceId,
          key,
          type: "supplier_change",
          severity: "high",
          sourceFileId: fileSnapshot.id,
          evidenceItemId: evidenceId,
          supplierSnapshotId: snapshotId,
          processingJobId: input.jobId,
          reason: `Supplier ${row.supplierKey} payment details changed; independently verify before release`,
        }) });
      }
    }
    await writer.close();

    const [allTransactionSnapshot, existingProposalSnapshot, existingExceptionSnapshot] = await Promise.all([
      db.collection(`${root}/controlTransactions`).get(),
      db.collection(`${root}/matchProposals`).get(),
      db.collection(`${root}/controlExceptions`).get(),
    ]);
    const allRows: MatchableTransaction[] = allTransactionSnapshot.docs.map((item) => {
      const row = item.data();
      return {
        id: item.id,
        evidenceItemId: String(row.evidenceItemId),
        sourceFileId: String(row.sourceFileId),
        row: Number(row.sourceRow),
        side: row.side as "bank" | "ledger",
        date: String(row.date),
        reference: String(row.reference),
        normalizedReference: String(row.normalizedReference || normalizeReference(String(row.reference))),
        counterparty: String(row.counterparty),
        amountMinor: Number(row.amountMinor),
        currency: String(row.currency),
      };
    });
    const usedBanks = new Set(existingProposalSnapshot.docs.map((item) => String(item.data().bankTransactionId)));
    const usedLedgers = new Set(existingProposalSnapshot.docs.map((item) => String(item.data().ledgerTransactionId)));
    const existingJobProposalCount = existingProposalSnapshot.docs.filter((item) => item.data().processingJobId === input.jobId).length;
    const banks = allRows.filter((row) => row.side === "bank");
    const ledgers = allRows.filter((row) => row.side === "ledger");
    const matches = proposeMatches(banks, ledgers, usedBanks, usedLedgers);
    const existingExceptionIds = new Set(existingExceptionSnapshot.docs.map((item) => item.id));
    const existingJobExceptionCount = existingExceptionSnapshot.docs.filter((item) => item.data().processingJobId === input.jobId).length;
    const duplicatePairs = duplicateRows(allRows);
    const duplicateIds = new Set(duplicatePairs.map((pair) => pair.row.id));
    const outputWriter = reliableWrites();
    let exceptionCount = 0;
    for (const match of matches) {
      const bank = allRows.find((row) => row.id === match.bankId)!;
      const ledger = allRows.find((row) => row.id === match.ledgerId)!;
      const proposalId = stableId("mat", match.bankId, match.ledgerId);
      outputWriter.set(db.doc(`${root}/matchProposals/${proposalId}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        bankTransactionId: match.bankId,
        ledgerTransactionId: match.ledgerId,
        bankReference: bank.reference,
        ledgerReference: ledger.reference,
        method: match.method,
        score: Math.round(match.score),
        ruleVersion: CONTROL_RULE_VERSION,
        reason: match.reason,
        processingJobId: input.jobId,
        status: "proposed",
        version: 1,
        createdAt: importedAt,
        updatedAt: importedAt,
      });
      usedBanks.add(match.bankId);
      usedLedgers.add(match.ledgerId);
      for (const transactionId of [match.bankId, match.ledgerId]) {
        const exceptionId = stableId("exc", `unmatched:${transactionId}`);
        if (["open", "in_review"].includes(existingExceptionSnapshot.docs.find((item) => item.id === exceptionId)?.data().status)) {
          const exceptionRef = db.doc(`${root}/controlExceptions/${exceptionId}`);
          outputWriter.update(exceptionRef, {
            status: "resolved",
            resolutionDecision: "matched_later",
            resolutionRationale: "A unique deterministic proposal was created",
            resolvedBy: input.principal.userId,
            resolvedAt: importedAt,
            version: FieldValue.increment(1),
            updatedAt: importedAt,
          });
          outputWriter.set(exceptionRef.collection("events").doc(stableId("eev", input.jobId, exceptionId)), {
            organisationId: input.principal.organisationId,
            workspaceId: input.workspaceId,
            actorUserId: input.principal.userId,
            action: "resolved",
            comment: "A unique deterministic proposal was created",
            safeMetadata: { decision: "matched_later", ruleVersion: CONTROL_RULE_VERSION },
            occurredAt: importedAt,
          });
        }
      }
    }
    for (const pair of duplicatePairs) {
      if (pair.row.sourceFileId !== fileSnapshot.id) continue;
      const key = `duplicate:${pair.row.id}`;
      const exceptionId = stableId("exc", key);
      if (existingExceptionIds.has(exceptionId)) continue;
      outputWriter.create(db.doc(`${root}/controlExceptions/${exceptionId}`), exceptionData({
        principal: input.principal,
        workspaceId: input.workspaceId,
        key,
        type: "duplicate",
        severity: "high",
        sourceFileId: pair.row.sourceFileId,
        evidenceItemId: pair.row.evidenceItemId,
        transactionId: pair.row.id,
        processingJobId: input.jobId,
        reason: `Possible duplicate of transaction ${pair.first.id}; compare both cited source rows`,
      }));
      existingExceptionIds.add(exceptionId);
      exceptionCount++;
    }
    for (const item of supplierExceptions) {
      const exceptionId = stableId("exc", item.key);
      if (existingExceptionIds.has(exceptionId)) continue;
      outputWriter.create(db.doc(`${root}/controlExceptions/${exceptionId}`), item.data);
      existingExceptionIds.add(exceptionId);
      exceptionCount++;
    }
    if (banks.length > 0 && ledgers.length > 0) {
      for (const row of allRows) {
        if (duplicateIds.has(row.id) || (row.side === "bank" ? usedBanks : usedLedgers).has(row.id)) continue;
        const key = `unmatched:${row.id}`;
        const exceptionId = stableId("exc", key);
        if (existingExceptionIds.has(exceptionId)) continue;
        outputWriter.create(db.doc(`${root}/controlExceptions/${exceptionId}`), exceptionData({
          principal: input.principal,
          workspaceId: input.workspaceId,
          key,
          type: "unmatched",
          severity: "medium",
          sourceFileId: row.sourceFileId,
          evidenceItemId: row.evidenceItemId,
          transactionId: row.id,
          processingJobId: input.jobId,
          reason: `No unique ${row.side === "bank" ? "ledger" : "bank"} counterpart meets the approved rule`,
        }));
        existingExceptionIds.add(exceptionId);
        exceptionCount++;
      }
    }
    await outputWriter.close();

    const imported = transactions.length + suppliers.length;
    const proposalCount = existingJobProposalCount + matches.length;
    const totalExceptionCount = existingJobExceptionCount + exceptionCount;
    const result = { status: "completed", imported, proposals: proposalCount, exceptions: totalExceptionCount, replay: false };
    await db.runTransaction(async (transaction) => {
      const [currentJob, idem] = await Promise.all([transaction.get(jobRef), transaction.get(idemRef)]);
      if (idem.exists) {
        if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
        return;
      }
      if (!currentJob.exists || currentJob.data()?.status !== "processing") throw new SafeDomainError(409, "JOB_VERSION_CONFLICT", "The processing job changed before completion", "Refresh the processing queue");
      transaction.set(db.doc(`${root}/controlRuns/${stableId("crun", input.jobId)}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        processingJobId: input.jobId,
        ruleVersion: CONTROL_RULE_VERSION,
        importedCount: imported,
        proposedCount: proposalCount,
        exceptionCount: totalExceptionCount,
        createdAt: importedAt,
      });
      transaction.update(jobRef, {
        status: "completed",
        stage: "control_complete",
        progressPercent: 100,
        safeErrorCode: null,
        recoveryAction: null,
        completedAt: importedAt,
        version: Number(currentJob.data()?.version ?? 1) + 1,
        updatedAt: importedAt,
      });
      transaction.update(fileRef, { status: "completed", updatedAt: importedAt });
      transaction.update(db.doc(root), {
        "counters.openProcessingJobs": FieldValue.increment(-1),
        "counters.evidenceItems": FieldValue.increment(imported),
        "counters.unreviewedEvidence": FieldValue.increment(imported),
        controlRevision: FieldValue.increment(1),
        processingLock: null,
        latestProcessingStatus: "completed",
        updatedAt: importedAt,
      });
      transaction.create(db.collection("auditEvents").doc(), audit(
        input.principal,
        input.workspaceId,
        "control.imported",
        "processing_job",
        input.jobId,
        input.correlationId,
        { importedCount: imported, proposedCount: proposalCount, exceptionCount: totalExceptionCount, ruleVersion: CONTROL_RULE_VERSION },
      ));
      transaction.create(idemRef, {
        organisationId: input.principal.organisationId,
        operation: "processing_job.process",
        requestHash: input.requestHash,
        result,
        createdAt: importedAt,
      });
    });
    return result;
  } catch (error) {
    await db.runTransaction(async (tx) => {
      const lock = await tx.get(db.doc(root));
      if (lock.data()?.processingLock !== input.jobId) return;
      tx.update(db.doc(root), { processingLock: null });
      tx.update(jobRef, { status: "failed", stage: "control_rules", safeErrorCode: "CONTROL_PROCESSING_FAILED", recoveryAction: "Retry the job; register a corrected source if the failure repeats", version: FieldValue.increment(1), updatedAt: now() });
    }).catch(() => undefined);
    throw error;
  }
}

async function markControlNeedsInput(
  input: {
    principal: AuthenticatedPrincipal;
    workspaceId: string;
    jobId: string;
    idempotencyKey: string;
    requestHash: string;
    correlationId: string;
  },
  fileId: string,
  code: string,
  recoveryAction: string,
) {
  const db = getFirebaseDatabase();
  const jobRef = db.collection("processingJobs").doc(input.jobId);
  const idemRef = idempotencyRef(input.principal.organisationId, input.idempotencyKey);
  const result = { status: "needs_input", imported: 0, proposals: 0, exceptions: 0, replay: false, safeErrorCode: code, recoveryAction };
  return db.runTransaction(async (transaction) => {
    const [job, idem] = await Promise.all([transaction.get(jobRef), transaction.get(idemRef)]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (!job.exists) throw new ResourceUnavailableError();
    if (["processing", "completed"].includes(job.data()?.status)) throw new SafeDomainError(409, "JOB_NOT_READY", "The job state changed", "Refresh its status");
    if (Number(job.data()?.attempts ?? 0) >= Number(job.data()?.maxAttempts ?? 3)) {
      throw new SafeDomainError(
        409,
        "RETRY_LIMIT_REACHED",
        "The processing retry limit was reached",
        "Register a corrected source file",
      );
    }
    transaction.update(jobRef, {
      status: "needs_input",
      stage: "mapping",
      safeErrorCode: code,
      recoveryAction,
      attempts: FieldValue.increment(1),
      version: FieldValue.increment(1),
      updatedAt: now(),
    });
    transaction.update(db.collection("sourceFiles").doc(fileId), { status: "needs_input", updatedAt: now() });
    transaction.create(db.collection("auditEvents").doc(), audit(input.principal, input.workspaceId, "control.needs_input", "processing_job", input.jobId, input.correlationId, { safeErrorCode: code }));
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "processing_job.process",
      requestHash: input.requestHash,
      result,
      createdAt: now(),
    });
    return result;
  });
}

function exceptionData(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  key: string;
  type: "duplicate" | "unmatched" | "supplier_change" | "rejected_match";
  severity: "medium" | "high";
  sourceFileId: string;
  evidenceItemId?: string;
  transactionId?: string;
  supplierSnapshotId?: string;
  processingJobId?: string;
  reason: string;
}) {
  const timestamp = now();
  return {
    organisationId: input.principal.organisationId,
    workspaceId: input.workspaceId,
    exceptionKey: input.key,
    exceptionType: input.type,
    severity: input.severity,
    status: "open",
    reason: input.reason,
    sourceFileId: input.sourceFileId,
    evidenceItemId: input.evidenceItemId ?? null,
    transactionId: input.transactionId ?? null,
    supplierSnapshotId: input.supplierSnapshotId ?? null,
    processingJobId: input.processingJobId ?? null,
    ownerUserId: null,
    dueDate: null,
    resolutionDecision: null,
    resolutionRationale: null,
    caseHandoffId: null,
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export async function decideCloudMatch(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  proposalId: string;
  decision: "accepted" | "rejected";
  rationale: string;
  expectedVersion: number;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "control.review");
  const db = getFirebaseDatabase();
  const root = rootPath(input.principal.organisationId, input.workspaceId);
  const proposalRef = db.doc(`${root}/matchProposals/${input.proposalId}`);
  const idemRef = idempotencyRef(input.principal.organisationId, input.idempotencyKey);
  return db.runTransaction(async (transaction) => {
    const workspaceLock = await transaction.get(db.doc(root));
    if (workspaceLock.data()?.processingLock) throw new SafeDomainError(409, "WORKSPACE_PROCESSING", "Control is being processed", "Wait for processing to finish");
    const [proposal, idem] = await Promise.all([transaction.get(proposalRef), transaction.get(idemRef)]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (!proposal.exists) throw new ResourceUnavailableError();
    const row = proposal.data()!;
    if (Number(row.version) !== input.expectedVersion || row.status !== "proposed") {
      throw new SafeDomainError(409, "MATCH_VERSION_CONFLICT", "The match proposal changed before this decision", "Refresh the control queue and review its current state");
    }
    const bank = await transaction.get(db.doc(`${root}/controlTransactions/${row.bankTransactionId}`));
    if (!bank.exists) throw new ResourceUnavailableError();
    const version = input.expectedVersion + 1;
    const timestamp = now();
    transaction.update(proposalRef, { status: input.decision, version, reviewedBy: input.principal.userId, reviewedAt: timestamp, updatedAt: timestamp });
    transaction.create(proposalRef.collection("decisions").doc(`v${version}`), {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      actorUserId: input.principal.userId,
      decision: input.decision,
      rationale: input.rationale,
      proposalVersion: version,
      occurredAt: timestamp,
    });
    if (input.decision === "rejected") {
      const key = `rejected:${input.proposalId}`;
      const exceptionRef = db.doc(`${root}/controlExceptions/${stableId("exc", key)}`);
      transaction.set(exceptionRef, exceptionData({
        principal: input.principal,
        workspaceId: input.workspaceId,
        key,
        type: "rejected_match",
        severity: "medium",
        sourceFileId: String(bank.data()?.sourceFileId),
        evidenceItemId: String(bank.data()?.evidenceItemId),
        transactionId: String(row.bankTransactionId),
        reason: "Reviewer rejected the deterministic proposal",
      }), { merge: false });
    }
    transaction.update(db.doc(root), { controlRevision: FieldValue.increment(1), updatedAt: timestamp });
    transaction.create(db.collection("auditEvents").doc(), audit(input.principal, input.workspaceId, "control.match_decided", "match_proposal", input.proposalId, input.correlationId, { decision: input.decision, proposalVersion: version }));
    const result = { proposal: { id: input.proposalId, status: input.decision, version } };
    transaction.create(idemRef, { organisationId: input.principal.organisationId, operation: "control.match_decision", requestHash: input.requestHash, result, createdAt: timestamp });
    return result;
  });
}

type ExceptionAction =
  | { action: "comment"; comment: string; expected_version: number }
  | { action: "assign"; owner_user_id: string; due_date: string; expected_version: number }
  | { action: "resolve"; decision: string; rationale: string; expected_version: number }
  | { action: "reopen"; comment: string; expected_version: number }
  | { action: "convert"; comment: string; expected_version: number };

export async function actOnCloudException(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  exceptionId: string;
  body: ExceptionAction;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "control.review");
  const db = getFirebaseDatabase();
  const root = rootPath(input.principal.organisationId, input.workspaceId);
  const exceptionRef = db.doc(`${root}/controlExceptions/${input.exceptionId}`);
  const idemRef = idempotencyRef(input.principal.organisationId, input.idempotencyKey);
  return db.runTransaction(async (transaction) => {
    const workspaceLock = await transaction.get(db.doc(root));
    if (workspaceLock.data()?.processingLock) throw new SafeDomainError(409, "WORKSPACE_PROCESSING", "Control is being processed", "Wait for processing to finish");
    const ownerPromise = input.body.action === "assign"
      ? transaction.get(db.collection("workspaceMemberships").doc(`${input.workspaceId}_${input.body.owner_user_id}`))
      : Promise.resolve(null);
    const [exception, idem, owner] = await Promise.all([
      transaction.get(exceptionRef),
      transaction.get(idemRef),
      ownerPromise,
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (!exception.exists) throw new ResourceUnavailableError();
    const row = exception.data()!;
    if (Number(row.version) !== input.body.expected_version) throw new SafeDomainError(409, "EXCEPTION_VERSION_CONFLICT", "The exception changed before this action", "Refresh the exception queue and review its latest version");
    if (row.status === "converted" || (row.status === "resolved" && input.body.action !== "reopen")) throw new SafeDomainError(409, "EXCEPTION_CLOSED", "This exception no longer accepts that action", "Refresh its current status");
    if (input.body.action === "reopen" && row.status !== "resolved") throw new SafeDomainError(409, "EXCEPTION_NOT_RESOLVED", "Only a resolved exception can be reopened", "Refresh its current status");
    if (input.body.action === "assign" && (!owner?.exists || owner.data()?.organisationId !== input.principal.organisationId || owner.data()?.status !== "active" || owner.data()?.role === "auditor")) {
      throw new SafeDomainError(400, "OWNER_UNAVAILABLE", "The selected owner is unavailable", "Choose an active workspace lead or reviewer");
    }
    const nextStatus = input.body.action === "assign" ? "in_review" : input.body.action === "resolve" ? "resolved" : input.body.action === "reopen" ? "open" : input.body.action === "convert" ? "converted" : row.status;
    const version = input.body.expected_version + 1;
    const timestamp = now();
    const update: Record<string, unknown> = { status: nextStatus, version, updatedAt: timestamp };
    if (input.body.action === "assign") Object.assign(update, { ownerUserId: input.body.owner_user_id, dueDate: input.body.due_date });
    if (input.body.action === "resolve") Object.assign(update, { resolutionDecision: input.body.decision, resolutionRationale: input.body.rationale, resolvedBy: input.principal.userId, resolvedAt: timestamp });
    if (input.body.action === "reopen") Object.assign(update, { resolutionDecision: null, resolutionRationale: null, resolvedBy: null, resolvedAt: null });
    let caseHandoffId: string | null = null;
    if (input.body.action === "convert") {
      caseHandoffId = `case_${randomUUID().replaceAll("-", "")}`;
      update.caseHandoffId = caseHandoffId;
      const evidenceItemIds = typeof row.evidenceItemId === "string" ? [row.evidenceItemId] : [];
      transaction.create(db.doc(`${root}/cases/${caseHandoffId}`), {
        organisationId: input.principal.organisationId,
        workspaceId: input.workspaceId,
        originType: "control_exception",
        originExceptionId: input.exceptionId,
        title: `${String(row.exceptionType).replaceAll("_", " ")}: ${String(row.reason)}`,
        severity: row.severity,
        ownerUserId: row.ownerUserId ?? input.principal.userId,
        dueDate: row.dueDate ?? null,
        status: "open",
        evidenceItemIds,
        timeline: evidenceItemIds.map((evidenceItemId) => ({ id: `evt_${randomUUID().replaceAll("-", "")}`, description: `Evidence linked from ${input.exceptionId}`, evidenceItemId, occurredAt: timestamp })),
        gaps: [],
        narrative: null,
        decisions: [],
        createdBy: input.principal.userId,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    transaction.update(exceptionRef, update);
    transaction.create(exceptionRef.collection("events").doc(), {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      actorUserId: input.principal.userId,
      action: input.body.action,
      comment: "comment" in input.body ? input.body.comment : input.body.action === "resolve" ? input.body.rationale : null,
      safeMetadata: input.body.action === "assign" ? { ownerUserId: input.body.owner_user_id, dueDate: input.body.due_date } : input.body.action === "resolve" ? { decision: input.body.decision } : {},
      occurredAt: timestamp,
    });
    transaction.update(db.doc(root), { controlRevision: FieldValue.increment(1), updatedAt: timestamp });
    transaction.create(db.collection("auditEvents").doc(), audit(input.principal, input.workspaceId, `control.exception_${input.body.action}`, "control_exception", input.exceptionId, input.correlationId, { status: nextStatus, exceptionVersion: version, caseHandoffId }));
    const result = { exception: { id: input.exceptionId, status: nextStatus, version }, case_handoff_id: caseHandoffId };
    transaction.create(idemRef, { organisationId: input.principal.organisationId, operation: "control.exception_action", requestHash: input.requestHash, result, createdAt: timestamp });
    return result;
  });
}

export async function createCloudControlExport(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "export.create");
  await consumeRequestBudget(input.principal, "export");
  const db = getFirebaseDatabase();
  const root = rootPath(input.principal.organisationId, input.workspaceId);
  const workspaceRef = db.doc(root);
  const [workspace, transactions, proposals, exceptions, jobs, sourceFiles, priorExports] = await Promise.all([
    workspaceRef.get(),
    db.collection(`${root}/controlTransactions`).get(),
    db.collection(`${root}/matchProposals`).get(),
    db.collection(`${root}/controlExceptions`).get(),
    db.collection("processingJobs").where("organisationId", "==", input.principal.organisationId).where("workspaceId", "==", input.workspaceId).get(),
    db.collection("sourceFiles").where("organisationId", "==", input.principal.organisationId).where("workspaceId", "==", input.workspaceId).get(),
    db.collection(`${root}/controlExports`).get(),
  ]);
  if (!workspace.exists) throw new ResourceUnavailableError();
  const sourceById = new Map(sourceFiles.docs.map((item) => [item.id, item.data()]));
  const pendingJobs = jobs.docs.filter((item) => {
    const source = sourceById.get(String(item.data().sourceFileId));
    return ["bank_transactions", "general_ledger", "supplier_master"].includes(String(source?.evidenceType)) && item.data().status !== "completed";
  }).length;
  const proposed = proposals.docs.filter((item) => item.data().status === "proposed").length;
  const unresolved = exceptions.docs.filter((item) => ["open", "in_review"].includes(String(item.data().status))).length;
  if (pendingJobs + proposed + unresolved > 0) throw new SafeDomainError(409, "CONTROL_REVIEW_INCOMPLETE", "Control export requires completed jobs and reviewed proposals and exceptions", "Finish the control queue before generating the export");
  if (transactions.size + exceptions.size === 0) throw new SafeDomainError(409, "CONTROL_EMPTY", "No processed control records are available", "Import and review a source file first");
  if (transactions.size > 10_000 || exceptions.size > 10_000) throw new SafeDomainError(409, "CONTROL_EXPORT_LIMIT", "The pilot export row limit was reached", "Contact the workspace lead");
  const proposalByTransaction = new Map<string, FirebaseFirestore.DocumentData>();
  for (const item of proposals.docs) {
    const row = item.data();
    proposalByTransaction.set(String(row.bankTransactionId), row);
    proposalByTransaction.set(String(row.ledgerTransactionId), row);
  }
  const csv = buildControlCsv([
    ...transactions.docs.map((item) => {
      const row = item.data();
      const proposal = proposalByTransaction.get(item.id);
      return { recordType: "transaction", id: item.id, status: String(proposal?.status ?? "unmatched"), sourceFileId: String(row.sourceFileId), evidenceItemId: String(row.evidenceItemId), reference: String(row.reference), amountMinor: Number(row.amountMinor), currency: String(row.currency), ruleVersion: typeof proposal?.ruleVersion === "string" ? proposal.ruleVersion : null, reason: "Source-linked imported transaction" };
    }),
    ...exceptions.docs.map((item) => {
      const row = item.data();
      return { recordType: "exception", id: item.id, status: String(row.status), sourceFileId: String(row.sourceFileId), evidenceItemId: typeof row.evidenceItemId === "string" ? row.evidenceItemId : null, reference: "", amountMinor: null, currency: null, ruleVersion: null, reason: String(row.reason) };
    }),
  ]);
  if (Buffer.byteLength(csv, "utf8") > 8_000_000) {
    throw new SafeDomainError(
      409,
      "CONTROL_EXPORT_SIZE_LIMIT",
      "The pilot export size limit was reached",
      "Create a smaller workspace export or contact the workspace lead",
    );
  }
  const checksum = createHash("sha256").update(csv).digest("hex");
  const exportId = `cexp_${randomUUID().replaceAll("-", "")}`;
  const chunks = splitExportChunks(csv);
  const revision = Number(workspace.data()?.controlRevision ?? 0);
  const fallbackVersion = priorExports.docs.reduce((max, item) => Math.max(max, Number(item.data().version ?? 0)), 0) + 1;
  const idemRef = idempotencyRef(input.principal.organisationId, input.idempotencyKey);
  return db.runTransaction(async (transaction) => {
    const [currentWorkspace, idem] = await Promise.all([transaction.get(workspaceRef), transaction.get(idemRef)]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (!currentWorkspace.exists || currentWorkspace.data()?.processingLock || Number(currentWorkspace.data()?.controlRevision ?? 0) !== revision) throw new SafeDomainError(409, "CONTROL_VERSION_CONFLICT", "Control records changed while the export was being prepared", "Refresh the queue and generate the export again");
    const version = Number(currentWorkspace.data()?.nextControlExportVersion ?? fallbackVersion);
    const timestamp = now();
    const exportRef = db.doc(`${root}/controlExports/${exportId}`);
    await reserveUsage(transaction, input.principal, { exports: 1 }, "control.export", exportId);
    transaction.create(exportRef, { organisationId: input.principal.organisationId, workspaceId: input.workspaceId, version, checksumSha256: checksum, chunkCount: chunks.length, createdBy: input.principal.userId, createdAt: timestamp });
    chunks.forEach((body, index) => transaction.create(exportRef.collection("chunks").doc(String(index).padStart(6, "0")), { index, body }));
    transaction.update(workspaceRef, { nextControlExportVersion: version + 1, updatedAt: timestamp });
    transaction.create(db.collection("auditEvents").doc(), audit(input.principal, input.workspaceId, "control.exported", "control_export", exportId, input.correlationId, { version, checksumSha256: checksum, transactionCount: transactions.size, exceptionCount: exceptions.size }));
    const result = { id: exportId, version, checksum_sha256: checksum, download_url: `/api/v1/workspaces/${input.workspaceId}/control/exports/${exportId}` };
    transaction.create(idemRef, { organisationId: input.principal.organisationId, operation: "control.export", requestHash: input.requestHash, result, createdAt: timestamp });
    return result;
  });
}

export async function getCloudControlExport(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  exportId: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "export.read");
  const db = getFirebaseDatabase();
  const root = rootPath(input.principal.organisationId, input.workspaceId);
  const exportRef = db.doc(`${root}/controlExports/${input.exportId}`);
  const [record, chunks] = await Promise.all([exportRef.get(), exportRef.collection("chunks").orderBy("index", "asc").get()]);
  if (!record.exists) throw new ResourceUnavailableError();
  const csvBody = chunks.docs.map((item) => String(item.data().body)).join("");
  if (createHash("sha256").update(csvBody).digest("hex") !== record.data()?.checksumSha256) throw new SafeDomainError(500, "EXPORT_INTEGRITY_FAILED", "The export integrity check failed", "Generate a new reviewed export");
  await db.collection("auditEvents").add(audit(input.principal, input.workspaceId, "control.export_downloaded", "control_export", input.exportId, input.correlationId, { version: Number(record.data()?.version) }));
  return { version: Number(record.data()?.version), csvBody, checksumSha256: String(record.data()?.checksumSha256) };
}

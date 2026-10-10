import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { getFirebaseDatabase } from "@fio/cloud/admin";
import {
  createCloudWorkspace,
  requireCloudWorkspace,
  listCloudEvidence,
  reviewCloudEvidence,
  cloudEvidenceDetail,
} from "@fio/cloud/repository";
import {
  createCloudUploadReservation,
  markCloudUploadStored,
  queueCloudFile,
  processCloudJob,
} from "@fio/cloud/ingestion";
import {
  startAssessment,
  decideAssessment,
  createCase,
  actOnCase,
} from "@fio/cloud/workflows";
import {
  createWorkflowExport,
  downloadExport,
  listExports,
} from "@fio/cloud/exports";
import { updatePilotLimits, usageSummary, pilotLimits } from "@fio/cloud/usage";
import {
  createCloudControlExport,
  decideCloudMatch,
  getCloudControlExport,
} from "@fio/cloud/control";
import { LocalPrivateStorage } from "@fio/storage";
import {
  backupWorkspace,
  purgeExpiredWorkspace,
  restoreWorkspace,
} from "@fio/cloud/maintenance";
import { listCloudAuditEvents } from "@fio/cloud/repository";
import { consumeRequestBudget } from "@fio/cloud/rate-limit";
import { screenUploadedBytes, validateUploadMetadata } from "@fio/ingestion";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import type { EvidenceType } from "@fio/contracts/ingestion";

if (
  !process.env.FIREBASE_PROJECT_ID?.startsWith("demo-") ||
  !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "")
)
  throw new Error(
    "Tests require an explicit demo project and loopback Firestore emulator",
  );
const db = getFirebaseDatabase();
const run = randomUUID().slice(0, 8);
const principal: AuthenticatedPrincipal = {
  userId: `lead_${run}`,
  providerSubject: "fixture",
  email: "fixture@example.invalid",
  displayName: "Fixture lead",
  organisationId: `test_${run}`,
  organisationName: "Generated test tenant",
  organisationRole: "admin",
};
const key = () => randomUUID();
const base = () => ({
  principal,
  idempotencyKey: key(),
  requestHash: key(),
  correlationId: key(),
});
const storage = new LocalPrivateStorage(`.local/firestore-test-storage/${run}`);
async function setup() {
  await db
    .doc(`users/${principal.userId}`)
    .set({ displayName: principal.displayName });
  await db
    .doc(`memberships/${principal.organisationId}_${principal.userId}`)
    .set({
      organisationId: principal.organisationId,
      userId: principal.userId,
      role: "admin",
      status: "active",
    });
}
async function workspace() {
  await setup();
  return (
    await createCloudWorkspace({
      ...base(),
      clientName: "Generated test",
      clientReference: key(),
      reportingPeriodEnd: "2024-09-28",
      retentionPolicyCode: "pilot_90_days",
      ownerUserId: principal.userId,
    })
  ).workspace_id;
}
async function upload(
  workspaceId: string,
  text: string,
  evidenceType: EvidenceType,
) {
  const bytes = Buffer.from(text);
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const metadata = validateUploadMetadata({
    evidenceType,
    fileName: `${evidenceType}.csv`,
    mimeType: "text/csv",
    sizeBytes: bytes.length,
    checksumSha256: checksum,
  });
  const input = { ...base(), workspaceId, metadata };
  const file = await createCloudUploadReservation(input);
  assert.deepEqual(await createCloudUploadReservation(input), file);
  screenUploadedBytes(bytes, metadata);
  const source = await db.doc(`sourceFiles/${file.file_id}`).get();
  await storage.put(source.data()!.storageKey, bytes);
  await markCloudUploadStored({
    principal,
    fileId: file.file_id,
    scannerVersion: "test-signature-only",
    correlationId: key(),
  });
  const queued = await queueCloudFile({
    ...base(),
    workspaceId,
    fileId: file.file_id,
  });
  return { file, jobId: queued.job.id as string };
}
after(async () => {
  await db.terminate();
});

test("Firestore: Apple upload → reviewed evidence → concurrent assessment → approval → immutable export", async () => {
  const id = await workspace();
  const uploaded = await upload(
    id,
    readFileSync("tests/datasets/public/apple-fy2024.csv", "utf8"),
    "financial_statements",
  );
  const job = await processCloudJob({
    ...base(),
    workspaceId: id,
    jobId: uploaded.jobId,
    readSource: (path) => storage.read(path),
  });
  assert.equal(job?.status, "completed");
  const evidence = await listCloudEvidence(principal, id);
  assert.equal(evidence.length, 2);
  assert.equal(evidence[0]!.sourceFileName, "financial_statements.csv");
  for (const item of evidence)
    await reviewCloudEvidence({
      ...base(),
      workspaceId: id,
      evidenceItemId: item.id,
      decision: "accepted",
      rationale: "Verified against published Apple annual financial figures",
      expectedVersion: 1,
    });
  const assessments = await Promise.all(
    Array.from({ length: 3 }, () => startAssessment(principal, id, key())),
  );
  assert.equal(new Set(assessments.map((a) => a.id)).size, 1);
  const assessment = assessments[0]!;
  assert.equal(assessment.ratios[0].displayValue, "23.97%");
  await assert.rejects(
    createWorkflowExport({
      principal,
      workspaceId: id,
      kind: "assessment",
      sourceId: assessment.id,
      idempotencyKey: key(),
      correlationId: key(),
    }),
    { code: "EXPORT_REVIEW_REQUIRED" },
  );
  await decideAssessment(
    principal,
    id,
    assessment.id,
    "submit",
    "Ready for review",
    key(),
  );
  await decideAssessment(
    principal,
    id,
    assessment.id,
    "approve",
    "Approved with linked published sources",
    key(),
  );
  const input = {
    principal,
    workspaceId: id,
    kind: "assessment" as const,
    sourceId: assessment.id,
    idempotencyKey: key(),
    correlationId: key(),
  };
  const versions = await Promise.all([
    createWorkflowExport(input),
    createWorkflowExport(input),
  ]);
  assert.equal(versions[0].id, versions[1].id);
  const downloaded = await downloadExport(principal, id, versions[0].id, key());
  assert.equal(
    createHash("sha256").update(downloaded.body).digest("hex"),
    downloaded.checksumSha256,
  );
  await startAssessment(principal, id, key());
  assert.equal(
    (await downloadExport(principal, id, versions[0].id, key())).body,
    downloaded.body,
  );
  assert.equal(
    (await requireCloudWorkspace(principal, id, "workspace.read"))
      .unreviewed_evidence_count,
    0,
  );
  const entries = await listExports(principal, id);
  assert.equal(entries.exports.length, 1);
  await db
    .doc(
      `organisations/${principal.organisationId}/workspaces/${id}/exports/${versions[0].id}`,
    )
    .update({ body: "tampered" });
  await assert.rejects(downloadExport(principal, id, versions[0].id, key()), {
    code: "EXPORT_INTEGRITY_FAILED",
  });
});

test("Firestore: cumulative quotas are atomic, failed requests do not consume usage and replay is free", async () => {
  const isolated = { ...principal, organisationId: `quota_${run}` };
  await db
    .doc(`memberships/${isolated.organisationId}_${isolated.userId}`)
    .set({ organisationId: isolated.organisationId, status: "active" });
  await updatePilotLimits(isolated, { ...pilotLimits, workspaces: 3 }, key());
  const input = () => ({
    ...base(),
    principal: isolated,
    clientName: "Quota test",
    clientReference: key(),
    reportingPeriodEnd: "2024-09-28",
    retentionPolicyCode: "pilot_90_days",
    ownerUserId: isolated.userId,
  });
  const requests = Array.from({ length: 8 }, input);
  const results = await Promise.allSettled(requests.map(createCloudWorkspace));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 3);
  assert.ok(
    results
      .filter((r) => r.status === "rejected")
      .every(
        (r) =>
          r.status === "rejected" && r.reason.code === "PLAN_LIMIT_REACHED",
      ),
  );
  const succeeded = results.findIndex((r) => r.status === "fulfilled");
  await createCloudWorkspace(requests[succeeded]!);
  const usage = await usageSummary(isolated);
  assert.equal(usage.used.workspaces, 3);
  assert.equal(usage.events.length, 3);
  await assert.rejects(
    updatePilotLimits(isolated, { ...pilotLimits, workspaces: 2 }, key()),
    { code: "LIMIT_BELOW_USAGE" },
  );
  await assert.rejects(
    updatePilotLimits(
      { ...isolated, organisationRole: "reviewer" },
      pilotLimits,
      key(),
    ),
    { code: "ACCESS_DENIED" },
  );
});

test("Firestore: tenant and workspace role isolation protects exports, approvals and decisions", async () => {
  const id = await workspace();
  await assert.rejects(
    listExports({ ...principal, organisationId: "foreign_tenant" }, id),
    { code: "RESOURCE_NOT_FOUND" },
  );
  await db
    .doc(`workspaceMemberships/${id}_${principal.userId}`)
    .update({ role: "auditor" });
  await assert.rejects(
    createWorkflowExport({
      principal,
      workspaceId: id,
      sourceId: "unknown",
      kind: "assessment",
      idempotencyKey: key(),
      correlationId: key(),
    }),
    { code: "ACCESS_DENIED" },
  );
  await assert.rejects(startAssessment(principal, id, key()), {
    code: "ACCESS_DENIED",
  });
  await db
    .doc(`workspaceMemberships/${id}_${principal.userId}`)
    .update({ status: "disabled" });
  await assert.rejects(listExports(principal, id), {
    code: "RESOURCE_NOT_FOUND",
  });
});

test("Firestore: investigation gaps, closure, exports and reopen preserve previous versions", async () => {
  const id = await workspace();
  const record = await createCase({
    principal,
    workspaceId: id,
    title: "Generated source investigation",
    severity: "high",
    correlationId: key(),
  });
  const act = (action: Parameters<typeof actOnCase>[0]["action"], extra = {}) =>
    actOnCase({
      principal,
      workspaceId: id,
      caseId: record.id,
      action,
      correlationId: key(),
      ...extra,
    });
  await act("triage");
  const required = await act("require_evidence", {
    description: "Bank confirmation required",
  });
  await act("begin_analysis");
  await assert.rejects(act("request_approval"), {
    code: "CASE_EVIDENCE_GAPS_OPEN",
  });
  await act("waive_gap", {
    gapId: required.gaps[0]!.id,
    rationale: "Synthetic drill waiver approved by workspace lead",
  });
  await act("draft_narrative");
  await act("request_approval");
  await act("close", {
    outcome: "Reviewed",
    rationale: "Synthetic test closure with waiver recorded",
  });
  await assert.rejects(
    act("require_evidence", { description: "Should fail" }),
    { code: "CASE_CLOSED" },
  );
  const pack = await createWorkflowExport({
    principal,
    workspaceId: id,
    kind: "investigation",
    sourceId: record.id,
    idempotencyKey: key(),
    correlationId: key(),
  });
  const before = await downloadExport(principal, id, pack.id, key());
  await act("reopen");
  assert.equal(
    (await downloadExport(principal, id, pack.id, key())).body,
    before.body,
  );
  await assert.rejects(
    createWorkflowExport({
      principal,
      workspaceId: id,
      kind: "investigation",
      sourceId: record.id,
      idempotencyKey: key(),
      correlationId: key(),
    }),
    { code: "EXPORT_REVIEW_REQUIRED" },
  );
});

test("Firestore: public-derived Control ingestion, repeat processing, decisions and export roundtrip", async () => {
  const id = await workspace();
  const lines = readFileSync(
    "tests/datasets/public/uci-retail-ledger.csv",
    "utf8",
  )
    .trim()
    .split(/\r?\n/)
    .slice(0, 101);
  const ledgerText = lines.join("\n");
  const bankText = ledgerText.replaceAll(
    "UCI anonymous retailer",
    "Generated bank counterpart",
  );
  for (const [text, type] of [
    [ledgerText, "general_ledger"],
    [bankText, "bank_transactions"],
  ] as const) {
    const uploaded = await upload(id, text, type);
    const input = {
      ...base(),
      workspaceId: id,
      jobId: uploaded.jobId,
      readSource: (path: string) => storage.read(path),
    };
    assert.equal((await processCloudJob(input))?.status, "completed");
    assert.equal((await processCloudJob(input))?.replay, true);
  }
  const root = `organisations/${principal.organisationId}/workspaces/${id}`;
  const proposals = await db.collection(`${root}/matchProposals`).get();
  assert.equal(proposals.size, 100);
  await assert.rejects(
    createCloudControlExport({ ...base(), workspaceId: id }),
    { code: "CONTROL_REVIEW_INCOMPLETE" },
  );
  for (const proposal of proposals.docs)
    await decideCloudMatch({
      ...base(),
      workspaceId: id,
      proposalId: proposal.id,
      decision: "accepted",
      rationale: "Verified generated paired counterpart",
      expectedVersion: 1,
    });
  const pack = await createCloudControlExport({ ...base(), workspaceId: id });
  const exported = await getCloudControlExport({
    principal,
    workspaceId: id,
    exportId: pack.id,
    correlationId: key(),
  });
  assert.equal(
    createHash("sha256").update(exported.csvBody).digest("hex"),
    exported.checksumSha256,
  );
  assert.equal(exported.csvBody.trim().split(/\r?\n/).length, 201);
  assert.equal((await db.collection(`${root}/evidenceItems`).get()).size, 200);
  const first = (await listCloudEvidence(principal, id))[0]!;
  assert.equal(
    (
      await cloudEvidenceDetail(principal, id, first.id)
    ).item.sourceFileName.endsWith(".csv"),
    true,
  );
});

test("Firestore: encrypted backup, legal hold, retention deletion, restore and corruption denial", async () => {
  const id = await workspace();
  const root = `organisations/${principal.organisationId}/workspaces/${id}`;
  const uploaded = await upload(
    id,
    "field,value,currency\nRevenue,10000,GBP\nNet profit,500,GBP",
    "financial_statements",
  );
  await processCloudJob({
    ...base(),
    workspaceId: id,
    jobId: uploaded.jobId,
    readSource: (p) => storage.read(p),
  });
  const evidence = await listCloudEvidence(principal, id);
  const secret = Buffer.alloc(32, 9);
  await assert.rejects(backupWorkspace(principal, id, storage, secret), {
    code: "MAINTENANCE_REQUIRED",
  });
  process.env.FIO_MAINTENANCE_MODE = "offline";
  try {
    const archive = await backupWorkspace(principal, id, storage, secret);
    assert.equal(archive.includes(Buffer.from("Revenue")), false);
    await assert.rejects(purgeExpiredWorkspace(principal, id, storage, key()), {
      code: "RETENTION_NOT_ELIGIBLE",
    });
    await db.doc(root).update({
      status: "archived",
      legalHold: true,
      retentionExpiresAt: "2020-01-01T00:00:00.000Z",
    });
    await assert.rejects(purgeExpiredWorkspace(principal, id, storage, key()), {
      code: "RETENTION_NOT_ELIGIBLE",
    });
    await db.doc(root).update({ legalHold: false });
    const source = await db.doc(`sourceFiles/${uploaded.file.file_id}`).get();
    const originalBytes = await storage.read(source.data()!.storageKey);
    const result = await purgeExpiredWorkspace(principal, id, storage, key());
    assert.ok(result.documentsRemoved > 5);
    assert.equal((await db.collection(`${root}/evidenceItems`).get()).size, 0);
    await assert.rejects(storage.read(source.data()!.storageKey));
    await assert.rejects(
      requireCloudWorkspace(principal, id, "workspace.read"),
      { code: "RESOURCE_NOT_FOUND" },
    );
    const corrupt = Buffer.from(archive);
    corrupt[corrupt.length - 1] = corrupt[corrupt.length - 1]! ^ 1;
    await assert.rejects(
      restoreWorkspace(principal, id, storage, secret, corrupt, key()),
    );
    await assert.rejects(
      restoreWorkspace(
        { ...principal, organisationId: "different" },
        id,
        storage,
        secret,
        archive,
        key(),
      ),
    );
    const restored = await restoreWorkspace(
      principal,
      id,
      storage,
      secret,
      archive,
      key(),
    );
    assert.equal(restored.restoredFiles, 1);
    assert.deepEqual(await listCloudEvidence(principal, id), evidence);
    assert.deepEqual(
      await storage.read(source.data()!.storageKey),
      originalBytes,
    );
    await assert.rejects(
      restoreWorkspace(principal, id, storage, secret, archive, key()),
    );
    const history = await listCloudAuditEvents(principal, id);
    assert.ok(
      history.events.some(
        (event) => event.action === "workspace.retention_deleted",
      ),
    );
    assert.ok(
      history.events.some((event) => event.action === "workspace.restored"),
    );
  } finally {
    delete process.env.FIO_MAINTENANCE_MODE;
  }
});

test("Firestore: audit pagination is stable for tied timestamps and refuses foreign cursors", async () => {
  const id = await workspace();
  const batch = db.batch();
  for (let i = 0; i < 205; i++)
    batch.create(db.collection("auditEvents").doc(), {
      organisationId: principal.organisationId,
      workspaceId: id,
      actorUserId: principal.userId,
      action: "test.generated",
      subjectType: "test",
      subjectId: String(i),
      safeMetadata: {},
      occurredAt: "2030-01-01T00:00:00.000Z",
    });
  await batch.commit();
  const first = await listCloudAuditEvents(principal, id);
  assert.equal(first.events.length, 100);
  assert.ok(first.nextCursor);
  const second = await listCloudAuditEvents(principal, id, first.nextCursor!);
  const third = await listCloudAuditEvents(principal, id, second.nextCursor!);
  const events = [...first.events, ...second.events, ...third.events];
  assert.equal(new Set(events.map((event) => event.id)).size, 206);
  assert.equal(third.nextCursor, null);
  const other = await workspace();
  await assert.rejects(
    listCloudAuditEvents(principal, other, first.nextCursor!),
    { code: "RESOURCE_NOT_FOUND" },
  );
});

test("Firestore: direct anonymous SDK/REST data access is denied by deployed emulator rules", async () => {
  const url = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/organisations`;
  const response = await fetch(url);
  assert.equal(response.status, 403);
});

test("Firestore: concurrent Control imports serialize safely and review cannot race a running job", async () => {
  const id = await workspace();
  const root = `organisations/${principal.organisationId}/workspaces/${id}`;
  const text =
    "date,reference,counterparty,amount,currency\n2024-01-01,TEST001,Synthetic,100.00,GBP";
  const first = await upload(id, text, "general_ledger");
  const second = await upload(
    id,
    text.replace("Synthetic", "Generated bank"),
    "bank_transactions",
  );
  const input = (jobId: string) => ({
    ...base(),
    workspaceId: id,
    jobId,
    readSource: (p: string) => storage.read(p),
  });
  const jobs = [input(first.jobId), input(second.jobId)];
  const concurrent = await Promise.allSettled(jobs.map(processCloudJob));
  for (let i = 0; i < concurrent.length; i++) {
    const outcome = concurrent[i]!;
    if (outcome.status === "rejected") {
      assert.equal(outcome.reason.code, "WORKSPACE_PROCESSING");
      await processCloudJob(jobs[i]!);
    }
  }
  assert.equal((await db.collection(`${root}/matchProposals`).get()).size, 1);
  const evidence = (await listCloudEvidence(principal, id))[0]!;
  await db.doc(root).update({ processingLock: "synthetic-running-job" });
  await assert.rejects(
    reviewCloudEvidence({
      ...base(),
      workspaceId: id,
      evidenceItemId: evidence.id,
      expectedVersion: 1,
      decision: "accepted",
      rationale: "Must block while job is running",
    }),
    { code: "WORKSPACE_PROCESSING" },
  );
  await db.doc(root).update({ processingLock: null });
  const item = await db.doc(`${root}/evidenceItems/${evidence.id}`).get();
  const source = db.doc(`sourceFiles/${item.data()!.sourceFileId}`);
  await source.update({ status: "processing" });
  await assert.rejects(
    reviewCloudEvidence({
      ...base(),
      workspaceId: id,
      evidenceItemId: evidence.id,
      expectedVersion: 1,
      decision: "accepted",
      rationale: "Must block until the source has finished processing",
    }),
    { code: "SOURCE_PROCESSING_INCOMPLETE" },
  );
  assert.equal(
    (await db.doc(`${root}/evidenceItems/${evidence.id}`).get()).data()!
      .reviewStatus,
    "unreviewed",
  );
  await source.update({ status: "completed" });
  await reviewCloudEvidence({
    ...base(),
    workspaceId: id,
    evidenceItemId: evidence.id,
    expectedVersion: 1,
    decision: "accepted",
    rationale: "Completed source verified",
  });
});

test("Firestore: corrupted stored sources cannot create financial or Control evidence", async () => {
  for (const evidenceType of [
    "financial_statements",
    "general_ledger",
  ] as const) {
    const id = await workspace();
    const text =
      evidenceType === "financial_statements"
        ? readFileSync("tests/datasets/public/apple-fy2024.csv", "utf8")
        : "date,reference,counterparty,amount,currency\n2024-01-01,TEST001,Synthetic,100.00,GBP";
    const uploaded = await upload(id, text, evidenceType);
    const result = await processCloudJob({
      ...base(),
      workspaceId: id,
      jobId: uploaded.jobId,
      readSource: async () => Buffer.from(text + "\ncorrupted source"),
    });
    assert.equal(result?.status, "needs_input");
    const job = await db.doc(`processingJobs/${uploaded.jobId}`).get();
    assert.equal(job.data()!.safeErrorCode, "SOURCE_INTEGRITY_FAILED");
    assert.equal((await listCloudEvidence(principal, id)).length, 0);
    const root = `organisations/${principal.organisationId}/workspaces/${id}`;
    assert.equal(
      (await db.collection(`${root}/controlTransactions`).get()).size,
      0,
    );
    assert.equal(
      (await db.doc(root).get()).data()!.processingLock ?? null,
      null,
    );
  }
});

test("Firestore: heavy-operation request budgets reject excess traffic without changing usage", async () => {
  const actor = { ...principal, userId: `limiter_${run}` };
  for (let i = 0; i < 30; i++) await consumeRequestBudget(actor, "export");
  await assert.rejects(consumeRequestBudget(actor, "export"), {
    code: "RATE_LIMITED",
  });
  await consumeRequestBudget(
    { ...actor, organisationId: "isolated_limiter_tenant" },
    "export",
  );
});

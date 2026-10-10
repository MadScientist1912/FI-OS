import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import { SafeDomainError } from "@fio/contracts/errors";
import { ResourceUnavailableError } from "@fio/permissions";
import { getFirebaseDatabase } from "./admin";
import { requireCloudWorkspace } from "./repository";
import { reserveUsage } from "./usage";
import { consumeRequestBudget } from "./rate-limit";

export type ExportKind = "assessment" | "investigation";
const rootPath = (principal: AuthenticatedPrincipal, workspaceId: string) =>
  `organisations/${principal.organisationId}/workspaces/${workspaceId}`;

export async function createWorkflowExport(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  kind: ExportKind;
  sourceId: string;
  idempotencyKey: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(
    input.principal,
    input.workspaceId,
    "export.create",
  );
  await consumeRequestBudget(input.principal, "export");
  const db = getFirebaseDatabase();
  const root = rootPath(input.principal, input.workspaceId);
  const requestHash = createHash("sha256")
    .update(JSON.stringify([input.workspaceId, input.kind, input.sourceId]))
    .digest("hex");
  const exportId = `exp_${randomUUID().replaceAll("-", "")}`;
  const timestamp = new Date().toISOString();
  return db.runTransaction(async (tx) => {
    const idemRef = db.doc(
      `idempotency/${input.principal.organisationId}_${input.idempotencyKey}`,
    );
    const [workspace, source, idem] = await Promise.all([
      tx.get(db.doc(root)),
      tx.get(
        db.doc(
          `${root}/${input.kind === "assessment" ? "assessments" : "cases"}/${input.sourceId}`,
        ),
      ),
      tx.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== requestHash)
        throw new SafeDomainError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "The key belongs to a different export request",
          "Use a new key",
        );
      return idem.data()!.result;
    }
    if (
      !workspace.exists ||
      !source.exists ||
      ["deleted", "deleting"].includes(workspace.data()?.status)
    )
      throw new ResourceUnavailableError();
    const row = source.data()!;
    const expected = input.kind === "assessment" ? "approved" : "closed";
    if (row.status !== expected)
      throw new SafeDomainError(
        409,
        "EXPORT_REVIEW_REQUIRED",
        `The ${input.kind} must be ${expected} before export`,
        "Complete the authorised review first",
      );
    const version = Number(workspace.data()?.nextExportVersion ?? 1);
    const payload = {
      schemaVersion: "fio-pack/v1",
      kind: input.kind,
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      sourceId: input.sourceId,
      version,
      generatedAt: timestamp,
      generatedBy: input.principal.userId,
      snapshot: row,
    };
    const body = JSON.stringify(payload, null, 2);
    if (Buffer.byteLength(body) > 750_000)
      throw new SafeDomainError(
        409,
        "EXPORT_SIZE_LIMIT",
        "The reviewed pack exceeds the pilot size limit",
        "Contact the workspace lead",
      );
    const checksumSha256 = createHash("sha256").update(body).digest("hex");
    const result = {
      id: exportId,
      kind: input.kind,
      version,
      checksumSha256,
      createdAt: timestamp,
      sourceId: input.sourceId,
      downloadUrl: `/api/v1/workspaces/${input.workspaceId}/exports/${exportId}`,
    };
    await reserveUsage(
      tx,
      input.principal,
      { exports: 1 },
      "export.create",
      exportId,
    );
    tx.create(db.doc(`${root}/exports/${exportId}`), {
      ...result,
      body,
      createdBy: input.principal.userId,
    });
    tx.update(db.doc(root), { nextExportVersion: version + 1 });
    tx.create(idemRef, {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      requestHash,
      result,
      createdAt: timestamp,
    });
    tx.create(db.collection("auditEvents").doc(), {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      actorUserId: input.principal.userId,
      action: "export.created",
      subjectType: "export",
      subjectId: exportId,
      correlationId: input.correlationId,
      safeMetadata: {
        kind: input.kind,
        version,
        checksumSha256,
        sourceId: input.sourceId,
      },
      occurredAt: timestamp,
    });
    return result;
  });
}

export async function listExports(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
) {
  await requireCloudWorkspace(principal, workspaceId, "export.read");
  const db = getFirebaseDatabase();
  const root = rootPath(principal, workspaceId);
  const [packs, controls, assessments, cases] = await Promise.all([
    db
      .collection(`${root}/exports`)
      .orderBy("createdAt", "desc")
      .limit(100)
      .get(),
    db
      .collection(`${root}/controlExports`)
      .orderBy("createdAt", "desc")
      .limit(100)
      .get(),
    db
      .collection(`${root}/assessments`)
      .where("status", "==", "approved")
      .limit(100)
      .get(),
    db
      .collection(`${root}/cases`)
      .where("status", "==", "closed")
      .limit(100)
      .get(),
  ]);
  const exports = [
    ...packs.docs.map((doc) => {
      const r = doc.data();
      return {
        id: doc.id,
        kind: r.kind as string,
        version: Number(r.version),
        checksumSha256: String(r.checksumSha256),
        createdAt: String(r.createdAt),
        downloadUrl: String(r.downloadUrl),
      };
    }),
    ...controls.docs.map((doc) => {
      const r = doc.data();
      return {
        id: doc.id,
        kind: "control",
        version: Number(r.version),
        checksumSha256: String(r.checksumSha256),
        createdAt: String(r.createdAt),
        downloadUrl: `/api/v1/workspaces/${workspaceId}/control/exports/${doc.id}`,
      };
    }),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    exports,
    limitPerKind: 100,
    candidates: [
      ...assessments.docs.map((doc) => ({
        id: doc.id,
        kind: "assessment",
        label: `Approved assessment v${doc.data().version}`,
      })),
      ...cases.docs.map((doc) => ({
        id: doc.id,
        kind: "investigation",
        label: String(doc.data().title),
      })),
    ],
  };
}

export async function downloadExport(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  exportId: string,
  correlationId: string,
) {
  await requireCloudWorkspace(principal, workspaceId, "export.read");
  const db = getFirebaseDatabase();
  const snapshot = await db
    .doc(`${rootPath(principal, workspaceId)}/exports/${exportId}`)
    .get();
  if (!snapshot.exists) throw new ResourceUnavailableError();
  const row = snapshot.data()!;
  const body = String(row.body);
  if (createHash("sha256").update(body).digest("hex") !== row.checksumSha256)
    throw new SafeDomainError(
      500,
      "EXPORT_INTEGRITY_FAILED",
      "The stored export failed its integrity check",
      "Contact the workspace lead with the correlation ID",
    );
  await db
    .collection("auditEvents")
    .add({
      organisationId: principal.organisationId,
      workspaceId,
      actorUserId: principal.userId,
      action: "export.downloaded",
      subjectType: "export",
      subjectId: exportId,
      correlationId,
      safeMetadata: { version: row.version },
      occurredAt: new Date().toISOString(),
    });
  return {
    body,
    checksumSha256: String(row.checksumSha256),
    version: Number(row.version),
  };
}

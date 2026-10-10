import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import type { PrivateStorageAdapter } from "@fio/storage";
import { SafeDomainError } from "@fio/contracts/errors";
import {
  requireOrganisationAction,
  ResourceUnavailableError,
} from "@fio/permissions";
import { getFirebaseDatabase } from "./admin";

type SavedDocument = { path: string; data: FirebaseFirestore.DocumentData };
type Snapshot = {
  format: "fio-offline-backup/v1";
  projectId: string;
  organisationId: string;
  workspaceId: string;
  createdAt: string;
  documents: SavedDocument[];
  files: Array<{ key: string; body: string; checksum: string }>;
};
const topCollections = [
  "sourceFiles",
  "processingJobs",
  "sourceFileChecksums",
  "workspaceMemberships",
  "workspaceReferences",
];
function gate(principal: AuthenticatedPrincipal, workspaceId: string) {
  requireOrganisationAction(principal, "organisation.manage");
  if (process.env.FIO_MAINTENANCE_MODE !== "offline")
    throw new SafeDomainError(
      503,
      "MAINTENANCE_REQUIRED",
      "This operation requires the application and workers to be stopped",
      "Use the offline maintenance runbook",
    );
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId))
    throw new TypeError("Invalid workspace ID");
  return `organisations/${principal.organisationId}/workspaces/${workspaceId}`;
}
async function collect(
  ref: FirebaseFirestore.DocumentReference,
  result: SavedDocument[],
) {
  const document = await ref.get();
  if (document.exists) result.push({ path: ref.path, data: document.data()! });
  if (result.length > 15000)
    throw new Error("Offline pilot backup document limit exceeded");
  for (const collection of await ref.listCollections()) {
    for (const child of (await collection.get()).docs)
      await collect(child.ref, result);
  }
}
async function workspaceDocuments(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  root: string,
) {
  const db = getFirebaseDatabase();
  const documents: SavedDocument[] = [];
  await collect(db.doc(root), documents);
  for (const name of topCollections) {
    const found = await db
      .collection(name)
      .where("organisationId", "==", principal.organisationId)
      .where("workspaceId", "==", workspaceId)
      .get();
    for (const doc of found.docs) await collect(doc.ref, documents);
  }
  return documents;
}
function backupKey(key: Uint8Array) {
  if (key.length !== 32)
    throw new TypeError("Backup encryption requires a 32-byte key");
  return key;
}

export async function backupWorkspace(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  storage: PrivateStorageAdapter,
  key: Uint8Array,
) {
  const root = gate(principal, workspaceId);
  const db = getFirebaseDatabase();
  const workspace = await db.doc(root).get();
  if (!workspace.exists) throw new ResourceUnavailableError();
  if (
    workspace.data()?.processingLock ||
    ["deleting", "deleted"].includes(workspace.data()?.status)
  )
    throw new Error("Workspace cannot be backed up in its current state");
  const documents = await workspaceDocuments(principal, workspaceId, root);
  const files: Snapshot["files"] = [];
  let bytes = 0;
  for (const doc of documents.filter((item) =>
    item.path.startsWith("sourceFiles/"),
  )) {
    if (["awaiting_upload", "failed", "deleted"].includes(doc.data.status))
      continue;
    const content = await storage.read(String(doc.data.storageKey));
    bytes += content.byteLength;
    if (bytes > 50_000_000)
      throw new Error(
        "Offline pilot backup exceeds 50 MB of source bytes; use managed backups",
      );
    const checksum = createHash("sha256").update(content).digest("hex");
    if (checksum !== doc.data.checksumSha256)
      throw new Error("Source integrity verification failed");
    files.push({
      key: doc.data.storageKey,
      body: Buffer.from(content).toString("base64"),
      checksum,
    });
  }
  const snapshot: Snapshot = {
    format: "fio-offline-backup/v1",
    projectId: process.env.FIREBASE_PROJECT_ID!,
    organisationId: principal.organisationId,
    workspaceId,
    createdAt: new Date().toISOString(),
    documents,
    files,
  };
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", backupKey(key), nonce);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(snapshot), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([
    Buffer.from("FIOB1"),
    nonce,
    cipher.getAuthTag(),
    encrypted,
  ]);
}

export async function purgeExpiredWorkspace(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  storage: PrivateStorageAdapter,
  correlationId: string,
) {
  const root = gate(principal, workspaceId);
  const db = getFirebaseDatabase();
  const ref = db.doc(root);
  await db.runTransaction(async (tx) => {
    const record = await tx.get(ref);
    const row = record.data();
    if (!record.exists || row?.organisationId !== principal.organisationId)
      throw new ResourceUnavailableError();
    if (row.status === "deleted") return;
    if (
      row.status !== "deleting" &&
      (row.status !== "archived" ||
        !Number.isFinite(Date.parse(row.retentionExpiresAt)) ||
        Date.parse(row.retentionExpiresAt) > Date.now() ||
        row.legalHold === true ||
        row.processingLock ||
        Number(row.counters?.openProcessingJobs ?? 0) !== 0)
    )
      throw new SafeDomainError(
        409,
        "RETENTION_NOT_ELIGIBLE",
        "The workspace is not eligible for deletion",
        "Check archive state, explicit retention expiry, legal hold and unfinished jobs",
      );
    tx.update(ref, {
      status: "deleting",
      deletionStartedAt: new Date().toISOString(),
    });
  });
  const documents = await workspaceDocuments(principal, workspaceId, root);
  for (const doc of documents.filter((item) =>
    item.path.startsWith("sourceFiles/"),
  ))
    await storage.delete(String(doc.data.storageKey));
  // Source bytes are removed first. A failure leaves a deny-by-default tombstone
  // and can be resumed in maintenance; no partial deletion is reported complete.
  for (const doc of documents.filter((item) => item.path !== root).reverse())
    await db.doc(doc.path).delete();
  await ref.set({
    organisationId: principal.organisationId,
    status: "deleted",
    deletedAt: new Date().toISOString(),
  });
  await db
    .collection("auditEvents")
    .add({
      organisationId: principal.organisationId,
      workspaceId,
      actorUserId: principal.userId,
      action: "workspace.retention_deleted",
      subjectType: "workspace",
      subjectId: workspaceId,
      correlationId,
      safeMetadata: { documentsRemoved: documents.length - 1 },
      occurredAt: new Date().toISOString(),
    });
  return { documentsRemoved: documents.length - 1 };
}

export async function restoreWorkspace(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  storage: PrivateStorageAdapter,
  key: Uint8Array,
  encrypted: Uint8Array,
  correlationId: string,
) {
  const root = gate(principal, workspaceId);
  const db = getFirebaseDatabase();
  const buffer = Buffer.from(encrypted);
  if (buffer.subarray(0, 5).toString() !== "FIOB1" || buffer.length < 34)
    throw new Error("Backup format is invalid");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    backupKey(key),
    buffer.subarray(5, 17),
  );
  decipher.setAuthTag(buffer.subarray(17, 33));
  const snapshot = JSON.parse(
    Buffer.concat([
      decipher.update(buffer.subarray(33)),
      decipher.final(),
    ]).toString("utf8"),
  ) as Snapshot;
  if (
    snapshot.format !== "fio-offline-backup/v1" ||
    snapshot.projectId !== process.env.FIREBASE_PROJECT_ID ||
    snapshot.organisationId !== principal.organisationId ||
    snapshot.workspaceId !== workspaceId
  )
    throw new Error("Backup scope does not match the requested target");
  for (const doc of snapshot.documents) {
    const validChild = doc.path === root || doc.path.startsWith(`${root}/`);
    const validTop =
      topCollections.some((collection) =>
        doc.path.startsWith(`${collection}/`),
      ) &&
      doc.data.organisationId === principal.organisationId &&
      doc.data.workspaceId === workspaceId;
    if (!validChild && !validTop)
      throw new Error("Backup contains an out-of-scope document");
  }
  for (const file of snapshot.files) {
    if (
      !file.key.startsWith(`${principal.organisationId}/${workspaceId}/`) ||
      createHash("sha256")
        .update(Buffer.from(file.body, "base64"))
        .digest("hex") !== file.checksum
    )
      throw new Error("Backup source integrity failed");
  }
  const existing = await db.doc(root).get();
  if (existing.exists && existing.data()?.status !== "deleted")
    throw new Error(
      "Restore requires a missing or completely deleted workspace",
    );
  // Keep the workspace inaccessible until the final root document is restored.
  await db
    .doc(root)
    .set({
      organisationId: principal.organisationId,
      status: "deleting",
      operation: "restore",
    });
  for (const file of snapshot.files)
    await storage.put(file.key, Buffer.from(file.body, "base64"));
  for (const doc of snapshot.documents.filter((item) => item.path !== root))
    await db.doc(doc.path).create(doc.data);
  const workspace = snapshot.documents.find((item) => item.path === root);
  if (!workspace) throw new Error("Backup root is missing");
  await db.doc(root).set(workspace.data);
  await db
    .collection("auditEvents")
    .add({
      organisationId: principal.organisationId,
      workspaceId,
      actorUserId: principal.userId,
      action: "workspace.restored",
      subjectType: "workspace",
      subjectId: workspaceId,
      correlationId,
      safeMetadata: {
        backupCreatedAt: snapshot.createdAt,
        restoredDocuments: snapshot.documents.length,
      },
      occurredAt: new Date().toISOString(),
    });
  return {
    restoredDocuments: snapshot.documents.length,
    restoredFiles: snapshot.files.length,
  };
}

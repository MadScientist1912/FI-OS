import "server-only";

import { createHash, randomUUID } from "node:crypto";
import type {
  AuthenticatedPrincipal,
  OrganisationRole,
  WorkspaceAccess,
  WorkspaceRole,
} from "@fio/contracts/identity";
import type {
  AuditEventSummary,
  EvidenceDecision,
  EvidenceItemSummary,
  EvidenceReviewSummary,
} from "@fio/contracts/evidence";
import { SafeDomainError } from "@fio/contracts/errors";
import {
  requireWorkspaceAction,
  ResourceUnavailableError,
  type WorkspaceAction,
} from "@fio/permissions";
import { getFirebaseDatabase } from "./admin";
import { moneyMinor } from "@fio/control/rules";
import { reserveUsage } from "./usage";
import { FieldPath, FieldValue } from "firebase-admin/firestore";

export type CloudWorkspaceRecord = {
  id: string;
  organisation_id: string;
  client_name: string;
  client_reference: string;
  reporting_period_end: string;
  retention_policy_code: string;
  status: "draft" | "active" | "archived";
  owner_user_id: string;
  owner_display_name: string;
  workspace_role: WorkspaceRole;
  version: number;
  source_file_count: number;
  open_processing_job_count: number;
  evidence_item_count: number;
  unreviewed_evidence_count: number;
  latest_processing_status: string | null;
};

function now() {
  return new Date().toISOString();
}

export async function findCloudWorkspaceAccess(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
): Promise<WorkspaceAccess | null> {
  const snapshot = await getFirebaseDatabase()
    .collection("workspaceMemberships")
    .doc(`${workspaceId}_${principal.userId}`)
    .get();
  const row = snapshot.data();
  if (!snapshot.exists || row?.organisationId !== principal.organisationId)
    return null;
  return {
    organisationId: String(row.organisationId),
    workspaceId: String(row.workspaceId),
    userId: String(row.userId),
    role: row.role as WorkspaceRole,
    status: row.status === "active" ? "active" : "disabled",
  };
}

export async function requireCloudWorkspace(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  action: WorkspaceAction,
): Promise<CloudWorkspaceRecord> {
  const db = getFirebaseDatabase();
  const [workspaceSnapshot, access] = await Promise.all([
    db
      .doc(
        `organisations/${principal.organisationId}/workspaces/${workspaceId}`,
      )
      .get(),
    findCloudWorkspaceAccess(principal, workspaceId),
  ]);
  const row = workspaceSnapshot.data();
  requireWorkspaceAction(
    principal,
    access,
    typeof row?.organisationId === "string" ? row.organisationId : "",
    action,
  );
  if (!row || !access || ["deleting", "deleted"].includes(row.status))
    throw new ResourceUnavailableError();
  const owner = await db.collection("users").doc(String(row.ownerUserId)).get();
  return workspaceRecord(
    workspaceId,
    row,
    access.role,
    owner.data()?.displayName,
  );
}

export async function listCloudWorkspaces(principal: AuthenticatedPrincipal) {
  const db = getFirebaseDatabase();
  const accessQuery = await db
    .collection("workspaceMemberships")
    .where("organisationId", "==", principal.organisationId)
    .where("userId", "==", principal.userId)
    .where("status", "==", "active")
    .get();
  const accessRows = accessQuery.docs.map((doc) => doc.data());
  if (accessRows.length === 0) return [];
  const refs = accessRows.map((row) =>
    db.doc(
      `organisations/${principal.organisationId}/workspaces/${row.workspaceId}`,
    ),
  );
  const snapshots = await db.getAll(...refs);
  return snapshots
    .filter(
      (snapshot) =>
        snapshot.exists &&
        !["deleting", "deleted"].includes(snapshot.data()?.status),
    )
    .map((snapshot) => {
      const row = snapshot.data()!;
      const access = accessRows.find(
        (item) => item.workspaceId === snapshot.id,
      )!;
      return workspaceRecord(snapshot.id, row, access.role as WorkspaceRole);
    })
    .sort((a, b) => a.client_name.localeCompare(b.client_name));
}

function workspaceRecord(
  id: string,
  row: FirebaseFirestore.DocumentData,
  workspaceRole: WorkspaceRole,
  ownerName?: unknown,
): CloudWorkspaceRecord {
  const counters = (row.counters ?? {}) as Record<string, number>;
  return {
    id,
    organisation_id: String(row.organisationId),
    client_name: String(row.clientName),
    client_reference: String(row.clientReference),
    reporting_period_end: String(row.reportingPeriodEnd),
    retention_policy_code: String(row.retentionPolicyCode),
    status: row.status as CloudWorkspaceRecord["status"],
    owner_user_id: String(row.ownerUserId),
    owner_display_name:
      typeof ownerName === "string" ? ownerName : "Workspace owner",
    workspace_role: workspaceRole,
    version: Number(row.version ?? 1),
    source_file_count: Number(counters.sourceFiles ?? 0),
    open_processing_job_count: Number(counters.openProcessingJobs ?? 0),
    evidence_item_count: Number(counters.evidenceItems ?? 0),
    unreviewed_evidence_count: Number(counters.unreviewedEvidence ?? 0),
    latest_processing_status:
      typeof row.latestProcessingStatus === "string"
        ? row.latestProcessingStatus
        : null,
  };
}

export async function createCloudWorkspace(input: {
  principal: AuthenticatedPrincipal;
  clientName: string;
  clientReference: string;
  reportingPeriodEnd: string;
  retentionPolicyCode: string;
  ownerUserId: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  const db = getFirebaseDatabase();
  const workspaceId = `wsp_${randomUUID().replaceAll("-", "")}`;
  const referenceId = createHash("sha256")
    .update(
      `${input.principal.organisationId}:${input.clientReference.toLowerCase()}`,
    )
    .digest("hex");
  return db.runTransaction(async (transaction) => {
    const idemRef = db
      .collection("idempotency")
      .doc(`${input.principal.organisationId}_${input.idempotencyKey}`);
    const ownerRef = db
      .collection("memberships")
      .doc(`${input.principal.organisationId}_${input.ownerUserId}`);
    const referenceRef = db.collection("workspaceReferences").doc(referenceId);
    const [idem, owner, reference] = await Promise.all([
      transaction.get(idemRef),
      transaction.get(ownerRef),
      transaction.get(referenceRef),
    ]);
    if (idem.exists) {
      const data = idem.data()!;
      if (data.requestHash !== input.requestHash) {
        throw new SafeDomainError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This idempotency key was already used for another request",
          "Send the changed request with a new idempotency key",
        );
      }
      return data.result as {
        workspace_id: string;
        status: "draft";
        next_action: "upload_evidence";
      };
    }
    if (
      !owner.exists ||
      owner.data()?.organisationId !== input.principal.organisationId ||
      owner.data()?.status !== "active"
    ) {
      throw new SafeDomainError(
        400,
        "OWNER_UNAVAILABLE",
        "The selected workspace owner is unavailable",
        "Choose an active organisation member",
      );
    }
    if (reference.exists) {
      throw new SafeDomainError(
        409,
        "WORKSPACE_REFERENCE_EXISTS",
        "This client reference is already in use",
        "Choose a unique client reference",
      );
    }

    const workspaceRef = db.doc(
      `organisations/${input.principal.organisationId}/workspaces/${workspaceId}`,
    );
    const accessRef = db
      .collection("workspaceMemberships")
      .doc(`${workspaceId}_${input.ownerUserId}`);
    const creatorAccessRef = db
      .collection("workspaceMemberships")
      .doc(`${workspaceId}_${input.principal.userId}`);
    const result = {
      workspace_id: workspaceId,
      status: "draft" as const,
      next_action: "upload_evidence" as const,
    };
    await reserveUsage(
      transaction,
      input.principal,
      { workspaces: 1 },
      "workspace.create",
      workspaceId,
    );
    transaction.create(referenceRef, {
      organisationId: input.principal.organisationId,
      workspaceId,
      clientReference: input.clientReference,
    });
    transaction.create(workspaceRef, {
      organisationId: input.principal.organisationId,
      clientName: input.clientName,
      clientReference: input.clientReference,
      reportingPeriodEnd: input.reportingPeriodEnd,
      retentionPolicyCode: input.retentionPolicyCode,
      ownerUserId: input.ownerUserId,
      createdBy: input.principal.userId,
      status: "draft",
      version: 1,
      counters: {
        sourceFiles: 0,
        openProcessingJobs: 0,
        evidenceItems: 0,
        unreviewedEvidence: 0,
      },
      createdAt: now(),
      updatedAt: now(),
    });
    transaction.create(accessRef, {
      organisationId: input.principal.organisationId,
      workspaceId,
      userId: input.ownerUserId,
      role: "lead",
      status: "active",
      createdAt: now(),
    });
    if (input.ownerUserId !== input.principal.userId) {
      transaction.create(creatorAccessRef, {
        organisationId: input.principal.organisationId,
        workspaceId,
        userId: input.principal.userId,
        role: "lead",
        status: "active",
        createdAt: now(),
      });
    }
    transaction.create(db.collection("auditEvents").doc(), {
      organisationId: input.principal.organisationId,
      workspaceId,
      actorUserId: input.principal.userId,
      action: "workspace.created",
      subjectType: "workspace",
      subjectId: workspaceId,
      correlationId: input.correlationId,
      safeMetadata: { retentionPolicyCode: input.retentionPolicyCode },
      occurredAt: now(),
    });
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "workspace.create",
      requestHash: input.requestHash,
      result,
      createdAt: now(),
    });
    return result;
  });
}

export async function listCloudMembers(organisationId: string) {
  const db = getFirebaseDatabase();
  const membershipSnapshots = await db
    .collection("memberships")
    .where("organisationId", "==", organisationId)
    .get();
  const memberships = membershipSnapshots.docs.map((doc) => doc.data());
  const users = memberships.length
    ? await db.getAll(
        ...memberships.map((row) => db.collection("users").doc(row.userId)),
      )
    : [];
  return memberships.map((membership) => {
    const user = users.find((entry) => entry.id === membership.userId)?.data();
    return {
      user_id: membership.userId as string,
      email: String(user?.email ?? ""),
      display_name: String(user?.displayName ?? "User"),
      role: membership.role as OrganisationRole,
      status: membership.status as "active" | "disabled",
    };
  });
}

export async function updateCloudMembership(input: {
  principal: AuthenticatedPrincipal;
  userId: string;
  role?: OrganisationRole;
  status?: "active" | "disabled";
  correlationId: string;
  idempotencyKey: string;
  requestHash: string;
}) {
  const db = getFirebaseDatabase();
  const membershipRef = db
    .collection("memberships")
    .doc(`${input.principal.organisationId}_${input.userId}`);
  return db.runTransaction(async (transaction) => {
    const idemRef = db
      .collection("idempotency")
      .doc(`${input.principal.organisationId}_${input.idempotencyKey}`);
    const [current, idem] = await Promise.all([
      transaction.get(membershipRef),
      transaction.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash) {
        throw new SafeDomainError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This idempotency key was already used for another request",
          "Send the changed request with a new idempotency key",
        );
      }
      return idem.data()?.result as {
        user_id: string;
        role: OrganisationRole;
        status: "active" | "disabled";
      };
    }
    if (!current.exists) throw new ResourceUnavailableError();
    const data = current.data()!;
    const removesAdmin =
      data.role === "admin" &&
      data.status === "active" &&
      ((input.role && input.role !== "admin") || input.status === "disabled");
    if (removesAdmin) {
      const adminQuery = db
        .collection("memberships")
        .where("organisationId", "==", input.principal.organisationId)
        .where("role", "==", "admin")
        .where("status", "==", "active");
      const admins = await transaction.get(adminQuery);
      if (admins.docs.every((doc) => doc.data().userId === input.userId)) {
        throw new TypeError(
          "The organisation must keep an active administrator",
        );
      }
    }
    const next = {
      ...data,
      ...(input.role ? { role: input.role } : {}),
      ...(input.status ? { status: input.status } : {}),
      updatedAt: now(),
    };
    transaction.update(membershipRef, next);
    transaction.create(db.collection("auditEvents").doc(), {
      organisationId: input.principal.organisationId,
      actorUserId: input.principal.userId,
      action: "membership.updated",
      subjectType: "membership",
      subjectId: input.userId,
      correlationId: input.correlationId,
      safeMetadata: {
        roleChanged: input.role !== undefined,
        statusChanged: input.status !== undefined,
      },
      occurredAt: now(),
    });
    const result = {
      user_id: input.userId,
      role: next.role as OrganisationRole,
      status: next.status as "active" | "disabled",
    };
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "membership.update",
      requestHash: input.requestHash,
      result,
      createdAt: now(),
    });
    return result;
  });
}

export async function updateCloudWorkspace(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  expectedVersion: number;
  clientName?: string;
  reportingPeriodEnd?: string;
  ownerUserId?: string;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  const db = getFirebaseDatabase();
  const ref = db.doc(
    `organisations/${input.principal.organisationId}/workspaces/${input.workspaceId}`,
  );
  const idemRef = db
    .collection("idempotency")
    .doc(`${input.principal.organisationId}_${input.idempotencyKey}`);
  return db.runTransaction(async (transaction) => {
    const reads: Promise<FirebaseFirestore.DocumentSnapshot>[] = [
      transaction.get(ref),
      transaction.get(idemRef),
    ];
    if (input.ownerUserId) {
      reads.push(
        transaction.get(
          db
            .collection("memberships")
            .doc(`${input.principal.organisationId}_${input.ownerUserId}`),
        ),
      );
    }
    const [current, idem, owner] = await Promise.all(reads);
    if (idem?.exists) {
      if (idem.data()?.requestHash !== input.requestHash)
        throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (!current?.exists) throw new ResourceUnavailableError();
    if (Number(current.data()?.version) !== input.expectedVersion) {
      throw new SafeDomainError(
        409,
        "WORKSPACE_VERSION_CONFLICT",
        "The workspace changed before this update was applied",
        "Refresh the workspace and review the latest version",
      );
    }
    if (
      input.ownerUserId &&
      (!owner?.exists || owner.data()?.status !== "active")
    ) {
      throw new SafeDomainError(
        400,
        "OWNER_UNAVAILABLE",
        "The selected workspace owner is unavailable",
        "Choose an active organisation member",
      );
    }
    const nextVersion = input.expectedVersion + 1;
    const update = {
      ...(input.clientName ? { clientName: input.clientName } : {}),
      ...(input.reportingPeriodEnd
        ? { reportingPeriodEnd: input.reportingPeriodEnd }
        : {}),
      ...(input.ownerUserId ? { ownerUserId: input.ownerUserId } : {}),
      version: nextVersion,
      updatedAt: now(),
    };
    transaction.update(ref, update);
    if (input.ownerUserId) {
      transaction.set(
        db
          .collection("workspaceMemberships")
          .doc(`${input.workspaceId}_${input.ownerUserId}`),
        {
          organisationId: input.principal.organisationId,
          workspaceId: input.workspaceId,
          userId: input.ownerUserId,
          role: "lead",
          status: "active",
          updatedAt: now(),
        },
        { merge: true },
      );
    }
    const result = {
      workspace: {
        id: input.workspaceId,
        client_name: input.clientName ?? current.data()?.clientName,
        reporting_period_end:
          input.reportingPeriodEnd ?? current.data()?.reportingPeriodEnd,
        owner_user_id: input.ownerUserId ?? current.data()?.ownerUserId,
        status: current.data()?.status,
        version: nextVersion,
      },
    };
    transaction.create(db.collection("auditEvents").doc(), {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      actorUserId: input.principal.userId,
      action: "workspace.updated",
      subjectType: "workspace",
      subjectId: input.workspaceId,
      correlationId: input.correlationId,
      safeMetadata: {
        changedFields: [
          input.clientName && "client_name",
          input.reportingPeriodEnd && "reporting_period_end",
          input.ownerUserId && "owner_user_id",
        ].filter(Boolean),
        expectedVersion: input.expectedVersion,
      },
      occurredAt: now(),
    });
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "workspace.update",
      requestHash: input.requestHash,
      result,
      createdAt: now(),
    });
    return result;
  });
}

export async function archiveCloudWorkspace(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  expectedVersion: number;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  const db = getFirebaseDatabase();
  const ref = db.doc(
    `organisations/${input.principal.organisationId}/workspaces/${input.workspaceId}`,
  );
  const idemRef = db
    .collection("idempotency")
    .doc(`${input.principal.organisationId}_${input.idempotencyKey}`);
  return db.runTransaction(async (transaction) => {
    const [current, idem] = await Promise.all([
      transaction.get(ref),
      transaction.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash)
        throw idempotencyConflict();
      return idem.data()?.result;
    }
    if (
      !current.exists ||
      current.data()?.status === "archived" ||
      Number(current.data()?.version) !== input.expectedVersion
    ) {
      throw new ResourceUnavailableError();
    }
    const result = {
      workspace: {
        id: input.workspaceId,
        status: "archived" as const,
        version: input.expectedVersion + 1,
      },
    };
    transaction.update(ref, {
      status: "archived",
      version: input.expectedVersion + 1,
      archivedAt: now(),
      updatedAt: now(),
    });
    transaction.create(db.collection("auditEvents").doc(), {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      actorUserId: input.principal.userId,
      action: "workspace.archived",
      subjectType: "workspace",
      subjectId: input.workspaceId,
      correlationId: input.correlationId,
      safeMetadata: { expectedVersion: input.expectedVersion },
      occurredAt: now(),
    });
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "workspace.archive",
      requestHash: input.requestHash,
      result,
      createdAt: now(),
    });
    return result;
  });
}

export async function listCloudEvidence(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
) {
  const db = getFirebaseDatabase();
  const root = `organisations/${principal.organisationId}/workspaces/${workspaceId}`;
  const snapshots = await db.collection(`${root}/evidenceItems`).get();
  const files = new Map<string, string>();
  const fileIds = Array.from(
    new Set(snapshots.docs.map((doc) => String(doc.data().sourceFileId ?? ""))),
  ).filter(Boolean);
  if (fileIds.length) {
    const fileSnapshots = await db.getAll(
      ...fileIds.map((id) => db.doc(`sourceFiles/${id}`)),
    );
    fileSnapshots.forEach((file) =>
      files.set(file.id, String(file.data()?.fileName ?? file.id)),
    );
  }
  return snapshots.docs
    .map((document) =>
      evidenceSummary(workspaceId, document.id, document.data(), files),
    )
    .sort((a, b) =>
      a.reviewStatus === b.reviewStatus
        ? b.createdAt.localeCompare(a.createdAt)
        : a.reviewStatus === "unreviewed"
          ? -1
          : 1,
    );
}

export async function cloudEvidenceDetail(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  evidenceItemId: string,
) {
  const db = getFirebaseDatabase();
  const root = `organisations/${principal.organisationId}/workspaces/${workspaceId}`;
  const ref = db.doc(`${root}/evidenceItems/${evidenceItemId}`);
  const [item, reviews] = await Promise.all([
    ref.get(),
    ref.collection("reviews").orderBy("occurredAt", "desc").get(),
  ]);
  if (!item.exists) throw new ResourceUnavailableError();
  const sourceFileId = String(item.data()?.sourceFileId ?? "");
  const sourceFile = sourceFileId
    ? await db.doc(`sourceFiles/${sourceFileId}`).get()
    : null;
  const files = new Map([
    [sourceFileId, String(sourceFile?.data()?.fileName ?? sourceFileId)],
  ]);
  return {
    item: evidenceSummary(workspaceId, evidenceItemId, item.data()!, files),
    reviews: reviews.docs.map(
      (review) => review.data() as EvidenceReviewSummary,
    ),
  };
}

export async function reviewCloudEvidence(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  evidenceItemId: string;
  decision: EvidenceDecision;
  correctedValue?: string | null;
  rationale: string;
  expectedVersion: number;
  idempotencyKey: string;
  requestHash: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(
    input.principal,
    input.workspaceId,
    "evidence.review",
  );
  const db = getFirebaseDatabase();
  const root = `organisations/${input.principal.organisationId}/workspaces/${input.workspaceId}`;
  const itemRef = db.doc(`${root}/evidenceItems/${input.evidenceItemId}`);
  const idemRef = db
    .collection("idempotency")
    .doc(`${input.principal.organisationId}_${input.idempotencyKey}`);
  await db.runTransaction(async (transaction) => {
    const lock = await transaction.get(db.doc(root));
    if (lock.data()?.processingLock)
      throw new SafeDomainError(
        409,
        "WORKSPACE_PROCESSING",
        "Evidence is being processed",
        "Wait for processing to finish",
      );
    const [item, idem] = await Promise.all([
      transaction.get(itemRef),
      transaction.get(idemRef),
    ]);
    if (idem.exists) {
      if (idem.data()?.requestHash !== input.requestHash)
        throw idempotencyConflict();
      return;
    }
    if (!item.exists) throw new ResourceUnavailableError();
    const current = item.data()!;
    const source = await transaction.get(
      db.doc(`sourceFiles/${current.sourceFileId}`),
    );
    if (source.exists && source.data()?.status !== "completed")
      throw new SafeDomainError(
        409,
        "SOURCE_PROCESSING_INCOMPLETE",
        "The source is not fully processed",
        "Complete or recover its processing job before reviewing evidence",
      );
    if (Number(current.version ?? 1) !== input.expectedVersion) {
      throw new SafeDomainError(
        409,
        "EVIDENCE_VERSION_CONFLICT",
        "The evidence item changed before this review was applied",
        "Refresh the evidence item and review the latest version",
      );
    }
    if (input.decision === "corrected" && !input.correctedValue?.trim()) {
      throw new TypeError("A corrected value is required");
    }
    const resultingValue =
      input.decision === "corrected"
        ? input.correctedValue!.trim()
        : (current.normalisedValue ?? null);
    const nextVersion = input.expectedVersion + 1;
    const correctedAmountMinor =
      input.decision === "corrected" && current.amountMinor !== undefined
        ? String(moneyMinor(resultingValue, 0))
        : undefined;
    const reviewId = `evr_${randomUUID().replaceAll("-", "")}`;
    const actor = await transaction.get(
      db.collection("users").doc(input.principal.userId),
    );
    const review: EvidenceReviewSummary = {
      id: reviewId,
      evidenceItemId: input.evidenceItemId,
      actorName: String(
        actor.data()?.displayName ?? input.principal.displayName,
      ),
      previousStatus: current.reviewStatus ?? "unreviewed",
      decision: input.decision,
      previousNormalisedValue: current.normalisedValue ?? null,
      resultingNormalisedValue: resultingValue,
      correction: input.decision === "corrected" ? resultingValue : null,
      rationale: input.rationale.trim(),
      evidenceVersion: nextVersion,
      occurredAt: now(),
    };
    transaction.update(itemRef, {
      reviewStatus: input.decision,
      normalisedValue: resultingValue,
      ...(correctedAmountMinor !== undefined
        ? { amountMinor: correctedAmountMinor }
        : {}),
      ...(input.decision === "corrected"
        ? { reviewerCorrection: resultingValue }
        : {}),
      reviewerRationale: input.rationale.trim(),
      reviewedBy: input.principal.userId,
      reviewedAt: now(),
      version: nextVersion,
      updatedAt: now(),
    });
    transaction.update(db.doc(root), {
      evidenceRevision: FieldValue.increment(1),
      ...(current.reviewStatus === "unreviewed"
        ? { "counters.unreviewedEvidence": FieldValue.increment(-1) }
        : {}),
    });
    transaction.create(itemRef.collection("reviews").doc(reviewId), review);
    transaction.create(db.collection("auditEvents").doc(), {
      organisationId: input.principal.organisationId,
      workspaceId: input.workspaceId,
      actorUserId: input.principal.userId,
      action: "evidence.reviewed",
      subjectType: "evidence_item",
      subjectId: input.evidenceItemId,
      correlationId: input.correlationId,
      safeMetadata: {
        decision: input.decision,
        evidenceVersion: nextVersion,
        sourceFileId: current.sourceFileId,
        correctionRecorded: input.decision === "corrected",
      },
      occurredAt: now(),
    });
    transaction.create(idemRef, {
      organisationId: input.principal.organisationId,
      operation: "evidence.review",
      requestHash: input.requestHash,
      result: { evidenceItemId: input.evidenceItemId },
      createdAt: now(),
    });
  });
  return cloudEvidenceDetail(
    input.principal,
    input.workspaceId,
    input.evidenceItemId,
  );
}

export async function listCloudAuditEvents(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  after?: string,
): Promise<{ events: AuditEventSummary[]; nextCursor: string | null }> {
  await requireCloudWorkspace(principal, workspaceId, "audit.read");
  const db = getFirebaseDatabase();
  let query = db
    .collection("auditEvents")
    .where("organisationId", "==", principal.organisationId)
    .where("workspaceId", "==", workspaceId)
    .orderBy("occurredAt", "desc")
    .orderBy(FieldPath.documentId(), "desc");
  if (after) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(after))
      throw new TypeError("Invalid audit cursor");
    const cursor = await db.collection("auditEvents").doc(after).get();
    if (
      !cursor.exists ||
      cursor.data()?.organisationId !== principal.organisationId ||
      cursor.data()?.workspaceId !== workspaceId
    )
      throw new ResourceUnavailableError();
    query = query.startAfter(cursor);
  }
  const page = await query.limit(101).get();
  const snapshots = { docs: page.docs.slice(0, 100) };
  const actorIds = Array.from(
    new Set(snapshots.docs.map((doc) => String(doc.data().actorUserId))),
  );
  const actors = actorIds.length
    ? await db.getAll(...actorIds.map((id) => db.collection("users").doc(id)))
    : [];
  const events = snapshots.docs.map((document) => {
    const row = document.data();
    return {
      id: document.id,
      action: String(row.action),
      actorName: String(
        actors.find((actor) => actor.id === row.actorUserId)?.data()
          ?.displayName ?? row.actorUserId,
      ),
      subjectType: String(row.subjectType),
      subjectId: String(row.subjectId),
      safeMetadata:
        typeof row.safeMetadata === "object" && row.safeMetadata
          ? row.safeMetadata
          : {},
      occurredAt: String(row.occurredAt),
    };
  });
  return {
    events,
    nextCursor: page.size > 100 ? snapshots.docs.at(-1)!.id : null,
  };
}

function evidenceSummary(
  workspaceId: string,
  id: string,
  row: FirebaseFirestore.DocumentData,
  files: Map<string, string>,
): EvidenceItemSummary {
  const sourceFileId = String(row.sourceFileId ?? "");
  const amount = row.amountMinor ?? row.normalisedAmountMinor;
  return {
    id,
    workspaceId,
    sourceFileId,
    sourceFileName:
      files.get(sourceFileId) ?? (sourceFileId || "Registered source"),
    evidenceType: String(row.evidenceType ?? "financial_statement"),
    label: String(row.label ?? "Evidence item"),
    originalValue: String(
      row.originalValue ?? row.normalisedValue ?? amount ?? "",
    ),
    normalisedValue: String(row.normalisedValue ?? amount ?? "") || null,
    currency: typeof row.currency === "string" ? row.currency : null,
    sourceLocation:
      typeof row.sourceLocation === "object" && row.sourceLocation
        ? row.sourceLocation
        : {},
    extractionMethod: row.extractionMethod ?? "deterministic",
    methodVersion: String(row.methodVersion ?? "registered-evidence/v1"),
    confidence: typeof row.confidence === "number" ? row.confidence : null,
    reviewStatus: row.reviewStatus ?? "unreviewed",
    reviewerCorrection:
      typeof row.reviewerCorrection === "string"
        ? row.reviewerCorrection
        : null,
    reviewerRationale:
      typeof row.reviewerRationale === "string" ? row.reviewerRationale : null,
    reviewedBy: typeof row.reviewedBy === "string" ? row.reviewedBy : null,
    reviewedAt: typeof row.reviewedAt === "string" ? row.reviewedAt : null,
    version: Number(row.version ?? 1),
    createdAt: String(row.createdAt ?? row.updatedAt ?? now()),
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

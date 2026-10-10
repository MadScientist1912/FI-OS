import "server-only";

import { createHash, randomUUID } from "node:crypto";
import {
  ASSESSMENT_TEMPLATE_VERSION,
  buildAssessment,
  nextAssessmentStatus,
  type AssessmentEvidence,
  type AssessmentStatus,
} from "@fio/assess/domain";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import { SafeDomainError } from "@fio/contracts/errors";
import {
  createAssistedNarrative,
  transitionCase,
  type CaseGap,
  type CaseStatus,
} from "@fio/investigate/domain";
import { requireCloudWorkspace } from "./repository";
import { getFirebaseDatabase } from "./admin";

function workspacePath(organisationId: string, workspaceId: string) {
  return `organisations/${organisationId}/workspaces/${workspaceId}`;
}

function now() {
  return new Date().toISOString();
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

export async function latestAssessment(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
): Promise<({ id: string } & FirebaseFirestore.DocumentData) | null> {
  const snapshot = await getFirebaseDatabase()
    .collection(`${workspacePath(principal.organisationId, workspaceId)}/assessments`)
    .orderBy("version", "desc")
    .limit(1)
    .get();
  const document = snapshot.docs[0];
  return document ? { id: document.id, ...document.data() } : null;
}

export async function startAssessment(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  correlationId: string,
  refresh = false,
) {
  await requireCloudWorkspace(principal, workspaceId, "control.review");
  const db = getFirebaseDatabase();
  const root = workspacePath(principal.organisationId, workspaceId);
  return db.runTransaction(async (batch) => {
  const [existingSnapshot, evidenceSnapshot, workspace] = await Promise.all([
    batch.get(db.collection(`${root}/assessments`).orderBy("version", "desc").limit(1)),
    batch.get(db.collection(`${root}/evidenceItems`).where("reviewStatus", "in", ["accepted", "corrected"])),
    batch.get(db.doc(root)),
  ]);
  const previous = existingSnapshot.docs[0];
  const existing = previous ? { id: previous.id, ...previous.data() } as { id: string } & FirebaseFirestore.DocumentData : null;
  const existingStatus = String(existing?.["status"] ?? "");
  if (existing && !refresh && !["approved", "rejected", "superseded"].includes(existingStatus)) {
    return existing;
  }
  if (existing && refresh && !["draft", "needs_evidence"].includes(existingStatus)) {
    throw new SafeDomainError(
      409,
      "ASSESSMENT_REFRESH_UNAVAILABLE",
      "Only a draft or evidence-blocked assessment can be refreshed",
      "Complete or reject the current review before starting another version",
    );
  }
  const evidence = evidenceSnapshot.docs
    .map((document): AssessmentEvidence | null => {
      const row = document.data();
      const amount = row.amountMinor ?? row.normalisedAmountMinor;
      if (!/^-?\d+$/.test(String(amount ?? ""))) return null;
      return {
        id: document.id,
        label: String(row.label ?? ""),
        amountMinor: String(amount),
        currency: String(row.currency ?? "GBP"),
        confidence: typeof row.confidence === "number" ? row.confidence : null,
        sourceFileId: String(row.sourceFileId ?? ""),
        sourceLocation:
          typeof row.sourceLocation === "object" && row.sourceLocation
            ? row.sourceLocation
            : {},
        reviewStatus: row.reviewStatus === "corrected" ? "corrected" : "accepted",
      };
    })
    .filter((item): item is AssessmentEvidence => Boolean(item));
  const derived = buildAssessment(evidence);
  const assessmentId = `asm_${randomUUID().replaceAll("-", "")}`;
  const version = Number(existing?.["version"] ?? 0) + 1;
  const document = {
    organisationId: principal.organisationId,
    workspaceId,
    version,
    status: "draft" as AssessmentStatus,
    templateVersion: ASSESSMENT_TEMPLATE_VERSION,
    evidenceRevision: Number(workspace.data()?.evidenceRevision ?? 0),
    fields: derived.fields,
    ratios: derived.ratios,
    gaps: derived.gaps,
    decisions: [],
    createdBy: principal.userId,
    createdAt: now(),
    updatedAt: now(),
  };
  if (existing && existing.id) {
    batch.update(db.doc(`${root}/assessments/${existing.id}`), {
      status: "superseded",
      updatedAt: now(),
    });
  }
  batch.create(db.doc(`${root}/assessments/${assessmentId}`), document);
  batch.create(
    db.collection("auditEvents").doc(),
    audit(principal, workspaceId, "assessment.created", "assessment", assessmentId, correlationId, {
      version,
      templateVersion: ASSESSMENT_TEMPLATE_VERSION,
      sourceCount: evidence.length,
      refreshedFromAssessmentId: refresh ? existing?.id ?? null : null,
    }),
  );
  batch.update(db.doc(root), { assessmentVersion: version });
  return { id: assessmentId, ...document };
  });
}

export async function decideAssessment(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  assessmentId: string,
  action: "submit" | "approve" | "reject",
  rationale: string,
  correlationId: string,
) {
  await requireCloudWorkspace(principal, workspaceId, action === "submit" ? "control.review" : "assessment.approve");
  const db = getFirebaseDatabase();
  const ref = db.doc(
    `${workspacePath(principal.organisationId, workspaceId)}/assessments/${assessmentId}`,
  );
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw workflowMissing();
    const row = snapshot.data()!;
    const workspace = await transaction.get(db.doc(workspacePath(principal.organisationId, workspaceId)));
    if (action !== "reject" && Number(workspace.data()?.evidenceRevision ?? 0) !== Number(row.evidenceRevision ?? 0)) throw new SafeDomainError(409, "ASSESSMENT_EVIDENCE_CHANGED", "Accepted evidence changed after this assessment was created", "Reject the review or refresh a draft from current evidence");
    const gaps = Array.isArray(row.gaps) ? row.gaps : [];
    const status = nextAssessmentStatus(
      row.status as AssessmentStatus,
      action,
      gaps.some((gap) => gap.status === "open"),
    );
    const decision = {
      action,
      rationale,
      actorUserId: principal.userId,
      occurredAt: now(),
    };
    transaction.update(ref, {
      status,
      decisions: [...(Array.isArray(row.decisions) ? row.decisions : []), decision],
      updatedAt: now(),
      ...(status === "approved"
        ? { approvedBy: principal.userId, approvedAt: now() }
        : {}),
    });
    transaction.create(
      db.collection("auditEvents").doc(),
      audit(principal, workspaceId, `assessment.${action}`, "assessment", assessmentId, correlationId, {
        resultingStatus: status,
      }),
    );
    return { id: assessmentId, ...row, status, decisions: [...(row.decisions ?? []), decision] };
  });
}

export async function assessmentExport(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  assessmentId: string,
) {
  const snapshot = await getFirebaseDatabase()
    .doc(`${workspacePath(principal.organisationId, workspaceId)}/assessments/${assessmentId}`)
    .get();
  if (!snapshot.exists) throw workflowMissing();
  const row = snapshot.data()!;
  if (row.status !== "approved") {
    throw new SafeDomainError(
      409,
      "ASSESSMENT_NOT_APPROVED",
      "Only an approved assessment can be exported",
      "Complete authorised approval first",
    );
  }
  const payload = {
    type: "finance-integrity-assessment",
    assessmentId,
    workspaceId,
    version: row.version,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt,
    templateVersion: row.templateVersion,
    fields: row.fields,
    ratios: row.ratios,
    sourceAppendix: (row.fields as Array<Record<string, unknown>>).map((field) => ({
      evidenceItemId: field.evidenceItemId,
      sourceFileId: field.sourceFileId,
      sourceLocation: field.sourceLocation,
    })),
  };
  const canonical = JSON.stringify(payload);
  return { ...payload, checksumSha256: createHash("sha256").update(canonical).digest("hex") };
}

export async function latestCase(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
): Promise<({ id: string } & FirebaseFirestore.DocumentData) | null> {
  const snapshot = await getFirebaseDatabase()
    .collection(`${workspacePath(principal.organisationId, workspaceId)}/cases`)
    .orderBy("createdAt", "desc")
    .limit(1)
    .get();
  const document = snapshot.docs[0];
  return document ? { id: document.id, ...document.data() } : null;
}

export async function createCase(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  title: string;
  severity: "low" | "medium" | "high";
  dueDate?: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, "control.review");
  const db = getFirebaseDatabase();
  const root = workspacePath(input.principal.organisationId, input.workspaceId);
  const title = input.title.trim();
  if (!title) throw new TypeError("A case title is required");
  const caseId = `case_${randomUUID().replaceAll("-", "")}`;
  const evidenceItemIds: string[] = [];
  const createdAt = now();
  const document = {
    organisationId: input.principal.organisationId,
    workspaceId: input.workspaceId,
    originType: "manual",
    originExceptionId: null,
    title,
    severity: input.severity,
    ownerUserId: input.principal.userId,
    dueDate: input.dueDate ?? null,
    status: "open" as CaseStatus,
    evidenceItemIds,
    timeline: [],
    gaps: [],
    narrative: null,
    decisions: [],
    createdBy: input.principal.userId,
    createdAt,
    updatedAt: createdAt,
  };
  const batch = db.batch();
  batch.create(db.doc(`${root}/cases/${caseId}`), document);
  batch.create(
    db.collection("auditEvents").doc(),
    audit(input.principal, input.workspaceId, "case.created", "case", caseId, input.correlationId, {
      originType: document.originType,
      originExceptionId: document.originExceptionId,
      evidenceReferencesReused: evidenceItemIds.length,
    }),
  );
  await batch.commit();
  return { id: caseId, ...document };
}

export async function actOnCase(input: {
  principal: AuthenticatedPrincipal;
  workspaceId: string;
  caseId: string;
  action: "triage" | "require_evidence" | "mark_evidence_received" | "waive_gap" | "begin_analysis" | "draft_narrative" | "request_approval" | "close" | "reopen";
  description?: string;
  gapId?: string;
  evidenceItemId?: string;
  outcome?: string;
  rationale?: string;
  correlationId: string;
}) {
  await requireCloudWorkspace(input.principal, input.workspaceId, ["close", "reopen", "waive_gap"].includes(input.action) ? "investigation.approve" : "control.review");
  const db = getFirebaseDatabase();
  const ref = db.doc(
    `${workspacePath(input.principal.organisationId, input.workspaceId)}/cases/${input.caseId}`,
  );
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw workflowMissing();
    const row = snapshot.data()!;
    const gaps = (Array.isArray(row.gaps) ? row.gaps : []) as CaseGap[];
    let status = row.status as CaseStatus;
    if (status === "closed" && input.action !== "reopen") {
      throw new SafeDomainError(409, "CASE_CLOSED", "A closed case cannot be changed", "Reopen the case with authorised approval first");
    }
    let nextGaps = gaps;
    let narrative = row.narrative ?? null;
    let timeline = Array.isArray(row.timeline) ? row.timeline : [];
    let evidenceItemIds = Array.isArray(row.evidenceItemIds) ? row.evidenceItemIds : [];
    let decision: Record<string, unknown> | undefined;
    if (input.action === "require_evidence") {
      if (!input.description?.trim()) throw new TypeError("An evidence description is required");
      nextGaps = [
        ...gaps,
        {
          id: `gap_${randomUUID().replaceAll("-", "")}`,
          description: input.description.trim(),
          status: "required" as const,
        },
      ];
      status = transitionCase(status, "evidence_required", nextGaps);
    } else if (["mark_evidence_received", "waive_gap"].includes(input.action)) {
      if (!input.gapId) throw new TypeError("An evidence gap is required");
      const gap = gaps.find((item) => item.id === input.gapId);
      if (!gap) throw workflowMissing();
      if (input.action === "mark_evidence_received" && !input.evidenceItemId?.trim()) {
        throw new TypeError("A source evidence item is required");
      }
      if (input.action === "waive_gap" && !input.rationale?.trim()) {
        throw new TypeError("A waiver rationale is required");
      }
      if (input.action === "mark_evidence_received") {
        const evidenceRef = db.doc(
          `${workspacePath(input.principal.organisationId, input.workspaceId)}/evidenceItems/${input.evidenceItemId}`,
        );
        const evidence = await transaction.get(evidenceRef);
        if (!evidence.exists) throw workflowMissing();
        if (!["accepted", "corrected"].includes(evidence.data()?.reviewStatus)) throw new SafeDomainError(409, "EVIDENCE_NOT_REVIEWED", "The evidence requires review", "Accept or correct the evidence before linking it to a required gap");
        evidenceItemIds = Array.from(new Set([...evidenceItemIds, input.evidenceItemId]));
        timeline = [
          ...timeline,
          {
            id: `evt_${randomUUID().replaceAll("-", "")}`,
            description: `Evidence received for: ${gap.description}`,
            evidenceItemId: input.evidenceItemId,
            occurredAt: now(),
          },
        ];
      }
      nextGaps = gaps.map((item) =>
        item.id === input.gapId
          ? {
              ...item,
              status: input.action === "waive_gap" ? "waived" as const : "received" as const,
              ...(input.evidenceItemId ? { evidenceItemId: input.evidenceItemId } : {}),
              ...(input.rationale ? { rationale: input.rationale } : {}),
            }
          : item,
      );
    } else if (input.action === "draft_narrative") {
      if (status !== "analysis") throw new SafeDomainError(409, "CASE_NOT_IN_ANALYSIS", "The case must be in analysis before drafting", "Move the case to analysis first");
      narrative = createAssistedNarrative({
        title: String(row.title),
        timeline: Array.isArray(row.timeline) ? row.timeline : [],
        gaps,
      });
    } else {
      const nextStatus: Partial<Record<typeof input.action, CaseStatus>> = {
        triage: "triage",
        begin_analysis: "analysis",
        request_approval: "awaiting_approval",
        close: "closed",
        reopen: "analysis",
      };
      const requested = nextStatus[input.action];
      if (!requested) throw new TypeError("The case action is unavailable");
      decision = input.action === "close"
        ? {
            outcome: input.outcome,
            rationale: input.rationale,
            approverUserId: input.principal.userId,
            occurredAt: now(),
          }
        : undefined;
      status = transitionCase(status, requested, gaps, decision);
    }
    const update = {
      status,
      gaps: nextGaps,
      timeline,
      evidenceItemIds,
      narrative,
      decisions: decision ? [...(row.decisions ?? []), decision] : row.decisions ?? [],
      updatedAt: now(),
      ...(status === "closed" ? { closedAt: now() } : {}),
    };
    transaction.update(ref, update);
    transaction.create(
      db.collection("auditEvents").doc(),
      audit(input.principal, input.workspaceId, `case.${input.action}`, "case", input.caseId, input.correlationId, {
        resultingStatus: status,
      }),
    );
    return { id: input.caseId, ...row, ...update };
  });
}

export async function caseExport(
  principal: AuthenticatedPrincipal,
  workspaceId: string,
  caseId: string,
) {
  const snapshot = await getFirebaseDatabase()
    .doc(`${workspacePath(principal.organisationId, workspaceId)}/cases/${caseId}`)
    .get();
  if (!snapshot.exists) throw workflowMissing();
  const row = snapshot.data()!;
  if (row.status !== "closed") {
    throw new SafeDomainError(409, "CASE_NOT_CLOSED", "Only a closed case can be exported", "Complete authorised closure first");
  }
  const payload = {
    type: "finance-integrity-case-pack",
    caseId,
    workspaceId,
    title: row.title,
    originExceptionId: row.originExceptionId,
    severity: row.severity,
    ownerUserId: row.ownerUserId,
    dueDate: row.dueDate,
    timeline: row.timeline,
    evidenceItemIds: row.evidenceItemIds,
    gaps: row.gaps,
    narrative: row.narrative,
    decisions: row.decisions,
    closedAt: row.closedAt,
  };
  const canonical = JSON.stringify(payload);
  return { ...payload, checksumSha256: createHash("sha256").update(canonical).digest("hex") };
}

function workflowMissing() {
  return new SafeDomainError(
    404,
    "WORKFLOW_NOT_FOUND",
    "The requested workflow record is unavailable",
    "Return to the workspace and refresh",
  );
}

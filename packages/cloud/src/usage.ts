import "server-only";
import { SafeDomainError } from "@fio/contracts/errors";
import type { AuthenticatedPrincipal } from "@fio/contracts/identity";
import { requireOrganisationAction } from "@fio/permissions";
import { getFirebaseDatabase } from "./admin";

export const pilotLimits = {
  workspaces: 25,
  uploadBytes: 524_288_000,
  processingJobs: 250,
  exports: 500,
};
export type UsageMetric = keyof typeof pilotLimits;
export type UsageAmounts = Partial<Record<UsageMetric, number>>;

// Call after every other transaction read and before its first write. Usage and
// the business operation commit together, so retries cannot double-charge.
export async function reserveUsage(
  transaction: FirebaseFirestore.Transaction,
  principal: AuthenticatedPrincipal,
  amounts: UsageAmounts,
  operation: string,
  subjectId: string,
) {
  const db = getFirebaseDatabase();
  const ref = db.doc(`organisations/${principal.organisationId}/usage/current`);
  const snapshot = await transaction.get(ref);
  const row = snapshot.data();
  const limits = { ...pilotLimits, ...row?.limits } as typeof pilotLimits;
  const used = {
    workspaces: 0,
    uploadBytes: 0,
    processingJobs: 0,
    exports: 0,
    ...row?.used,
  };
  for (const [name, quantity] of Object.entries(amounts)) {
    const metric = name as UsageMetric;
    if (!Number.isSafeInteger(quantity) || quantity < 0)
      throw new TypeError("Invalid usage quantity");
    if (used[metric] + quantity > limits[metric]) {
      throw new SafeDomainError(
        409,
        "PLAN_LIMIT_REACHED",
        `The pilot ${metric} allowance has been reached`,
        "Ask an organisation administrator to review pilot limits",
      );
    }
    used[metric] += quantity;
  }
  const timestamp = new Date().toISOString();
  transaction.set(ref, {
    plan: "managed-pilot",
    period: "pilot-lifetime",
    limits,
    used,
    updatedAt: timestamp,
  });
  transaction.create(
    db
      .collection(`organisations/${principal.organisationId}/usageEvents`)
      .doc(),
    {
      operation,
      subjectId,
      amounts,
      actorUserId: principal.userId,
      occurredAt: timestamp,
    },
  );
}

export async function usageSummary(principal: AuthenticatedPrincipal) {
  requireOrganisationAction(principal, "organisation.read");
  const db = getFirebaseDatabase();
  const [summary, events] = await Promise.all([
    db.doc(`organisations/${principal.organisationId}/usage/current`).get(),
    db
      .collection(`organisations/${principal.organisationId}/usageEvents`)
      .orderBy("occurredAt", "desc")
      .limit(25)
      .get(),
  ]);
  return {
    organisationName: principal.organisationName,
    plan: "managed-pilot",
    period: "pilot-lifetime",
    limits: { ...pilotLimits, ...summary.data()?.limits },
    used: {
      workspaces: 0,
      uploadBytes: 0,
      processingJobs: 0,
      exports: 0,
      ...summary.data()?.used,
    },
    events: events.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
  };
}

export async function updatePilotLimits(
  principal: AuthenticatedPrincipal,
  limits: typeof pilotLimits,
  correlationId: string,
) {
  requireOrganisationAction(principal, "organisation.manage");
  for (const metric of Object.keys(pilotLimits) as UsageMetric[]) {
    if (
      !Number.isSafeInteger(limits[metric]) ||
      limits[metric] < 0 ||
      limits[metric] > 1_000_000_000_000
    )
      throw new TypeError("Invalid pilot limit");
  }
  const db = getFirebaseDatabase();
  const ref = db.doc(`organisations/${principal.organisationId}/usage/current`);
  return db.runTransaction(async (tx) => {
    const old = await tx.get(ref);
    for (const metric of Object.keys(pilotLimits) as UsageMetric[]) {
      if (limits[metric] < (old.data()?.used?.[metric] ?? 0))
        throw new SafeDomainError(
          409,
          "LIMIT_BELOW_USAGE",
          "A limit cannot be lower than recorded usage",
          "Choose an allowance at least as large as usage",
        );
    }
    tx.set(
      ref,
      { limits, updatedAt: new Date().toISOString() },
      { merge: true },
    );
    tx.create(db.collection("auditEvents").doc(), {
      organisationId: principal.organisationId,
      workspaceId: null,
      actorUserId: principal.userId,
      action: "plan.limits_updated",
      subjectType: "organisation",
      subjectId: principal.organisationId,
      correlationId,
      safeMetadata: { limits },
      occurredAt: new Date().toISOString(),
    });
    return { limits };
  });
}

import { SafeDomainError } from "@fio/contracts/errors";

export type CaseStatus =
  | "open"
  | "triage"
  | "evidence_required"
  | "analysis"
  | "awaiting_approval"
  | "closed";

export type CaseGap = {
  id: string;
  description: string;
  status: "required" | "received" | "waived";
  evidenceItemId?: string;
  rationale?: string;
};

const transitions: Record<CaseStatus, CaseStatus[]> = {
  open: ["triage"],
  triage: ["evidence_required", "analysis"],
  evidence_required: ["analysis"],
  analysis: ["evidence_required", "awaiting_approval"],
  awaiting_approval: ["analysis", "closed"],
  closed: ["analysis"],
};

export function transitionCase(
  current: CaseStatus,
  next: CaseStatus,
  gaps: CaseGap[],
  decision?: { outcome?: string; rationale?: string; approverUserId?: string },
) {
  if (!transitions[current].includes(next)) {
    throw invalidTransition();
  }
  const unresolved = gaps.some((gap) => gap.status === "required");
  if (["awaiting_approval", "closed"].includes(next) && unresolved) {
    throw new SafeDomainError(
      409,
      "CASE_EVIDENCE_GAPS_OPEN",
      "Required evidence gaps must be received or waived first",
      "Resolve each required evidence gap before requesting approval",
    );
  }
  if (
    next === "closed" &&
    (!decision?.outcome?.trim() ||
      !decision.rationale?.trim() ||
      !decision.approverUserId?.trim())
  ) {
    throw new SafeDomainError(
      409,
      "CASE_CLOSURE_INCOMPLETE",
      "Outcome, rationale and approver are required to close a case",
      "Record the approved outcome and rationale before closure",
    );
  }
  return next;
}

function invalidTransition() {
  return new SafeDomainError(
    409,
    "INVALID_CASE_TRANSITION",
    "The case cannot move to that state",
    "Refresh the case and follow the permitted lifecycle",
  );
}

export function createAssistedNarrative(input: {
  title: string;
  timeline: Array<{ description: string; evidenceItemId: string }>;
  gaps: CaseGap[];
}) {
  const observed = input.timeline.length
    ? input.timeline
        .map((event) => `${event.description} [${event.evidenceItemId}]`)
        .join(" ")
    : "No source-linked events have been recorded.";
  const unresolved = input.gaps.filter((gap) => gap.status === "required");
  const qualification = unresolved.length
    ? `The following evidence remains outstanding: ${unresolved
        .map((gap) => gap.description)
        .join("; ")}.`
    : "No required evidence gaps are currently recorded.";
  return {
    text: `${input.title}. ${observed} ${qualification} No conclusion is approved by this draft.`,
    status: "unapproved" as const,
    method: "deterministic-source-template/v1" as const,
    sourceEvidenceItemIds: input.timeline.map((event) => event.evidenceItemId),
  };
}

import { SafeDomainError } from "@fio/contracts/errors";

export const ASSESSMENT_TEMPLATE_VERSION = "pilot-financial-fields/v1";
export const RATIO_CALCULATION_VERSION = "ASSESS-RATIO-MARGIN-001/v1";

export type AssessmentStatus =
  | "draft"
  | "needs_evidence"
  | "under_review"
  | "approved"
  | "rejected"
  | "superseded";

export type AssessmentEvidence = {
  id: string;
  label: string;
  amountMinor: string;
  currency: string;
  confidence: number | null;
  sourceFileId: string;
  sourceLocation: Record<string, unknown>;
  reviewStatus: "accepted" | "corrected";
};

export type AssessmentField = {
  key: "revenue" | "net_profit";
  label: string;
  amountMinor: string;
  currency: string;
  evidenceItemId: string;
  sourceFileId: string;
  sourceLocation: Record<string, unknown>;
  confidence: number | null;
  reviewState: "accepted" | "corrected" | "rejected";
};

export type AssessmentGap = {
  id: string;
  type: "missing" | "conflict" | "invalid_ratio";
  fieldKey: AssessmentField["key"];
  question: string;
  status: "open" | "resolved" | "waived";
};

export type AssessmentRatio = {
  key: "net_margin";
  label: string;
  valueBasisPoints: string;
  displayValue: string;
  formula: "net_profit / revenue × 100";
  calculationVersion: typeof RATIO_CALCULATION_VERSION;
  inputEvidenceItemIds: [string, string];
  inputFieldKeys: ["net_profit", "revenue"];
};

const approvedFields = [
  { key: "revenue" as const, label: "Revenue", aliases: ["revenue", "turnover"] },
  { key: "net_profit" as const, label: "Net profit", aliases: ["net profit", "profit after tax"] },
];

export function buildAssessment(evidence: AssessmentEvidence[]) {
  const fields: AssessmentField[] = [];
  const gaps: AssessmentGap[] = [];
  for (const definition of approvedFields) {
    const candidates = evidence.filter((item) =>
      definition.aliases.includes(item.label.trim().toLowerCase()),
    );
    if (candidates.length === 0) {
      gaps.push({
        id: `gap_${definition.key}_missing`,
        type: "missing",
        fieldKey: definition.key,
        question: `Provide accepted source evidence for ${definition.label.toLowerCase()}.`,
        status: "open",
      });
      continue;
    }
    const values = new Set(candidates.map((item) => `${item.currency}:${item.amountMinor}`));
    if (values.size > 1) {
      gaps.push({
        id: `gap_${definition.key}_conflict`,
        type: "conflict",
        fieldKey: definition.key,
        question: `Resolve the conflicting accepted values for ${definition.label.toLowerCase()}.`,
        status: "open",
      });
      continue;
    }
    const source = candidates[0]!;
    fields.push({
      key: definition.key,
      label: definition.label,
      amountMinor: source.amountMinor,
      currency: source.currency,
      evidenceItemId: source.id,
      sourceFileId: source.sourceFileId,
      sourceLocation: source.sourceLocation,
      confidence: source.confidence,
      reviewState: source.reviewStatus,
    });
  }
  const ratios = calculateRatios(fields);
  if (fields.length === 2 && ratios.length === 0) {
    gaps.push({ id: "gap_net_margin_invalid", type: "invalid_ratio", fieldKey: "revenue", question: "Provide non-zero revenue and profit in the same currency before approval.", status: "open" });
  }
  return { fields, gaps, ratios };
}

export function calculateRatios(fields: AssessmentField[]): AssessmentRatio[] {
  const revenue = fields.find((field) => field.key === "revenue");
  const profit = fields.find((field) => field.key === "net_profit");
  if (!revenue || !profit || revenue.currency !== profit.currency) return [];
  const denominator = BigInt(revenue.amountMinor);
  if (denominator === 0n) return [];
  const basisPoints = divideRounded(BigInt(profit.amountMinor) * 10_000n, denominator);
  return [
    {
      key: "net_margin",
      label: "Net margin",
      valueBasisPoints: basisPoints.toString(),
      displayValue: formatBasisPoints(basisPoints),
      formula: "net_profit / revenue × 100",
      calculationVersion: RATIO_CALCULATION_VERSION,
      inputEvidenceItemIds: [profit.evidenceItemId, revenue.evidenceItemId],
      inputFieldKeys: ["net_profit", "revenue"],
    },
  ];
}

function divideRounded(numerator: bigint, denominator: bigint) {
  const negative = (numerator < 0n) !== (denominator < 0n);
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  const absoluteDenominator = denominator < 0n ? -denominator : denominator;
  const result =
    (absoluteNumerator + absoluteDenominator / 2n) / absoluteDenominator;
  return negative ? -result : result;
}

export function formatBasisPoints(value: bigint) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  return `${negative ? "-" : ""}${absolute / 100n}.${(absolute % 100n)
    .toString()
    .padStart(2, "0")}%`;
}

export function nextAssessmentStatus(
  status: AssessmentStatus,
  action: "submit" | "approve" | "reject" | "supersede",
  hasOpenGaps: boolean,
): AssessmentStatus {
  if (action === "submit" && ["draft", "needs_evidence"].includes(status)) {
    return hasOpenGaps ? "needs_evidence" : "under_review";
  }
  if (action === "approve" && status === "under_review" && !hasOpenGaps) return "approved";
  if (action === "reject" && status === "under_review") return "rejected";
  if (action === "supersede" && ["approved", "rejected"].includes(status)) return "superseded";
  throw new SafeDomainError(
    409,
    "INVALID_ASSESSMENT_TRANSITION",
    "The assessment cannot move to that state",
    "Refresh the assessment and complete its outstanding review requirements",
  );
}

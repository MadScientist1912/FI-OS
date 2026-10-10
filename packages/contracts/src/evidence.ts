export const evidenceReviewStatuses = [
  "unreviewed",
  "accepted",
  "corrected",
  "unsupported",
  "rejected",
] as const;

export const evidenceDecisions = [
  "accepted",
  "corrected",
  "unsupported",
  "rejected",
] as const;

export const extractionMethods = [
  "manual",
  "deterministic",
  "ocr",
  "ai_assisted",
] as const;

export type EvidenceReviewStatus = (typeof evidenceReviewStatuses)[number];
export type EvidenceDecision = (typeof evidenceDecisions)[number];
export type ExtractionMethod = (typeof extractionMethods)[number];
export type SourceLocation = {
  sheet?: string;
  row?: number;
  column?: string;
  page?: number;
  bounding_box?: [number, number, number, number];
  section?: string;
};

export type EvidenceItemSummary = {
  id: string;
  workspaceId: string;
  sourceFileId: string;
  sourceFileName: string;
  evidenceType: string;
  label: string;
  originalValue: string;
  normalisedValue: string | null;
  currency: string | null;
  sourceLocation: SourceLocation;
  extractionMethod: ExtractionMethod;
  methodVersion: string;
  confidence: number | null;
  reviewStatus: EvidenceReviewStatus;
  reviewerCorrection: string | null;
  reviewerRationale: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  version: number;
  createdAt: string;
};

export type EvidenceReviewSummary = {
  id: string;
  evidenceItemId: string;
  actorName: string;
  previousStatus: EvidenceReviewStatus;
  decision: EvidenceDecision;
  previousNormalisedValue: string | null;
  resultingNormalisedValue: string | null;
  correction: string | null;
  rationale: string;
  evidenceVersion: number;
  occurredAt: string;
};

export type AuditEventSummary = {
  id: string;
  action: string;
  actorName: string;
  subjectType: string;
  subjectId: string;
  safeMetadata: Record<string, unknown>;
  occurredAt: string;
};

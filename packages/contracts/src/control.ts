export type ControlTransaction = {
  id: string;
  sourceFileId: string;
  evidenceItemId: string;
  side: "bank" | "ledger";
  sourceRow: number;
  date: string;
  reference: string;
  counterparty: string;
  amountMinor: number;
  currency: string;
};
export type MatchProposal = {
  id: string;
  bankTransactionId: string;
  ledgerTransactionId: string;
  bankReference: string;
  ledgerReference: string;
  method: "exact" | "tolerance";
  score: number;
  ruleVersion: string;
  reason: string;
  status: "proposed" | "accepted" | "rejected";
  version: number;
};
export type ControlException = {
  id: string;
  type: "duplicate" | "unmatched" | "supplier_change" | "rejected_match";
  severity: "low" | "medium" | "high";
  status: "open" | "in_review" | "resolved" | "converted";
  reason: string;
  sourceFileId: string;
  evidenceItemId: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  dueDate: string | null;
  resolutionDecision: string | null;
  caseHandoffId: string | null;
  version: number;
};
export type ControlJob = {
  id: string;
  fileName: string;
  evidenceType: string;
  status: string;
  stage: string;
  safeErrorCode: string | null;
  recoveryAction: string | null;
};
export type ControlSummary = {
  transactions: ControlTransaction[];
  proposals: MatchProposal[];
  exceptions: ControlException[];
  jobs: ControlJob[];
  latestExport: { id: string; version: number; checksumSha256: string } | null;
};

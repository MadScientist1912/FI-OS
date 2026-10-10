export type PreviewRole = "admin" | "lead" | "reviewer" | "auditor";
export const roles: Array<{
  value: PreviewRole;
  label: string;
  description: string;
}> = [
  {
    value: "admin",
    label: "Organisation Admin",
    description: "Users, policies and workspace setup",
  },
  {
    value: "lead",
    label: "Engagement Lead",
    description: "Portfolio ownership and final approval",
  },
  {
    value: "reviewer",
    label: "Reviewer",
    description: "Evidence, matches and exception review",
  },
  {
    value: "auditor",
    label: "Read-only Auditor",
    description: "Approved records and audit history",
  },
];
export const permissionFor = (
  role: PreviewRole,
  action: "manage" | "create" | "review" | "approve",
) =>
  (
    ({
      admin: ["manage", "create", "review"],
      lead: ["create", "review", "approve"],
      reviewer: ["review"],
      auditor: [],
    })[role] as string[]
  ).includes(action);
export const workspace = {
  id: "wsp_demo_001",
  clientName: "Synthetic Trading Ltd",
  reference: "DEMO-001",
  period: "Year ended 31 March 2026",
  owner: "Daniel Shah",
  status: "Under review",
  retention: "90-day controlled pilot",
  nextAction: "Review the supplier bank-detail exception",
  evidence: [
    {
      id: "EV-201",
      label: "Bank transaction",
      original: "12,500.00",
      normalised: "£12,500.00",
      source: "Bank · row 42 · Amount",
      method: "CSV transaction parser v1.0",
      confidence: "Deterministic",
      status: "Accepted",
    },
    {
      id: "EV-202",
      label: "Ledger transaction",
      original: "12500",
      normalised: "£12,500.00",
      source: "Ledger · row 88 · Debit",
      method: "CSV transaction parser v1.0",
      confidence: "Deterministic",
      status: "Unreviewed",
    },
    {
      id: "EV-203",
      label: "Revenue",
      original: "480,000",
      normalised: "£480,000.00",
      source: "P&L · row 12 · FY26",
      method: "Approved statement parser v1.0",
      confidence: "98%",
      status: "Accepted",
    },
    {
      id: "EV-204",
      label: "Net profit",
      original: "42,600",
      normalised: "£42,600.00",
      source: "P&L · row 28 · FY26",
      method: "Approved statement parser v1.0",
      confidence: "97%",
      status: "Accepted",
    },
  ],
  transactions: [
    {
      id: "TX-301",
      side: "Bank",
      date: "18 Mar 2026",
      reference: "INV-2038",
      counterparty: "Aster Components",
      amount: "£12,500.00",
      source: "EV-201",
    },
    {
      id: "TX-302",
      side: "Ledger",
      date: "18 Mar 2026",
      reference: "INV-2038",
      counterparty: "Aster Components",
      amount: "£12,500.00",
      source: "EV-202",
    },
  ],
  match: {
    id: "MAT-401",
    method: "Exact transaction match",
    score: "100%",
    rule: "CTRL-EXACT-001 v1.0",
    reason: "GBP amount, posting date and normalised reference agree exactly.",
    status: "Proposed",
  },
  exception: {
    id: "EXC-501",
    title: "Supplier bank-detail change",
    severity: "High",
    status: "Under review",
    owner: "Maya Evans",
    due: "8 April 2026",
    reason:
      "The stored bank-detail fingerprint changed immediately before payment. Independent verification is required.",
    evidence: ["EV-201", "EV-202"],
  },
  assessment: {
    id: "ASM-601",
    version: 1,
    status: "Under review",
    fields: [
      {
        label: "Revenue",
        value: "£480,000.00",
        source: "EV-203",
        status: "Accepted",
      },
      {
        label: "Net profit",
        value: "£42,600.00",
        source: "EV-204",
        status: "Accepted",
      },
    ],
    ratio: {
      label: "Net margin",
      value: "8.88%",
      formula: "(net profit / revenue) × 100",
      version: "ASSESS-RATIO-MARGIN-001 v1.0",
      inputs: ["EV-204", "EV-203"],
    },
    gap: "Provide aged receivables supporting the year-end balance.",
  },
  case: {
    id: "CASE-701",
    title: "Supplier bank details changed before payment",
    severity: "High",
    status: "Analysis",
    owner: "Maya Evans",
    due: "9 April 2026",
    events: [
      {
        time: "18 Mar 2026 · 08:40 UTC",
        text: "Bank details changed in the supplier record.",
        source: "EV-201",
      },
      {
        time: "18 Mar 2026 · 10:15 UTC",
        text: "Payment was posted to the ledger.",
        source: "EV-202",
      },
    ],
    narrative:
      "The supplied records indicate a bank-detail change before the payment. Independent contact verification remains outstanding; no conclusion should be drawn until that gap is resolved.",
  },
  audit: [
    {
      action: "Exception assigned",
      actor: "Maya Evans",
      subject: "EXC-501",
      time: "2 Apr 2026 · 10:30 UTC",
    },
    {
      action: "File processing completed",
      actor: "Maya Evans",
      subject: "synthetic-bank-march.csv",
      time: "2 Apr 2026 · 09:16 UTC",
    },
    {
      action: "Workspace created",
      actor: "Daniel Shah",
      subject: "DEMO-001",
      time: "2 Apr 2026 · 09:00 UTC",
    },
  ],
  usage: [
    { label: "Workspaces", used: 1, limit: 5 },
    { label: "File processing", used: 2, limit: 100 },
    { label: "Exports", used: 0, limit: 20 },
  ],
};
export const workspaces = [
  workspace,
  {
    id: "wsp_demo_002",
    clientName: "Northstar Retail Ltd",
    reference: "DEMO-002",
    period: "Year ended 30 June 2026",
    owner: "Daniel Shah",
    status: "Needs evidence",
    retention: "90-day controlled pilot",
    nextAction: "Upload the approved bank export",
    evidence: [],
    transactions: [],
    audit: [],
    usage: [],
  },
];
export const members = [
  {
    name: "Amelia Hart",
    email: "amelia@example.test",
    role: "Organisation Admin",
    status: "Active",
  },
  {
    name: "Daniel Shah",
    email: "daniel@example.test",
    role: "Engagement Lead",
    status: "Active",
  },
  {
    name: "Maya Evans",
    email: "maya@example.test",
    role: "Reviewer",
    status: "Active",
  },
  {
    name: "Oliver Reed",
    email: "oliver@example.test",
    role: "Read-only Auditor",
    status: "Active",
  },
  {
    name: "Former User",
    email: "disabled@example.test",
    role: "Reviewer",
    status: "Disabled",
  },
];

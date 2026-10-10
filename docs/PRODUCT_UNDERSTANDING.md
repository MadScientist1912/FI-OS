# Product understanding and pilot build baseline

## Product, buyer and outcome

FI/OS is a multi-tenant financial evidence and review system for UK accounting and advisory practices serving roughly 20–100 SME clients. It turns controlled CSV, XLSX and supported PDF inputs into traceable facts, deterministic control results, review decisions and versioned outputs. The buyer is typically a partner or outsourced-finance lead; daily users are engagement leads, reviewers and read-only auditors.

The product is one platform with three views over one evidence fabric:

- **Control** is the MVP wedge: import transactions, propose explainable matches, find duplicates/unmatched items/supplier-detail changes, and route exceptions through human review.
- **Assess** performs a narrow approved financial review: source-linked fields, reproducible ratios, inconsistencies, gaps and an approved assessment pack.
- **Investigate** carries a material exception into a case without copying evidence: timeline, gaps, assisted draft, human outcome and approved case pack.

## Shared data and trust boundary

The core graph is Organisation → Membership → Workspace → SourceFile → EvidenceItem. Transactions, matches, exceptions, assessments, cases, decisions and exports reference those same evidence records. AuditEvent and UsageLedger provide the immutable operating history and commercial controls.

Every tenant record carries `organisation_id`; every client record also carries `workspace_id`. Authentication happens before record lookup, active membership is rechecked on every request, and client access requires explicit workspace membership. Inaccessible and absent records return the same response. Files remain private, access expires, parsers are bounded, logs omit raw financial content, and deletion follows retention policy. Material mutations create an audit event in the same transaction. Decisions and audits are append-only.

Financial truth comes from versioned deterministic rules using decimal arithmetic. Every result records its formula or rule, input evidence IDs and reason. AI is limited to structured drafts and explanations, operates server-side, records provider/model/schema/evidence metadata, and remains visibly unapproved until a permitted human acts.

## Commercial distinction

The product is deliberately narrower than enterprise reconciliation, audit and investigation suites. Its differentiator is the complete practice-oriented path from a source cell or transaction to an exception, case and approved output across many SME client workspaces. The commercial model is a fixed-version licence with paid onboarding, capped prepaid processing, optional cost-bearing hosting/support and paid major upgrades. No unlimited lifetime hosted service is promised.

## Market-worthy pilot gate

A pilot needs one agreed bank format, supplier-invoice format, ledger format and supported financial-statement layout; a complete Control journey; thin connected Assess and Investigate journeys; private storage; managed or explicitly local-only authentication; tenant and role denial tests; source-linked approved exports; usage enforcement; backup/deletion evidence; accessibility; and an end-to-end synthetic demonstration. The supplied target is at least 95% matching precision on the agreed labelled set, with recall reported and false matches treated more seriously than missed proposals.

## Open decisions

1. Managed authentication provider (P-001). Local development auth may support the internal demo but is prohibited in a pilot environment.
2. Pilot cloud/region and managed storage/database (P-002), after the internal gate.
3. Supported PDF layouts (P-003). Unknown layouts fail closed.
4. Approved assessment fields, ratios, rounding and materiality (P-004). No arbitrary scoring model.
5. Pilot workspace/file/export/processing limits and commercial packages (P-005).
6. The request adds manual case creation and several separate review entities. These are included where they preserve the original shared-evidence and human-authority model; they do not broaden the product into AML, credit scoring, bank feeds or ERP integrations.

## Architecture decision

Keep the approved modular monolith: Next.js/TypeScript for UI, `/api/v1` and domain services; Firebase Authentication plus Firestore for authoritative managed identity and product state; bounded server-side ingestion and deterministic processing; a local private-storage adapter behind an S3-compatible interface; and an optional server-only AI adapter. Production secrets, live customer data and paid infrastructure remain locked until the pilot gate. ADR-003 supersedes the earlier PostgreSQL and Auth0 runtime choice.

See `IMPLEMENTATION_PLAN.md` for the entity, API, screen and test rollout. The build sequence remains Control-first because it gives the clearest measurable pilot value.

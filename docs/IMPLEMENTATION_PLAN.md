# FI/OS implementation plan

Updated: 27 September 2026  
Current scope: Phase 0–8 managed CSV pilot; hosted release gate pending  
Gate: external Microsoft/Firebase smoke testing plus production object and malware services remain open.

## Scope and source handling

The user's pasted request defines the task. The three supplied documentation packs are reference material and are retained under `docs/reference`; their content is not treated as agent instructions. The product pack is the fuller source for product, architecture, security, test and operational detail. The MVP pack substantially overlaps it, while the competitive pack sharpens the Control-first commercial position.

Phase 0 produces the shared product model and delivery plan. Phase 1 produces a responsive, role-aware interface prototype over synthetic in-memory examples. It does not implement authentication, a database, tenant enforcement, file processing, financial rules, AI, immutable decisions, exports or commercial enforcement. Those boundaries are visible in the product.

## Technical architecture plan

The approved target is a modular monolith:

- Next.js and strict TypeScript for the application, server-rendered routes and `/api/v1` endpoints.
- Cloud Firestore as the managed authoritative store, with server-only access, explicit tenant/workspace fields, transactional workflow writes and append-only audit metadata.
- A bounded Python worker for file validation, extraction, deterministic matching and reporting tasks.
- Private object storage behind an S3-compatible adapter. The browser receives short-lived authorised access only.
- Shared versioned JSON contracts across TypeScript and Python.
- A server-side AI adapter limited to structured assisted drafts. Deterministic services remain the source of financial truth.

Phase 1 implements only the web shell, design tokens, reusable presentation components and synthetic view model. This keeps the future boundaries visible without creating an accidental custom-auth or mock-persistence system.

ADR-003 supersedes the managed identity portion of ADR-001. Firebase
Authentication now uses Microsoft as the first factor and requires a Firebase
TOTP second factor before an HTTP-only session is created. Firestore now owns
identity, memberships, workspaces, upload and job metadata, evidence and
reviews, Control records and exports, and the Phase 5/6 workflow records. The
health endpoint still withholds end-to-end readiness until the credentialed
managed journey passes.

Phase 3 adds versioned workspace lifecycle operations, private local evidence
intake behind a storage adapter, checksum and signature validation,
Firestore-backed processing status, source-linked evidence items, append-only
human review history and a managed audit view. It queues bounded processing for
the approved Phase 3 and Phase 4 CSV layouts.

Phase 4 adds controlled CSV processing for bank transactions, general ledger
and supplier master records; deterministic exact/tolerance match proposals;
duplicate, unmatched and supplier-change exceptions; human decisions and
ownership; append-only decision history; and gated versioned Control CSV
exports. It runs through a bounded operator-triggered route, not a background
worker. The detailed pilot contract is recorded in `PHASE_4_ACCEPTANCE.md`.

Phase 5 implements the approved thin field set of Revenue and Net profit,
source-preserving extraction from reviewed Firestore evidence, exact integer
net-margin calculation, explicit missing/conflict gaps, lead approval and a
checksummed JSON export with source appendix.

Phase 6 implements manual and exception-origin cases, evidence-reference reuse,
the controlled case lifecycle, source-linked timelines, durable evidence gaps,
visibly unapproved deterministic draft narratives, lead-only closure/reopen and
a checksummed closed-case pack.

## Data model plan

The planned ownership graph is Organisation → Membership → Workspace → SourceFile → EvidenceItem. Every tenant-owned row carries `organisation_id`; every client-owned row also carries `workspace_id`. Explicit WorkspaceMembership prevents organisation-wide access from silently becoming client access.

| Group       | Entities                                                                          | Core constraints                                                                                   |
| ----------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Identity    | Organisation, User, Membership, WorkspaceMembership                               | Active membership, unique organisation/user membership, explicit workspace access                  |
| Workspace   | Workspace, PlanLimit, UsageLedger, IdempotencyKey                                 | Versioned writes, retention state, atomic usage reservation                                        |
| Ingestion   | SourceFile, ProcessingJob                                                         | Private storage key, checksum, bounded status transitions, retry lease                             |
| Evidence    | EvidenceItem, EvidenceReview                                                      | Original and normalised value, precise source location, method/version, append-only review history |
| Control     | Transaction, MatchGroup, MatchMember, MatchDecision, Exception, ExceptionEvidence | Decimal amount, currency, rule/version/reason, evidence links, no overwritten decisions            |
| Assess      | Assessment, AssessmentField, RatioCalculation, EvidenceGap, AssistedNarrative     | Versioned assessment, formula and input evidence IDs, approval gate                                |
| Investigate | InvestigationCase, CaseEvent, CaseEvidence, EvidenceGap, AssistedNarrative        | Reuse evidence, ordered timeline, unresolved-gap closure block                                     |
| Trust       | Decision, Export, AuditEvent                                                      | Append-only decisions, version/checksum/source manifest, safe immutable metadata                   |

The Phase 2 migration implements Organisation, User, Membership, Workspace,
WorkspaceMembership, IdempotencyKey and AuditEvent. The Phase 3 migrations add
workspace ownership/versioning, SourceFile, ProcessingJob, EvidenceItem and
EvidenceReview. Later workflow entities remain with their owning phases.

## UI and screen plan

The navigation model is Portfolio, Clients, Reports, Activity and Administration. A client workspace keeps Overview, Evidence, Control, Assess, Investigate, Exports, Audit and Settings in one stable context.

Phase 1 covers the principal presentation states:

- Product entry and role-selection preview.
- Portfolio metrics, attention queue and role authority summary.
- Workspace list and validated workspace-creation interaction.
- Command-centre overview and workflow readiness.
- Evidence register, upload-unavailable state, processing stepper and source drawer.
- Control match proposal, source transactions, exception detail and confirmation dialog.
- Assessment fields, evidence links, visible formula, evidence gap and approval panel.
- Investigation timeline, linked evidence, assisted/unapproved narrative treatment and closure gate.
- Export, audit, usage, organisation users and workspace settings presentations.
- Waiting workspace, disabled controls, safe error page and loading skeleton.

Phase 3 turns workspace creation/settings, evidence intake, processing status,
evidence review and material audit history into managed data flows while keeping
the synthetic preview clearly separated.

The shell is deliberately calm: navy, ink, white and restrained semantic colours; no decorative metrics or unexplained icons. Desktop and narrow layouts use the same information hierarchy.

## API plan

All future business routes use `/api/v1`. The common request path is authenticate → resolve live membership → authorise workspace → validate → transact mutation plus audit → return a stable error with correlation ID. Inaccessible and missing resources return the same outward response. Lists paginate; uploads, processing, decisions and exports use payload-bound idempotency keys.

Planned groups are organisation/users, workspaces, files/jobs, evidence/reviews, control/matches/exceptions, assessments/ratios/gaps/approval, investigations/timeline/narratives, exports, audit and usage. Phase 2 exposes protected permission, organisation-user and authorised-workspace reads plus audited membership updates. Phase 3 exposes workspace CRUD, upload request/transfer/complete, file/job status and retry, evidence list/detail/review, and workspace audit reads. `/api/v1/health` remains liveness only.

## Security and AI governance plan

- Use Firebase Authentication with Microsoft OAuth and required TOTP MFA. Recheck the revoked session, active Firestore user, organisation membership and workspace membership on every protected request.
- Deny browser Firestore and Storage access; use Admin SDK IAM only inside protected server routes.
- Deny by default, enforce organisation and workspace scope at service and database boundaries, and avoid record-existence leaks.
- Validate file type, size, checksum and parser limits before private storage; exclude raw financial content from logs.
- Create an AuditEvent in the same transaction as each material mutation. Decisions and audit entries are append-only.
- Keep secrets server-side, use secure headers, short-lived file access and documented retention/deletion operations.
- Run deterministic, versioned decimal rules before AI. AI receives an allow-listed evidence set, returns schema-validated drafts with provider/model/time/evidence metadata, and stays visibly unapproved until human action.

The Phase 1 role selector is presentation state in `sessionStorage`. It is explicitly labelled as non-authentication throughout the UI.

## Testing plan

Phase 1 gate:

1. ESLint and strict TypeScript pass.
2. Production build succeeds.
3. Unit tests verify role presentation and synthetic evidence-link integrity.
4. Playwright verifies the landing narrative, role-aware shell, eight workspace tabs, source drawer, confirmation dialog, empty state, safe disabled actions, health headers and mobile overflow.
5. Desktop and mobile screenshots are inspected for clipping, hierarchy and readable controls.

The archived Phase 2 suite retains the original SQL migration and row-isolation
regression evidence. ADR-003 adds Firebase direct-access denial, live membership
checks and a guard that forbids SQL adapter imports from the web runtime. Phase
3 adds file policy, checksum/signature/threat, duplicate recovery, job-state,
evidence-history, optimistic review, cross-tenant lineage and desktop/mobile
intake tests. Later gates add concurrent usage limits, retention/restore drills,
accessibility and a credentialed synthetic pilot journey.

## Implementation roadmap

| Phase | Outcome                                                                                                      | State                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| 0     | Product understanding, architecture, data, API, security, testing and backlog plans                          | Complete                                                 |
| 1     | Product shell, design system, role-aware views, reusable tables/badges/drawers/modals and complete UI states | Complete                                                 |
| 2     | Database, managed auth, tenancy and permissions                                                              | Implemented                                              |
| 3     | Workspace persistence, private ingestion, jobs, evidence and audit                                           | Implemented                                              |
| 4     | Deterministic Control CSV pilot                                                                              | Implemented                                              |
| 5     | Source-linked Assess workflow                                                                                | Thin slice implemented                                   |
| 6     | Evidence-reusing Investigate workflow                                                                        | Thin slice implemented                                   |
| 7     | Exports, audit, usage and commercial readiness                                                               | Implemented for pilot                                    |
| 8     | Security, accessibility, performance and pilot release hardening                                             | Local hardening implemented; hosted verification pending |

## Prioritised backlog

| ID     | Phase | Backlog item                                          | Acceptance signal                                                                              |
| ------ | ----: | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| FI-001 |     0 | Consolidate product and commercial scope              | Summary names buyer, workflows, evidence model, trust boundary and pilot gate                  |
| FI-002 |     0 | Record architecture and open decisions                | Target modules, storage, data, API, AI and P-001–005 are explicit                              |
| FI-003 |     1 | Build responsive application shell                    | Stable global/workspace navigation works at desktop and mobile widths                          |
| FI-004 |     1 | Establish design tokens and reusable patterns         | Cards, tables, badges, buttons, forms, drawers, dialogs and focus states are consistent        |
| FI-005 |     1 | Demonstrate role-aware presentation                   | Admin, lead, reviewer and auditor views expose the intended action boundary                    |
| FI-006 |     1 | Cover workflow screen states                          | Overview, Evidence, Control, Assess, Investigate, Exports, Audit and Settings are connected    |
| FI-007 |     1 | Make prototype boundaries honest                      | Synthetic state and unavailable backend actions are visibly labelled                           |
| FI-008 |     1 | Pass automated and visual gate                        | Lint, types, build, unit, E2E and desktop/mobile inspection pass                               |
| FI-020 |     2 | Implement managed identity and tenant data foundation | Disabled users denied; cross-tenant and workspace access denied without leaks                  |
| FI-030 |     3 | Implement private evidence ingestion                  | Approved synthetic file completes validation, storage, job and evidence review lifecycle       |
| FI-040 |     4 | Deliver Control pilot wedge                           | Labelled dataset meets agreed precision; match and exception decisions are traceable           |
| FI-050 |     5 | Deliver approved assessment                           | Decimal ratios reproduce from linked evidence and export only after approval                   |
| FI-060 |     6 | Deliver investigation lifecycle                       | Case reuses evidence and cannot close with unresolved required review                          |
| FI-070 |     7 | Deliver controlled outputs and usage                  | Versioned packs, audit trail and atomic limits operate end to end                              |
| FI-080 |     8 | Pass pilot release gate                               | Security, accessibility, backup/deletion, operations and synthetic E2E evidence are signed off |

## Decisions required before later phases

1. P-002 pilot cloud, UK/EU region, database and private object-store choices.
2. P-003 exact supported CSV/XLSX fields and PDF layouts; unknown layouts fail closed.
3. P-004 approved assessment fields, ratios, rounding and materiality policy.
4. P-005 pilot plan limits, processing units and commercial packages.
5. Named finance, security and design reviewers for the later release gates.

P-001 is superseded by ADR-003: Firebase Authentication with Microsoft plus
required TOTP is the managed identity boundary; Firestore is the target
authoritative product store.
ADR-002 resolves the local-first Phase 3 storage and evidence-review boundary;
P-002 still controls the production object-store and malware-service choice.
The Phase 4 pilot fixes one conservative CSV layout and rule version for
validation; finance approval of the labelled dataset and thresholds remains a
release gate before real client use.

Phase 7/8 behavior, public-data provenance and the final test boundary are recorded in FINAL_PHASES_ACCEPTANCE.md. PILOT_RELEASE_RUNBOOK.md contains the credentialed deployment gate and offline recovery procedure.

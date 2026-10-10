# Backlog and Acceptance

## 1. Priority definitions

| Priority | Meaning |
|---|---|
| P0 | Required to pass the controlled-pilot gate |
| P1 | Valuable after P0 is stable; not required for first pilot |
| P2 | Build only after paid proof |

## 2. P0 implementation backlog

### Epic A - Foundation

| ID | Outcome | Acceptance evidence | Dependency |
|---|---|---|---|
| FI-001 | Repository and automated checks | Local build, lint, type and test commands pass | None |
| FI-002 | Application shell and design tokens | Global navigation and responsive page shell demonstrated | FI-001 |
| FI-003 | Shared contracts and database package | Versioned schema used by web and worker | FI-001 |
| FI-004 | Decision and documentation structure | Current architecture, scope and test documents present | FI-001 |

### Epic B - Identity and tenancy

| ID | Outcome | Acceptance evidence | Dependency |
|---|---|---|---|
| FI-010 | Organisation, user, membership and role models | Migrations and unit tests | FI-003 |
| FI-011 | Managed authentication | Sign-in, sign-out and disabled-user behaviour | FI-010 |
| FI-012 | Client workspace lifecycle | Authorised create, view, archive and delete | FI-010 |
| FI-013 | Tenant-scoped access layer | Cross-tenant denial tests | FI-010 |
| FI-014 | Initial audit service | Identity and workspace events recorded | FI-010 |

### Epic C - Ingestion and evidence

| ID | Outcome | Acceptance evidence | Dependency |
|---|---|---|---|
| FI-020 | Private upload workflow | Approved file accepted; unsafe file rejected | FI-012, FI-013 |
| FI-021 | Processing job lifecycle | Visible progress, retry and failure state | FI-020 |
| FI-022 | CSV/XLSX normalisation | Approved fixture becomes transactions | FI-021 |
| FI-023 | Supported PDF extraction | Approved field set extracted or safely rejected | FI-021 |
| FI-024 | Evidence lineage model | Source location and method persisted | FI-022, FI-023 |
| FI-025 | Evidence viewer and corrections | Accept, correct and unsupported flows audited | FI-024 |
| FI-026 | Retention and deletion | Deleted source inaccessible and excluded | FI-020 |

### Epic D - Control

| ID | Outcome | Acceptance evidence | Dependency |
|---|---|---|---|
| FI-030 | Exact matching | Golden exact-match tests pass | FI-022 |
| FI-031 | Tolerance matching | Approved date and amount tolerance tests pass | FI-030 |
| FI-032 | Duplicate and unmatched exceptions | Expected labelled exceptions generated | FI-030 |
| FI-033 | Supplier-detail change alert | Change fixture generates explained alert | FI-022 |
| FI-034 | Match and exception review | Decisions, corrections and audit demonstrated | FI-032 |
| FI-035 | Control dashboard | Metrics reconcile to underlying records | FI-034 |
| FI-036 | Control export | Versioned export contains evidence references | FI-035 |

### Epic E - Assess

| ID | Outcome | Acceptance evidence | Dependency |
|---|---|---|---|
| FI-040 | Approved field extraction | Accuracy and source-link evaluation | FI-024 |
| FI-041 | Financial ratios | Decimal calculations with formula and input IDs | FI-040 |
| FI-042 | Inconsistency questions and gaps | Conflicting fixture produces review items | FI-040 |
| FI-043 | Assessment approval | Final status blocked until authorised approval | FI-041, FI-042 |
| FI-044 | Assessment export | Approved version and source appendix present | FI-043 |

### Epic F - Investigate

| ID | Outcome | Acceptance evidence | Dependency |
|---|---|---|---|
| FI-050 | Exception-to-case conversion | Evidence reused without duplication | FI-034 |
| FI-051 | Case lifecycle and assignment | Valid and invalid state transitions tested | FI-050 |
| FI-052 | Source-linked timeline | Timeline events open original evidence | FI-050 |
| FI-053 | Evidence-gap checklist | Required, received and waived states audited | FI-051 |
| FI-054 | Assisted draft narrative | Unapproved status and sources visible | FI-052 |
| FI-055 | Case approval and closure | Outcome, rationale and approver required | FI-053, FI-054 |
| FI-056 | Case-pack export | Versioned approved pack generated | FI-055 |

### Epic G - Integration and release

| ID | Outcome | Acceptance evidence | Dependency |
|---|---|---|---|
| FI-060 | Integrated workspace navigation | All workflows use one workspace | D, E, F |
| FI-061 | Portfolio attention queue | Counts reconcile and actions open correct record | FI-060 |
| FI-062 | Usage and limit ledger | New processing stops safely at limit | FI-060 |
| FI-063 | Monitoring and diagnostics | Failed jobs and errors diagnosable without raw data | FI-021 |
| FI-064 | Backup, restore and deletion proof | Release evidence recorded | FI-026 |
| FI-065 | Security and accessibility review | No critical defect; major accessibility paths usable | All P0 |
| FI-066 | Pilot release candidate | End-to-end and gate checklist approved | All P0 |

## 3. P1 backlog

- Bulk low-risk exception review
- Saved control configurations
- Assessment templates
- User invitations
- Branded exports
- Portfolio trend summaries
- Additional prepaid usage purchase flow
- Improved operational analytics

## 4. P2 backlog

- Bank and ERP integrations
- Multi-currency workflow
- Advanced anomaly models
- Configurable workflow builder
- Customer API
- Single sign-on
- Automated regulatory reporting
- Mobile application

## 5. Ticket acceptance template

Each ticket record must state:

- Business outcome
- Included and excluded behaviour
- Observable acceptance criteria
- Permission requirements
- Audit event requirements
- Error and recovery behaviour
- Data migration impact
- Required tests
- Documentation impact
- Manual verification, if any

## 6. Definition of done

A ticket is complete only when:

- Acceptance criteria are demonstrated.
- Relevant lint, type, unit and integration checks pass.
- Financial behaviour has golden-dataset coverage where applicable.
- Tenant and role behaviour is verified.
- Error states are safe and understandable.
- Source lineage is retained.
- Audit events are present.
- Documentation is updated.
- No restricted customer data appears in code, logs or fixtures.
- A founder reviews the complete change.

## 7. Scope-change control

No P1 or P2 ticket enters active work while a blocking P0 acceptance criterion remains unresolved unless both founders record the reason, revenue impact, risk and schedule impact in the decision log.

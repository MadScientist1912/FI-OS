# Product Requirements

## 1. Roles and permissions

| Capability | Organisation Admin | Engagement Lead | Reviewer | Read-only Auditor |
|---|---:|---:|---:|---:|
| Manage organisation users | Yes | No | No | No |
| Create client workspace | Yes | Yes | No | No |
| Upload evidence | Yes | Yes | Yes | No |
| Correct extracted values | Yes | Yes | Yes | No |
| Review matches and exceptions | Yes | Yes | Yes | View |
| Create investigation case | Yes | Yes | Yes | No |
| Approve final output | Yes | Yes | No | No |
| Export approved pack | Yes | Yes | Yes | View only if granted |
| View audit history | Yes | Yes | Limited to workspace | Yes |
| Change retention policy | Yes | No | No | No |

Permissions are additive only through an approved role. No user may assign a role higher than their own authority.

## 2. Functional requirements

### Identity and tenancy

| ID | Requirement | Priority |
|---|---|---|
| FR-001 | The system shall authenticate users using a managed identity service. | P0 |
| FR-002 | The system shall associate each user with one organisation and one or more roles. | P0 |
| FR-003 | The system shall enforce organisation and workspace access on every protected operation. | P0 |
| FR-004 | The system shall prevent disabled users from authenticating or using active sessions. | P0 |
| FR-005 | The system shall record authentication, role and membership events. | P0 |

### Client workspaces

| ID | Requirement | Priority |
|---|---|---|
| FR-010 | An authorised user shall create a client workspace with name, reference, owner and retention policy. | P0 |
| FR-011 | The workspace shall display Evidence, Control, Assess, Investigate, Exports and Audit tabs. | P0 |
| FR-012 | The workspace shall display workflow status, unresolved reviews and the next action. | P0 |
| FR-013 | The system shall support archive and deletion subject to policy. | P0 |

### File ingestion and evidence

| ID | Requirement | Priority |
|---|---|---|
| FR-020 | Users shall upload only approved CSV, XLSX and supported PDF files within configured limits. | P0 |
| FR-021 | The system shall validate type, size, checksum and malware status before processing. | P0 |
| FR-022 | Files shall be stored privately and accessed through expiring authorised requests. | P0 |
| FR-023 | Processing shall expose waiting, validating, processing, needs-input, completed, warning and failed states. | P0 |
| FR-024 | Each evidence item shall retain an original value, normalised value, source location, method and review status. | P0 |
| FR-025 | Users shall accept, correct or mark an evidence item unsupported. | P0 |
| FR-026 | Corrections shall preserve the original value and create an audit event. | P0 |

### Control

| ID | Requirement | Priority |
|---|---|---|
| FR-030 | The system shall normalise approved transaction files using decimal money types. | P0 |
| FR-031 | The system shall create exact match proposals using approved amount, date and reference rules. | P0 |
| FR-032 | The system shall support explicitly configured tolerances. | P0 |
| FR-033 | Every match proposal shall include a method, score, reason and source transactions. | P0 |
| FR-034 | The system shall identify duplicates, unmatched items and supplier-detail changes. | P0 |
| FR-035 | Reviewers shall accept, reject, correct, comment and assign exceptions. | P0 |
| FR-036 | Reviewers shall convert an exception into a case without duplicating source evidence. | P0 |

### Assess

| ID | Requirement | Priority |
|---|---|---|
| FR-040 | The system shall extract only the approved pilot field set. | P0 |
| FR-041 | Each extracted field shall display confidence, source and review state. | P0 |
| FR-042 | Approved ratios shall expose formula, inputs and calculation version. | P0 |
| FR-043 | Missing or conflicting inputs shall become evidence gaps or review questions. | P0 |
| FR-044 | Final assessment status shall require an authorised approval decision. | P0 |

### Investigate

| ID | Requirement | Priority |
|---|---|---|
| FR-050 | A case shall record originating exception, owner, severity, status and due date. | P0 |
| FR-051 | The system shall build a timeline from selected source-linked events. | P0 |
| FR-052 | Reviewers shall manage required, received and missing evidence. | P0 |
| FR-053 | An assisted narrative shall remain editable and visibly unapproved. | P0 |
| FR-054 | Closing a case shall require outcome, rationale and approver. | P0 |

### Decisions, exports and usage

| ID | Requirement | Priority |
|---|---|---|
| FR-060 | Material reviewer decisions shall be append-only and attributable. | P0 |
| FR-061 | Draft exports shall carry a draft watermark. | P0 |
| FR-062 | Approved exports shall include version, date, source appendix and approval identity. | P0 |
| FR-063 | The system shall record every export event. | P0 |
| FR-064 | The system shall meter files, transactions, storage and model usage against licence limits. | P1 |
| FR-065 | Reaching a limit shall block new processing without removing existing work. | P1 |

## 3. Non-functional requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-001 | Tenant isolation | No cross-organisation data access |
| NFR-002 | Auditability | Every material action recorded with actor, subject and time |
| NFR-003 | Reproducibility | Deterministic rules return the same result for unchanged inputs |
| NFR-004 | Money precision | Decimal arithmetic only |
| NFR-005 | Accessibility | WCAG 2.2 AA target |
| NFR-006 | Recoverability | Backup and restore procedure tested before pilot |
| NFR-007 | Data deletion | Policy-driven deletion verified before pilot |
| NFR-008 | Processing resilience | Bounded retries and visible dead-letter state |
| NFR-009 | Observability | Errors, job state and security events are diagnosable |
| NFR-010 | AI traceability | Provider, model version, source references and review state retained |

## 4. Core user stories

### Workspace setup

- As an engagement lead, I can create a client workspace so that all work is isolated and attributable.
- As an administrator, I can control access so that reviewers see only approved client data.

### Evidence review

- As a reviewer, I can trace an extracted value to a page, sheet, row or cell so that I can verify it.
- As a reviewer, I can correct a value without overwriting the original so that the audit trail remains defensible.

### Control review

- As a reviewer, I can understand why two records were matched so that I can approve or reject the proposal.
- As a reviewer, I can see high-severity exceptions first so that material issues are addressed quickly.

### Assessment and investigation

- As an engagement lead, I can verify the inputs behind a ratio before approval.
- As an investigator, I can open a case from an exception and reuse its evidence.
- As an approver, I can prevent unreviewed assisted text from becoming a final output.

## 5. Acceptance policy

A requirement is accepted only when the observable behaviour, error behaviour, permissions, audit event and relevant automated tests are demonstrated. Interface appearance alone is not acceptance.

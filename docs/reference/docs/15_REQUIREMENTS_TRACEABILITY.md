# Requirements Traceability

## 1. Purpose

This traceability map connects the product outcome to implementation epics, screens, data entities and test evidence. A row is complete only when the linked behaviour is implemented and the test evidence passes.

| Product outcome | Requirements | Backlog | Screens | Core entities | Test evidence |
|---|---|---|---|---|---|
| Secure organisation and workspace | FR-001 to FR-013 | FI-010 to FI-014 | UI-001 to UI-003, UI-010 | Organisation, User, Membership, Workspace, AuditEvent | E2E-01 and tenant denial suite |
| Approved evidence upload | FR-020 to FR-023 | FI-020 to FI-023 | UI-011, UI-012 | SourceFile, ProcessingJob | E2E-02 and unsafe-file tests |
| Source-linked evidence review | FR-024 to FR-026 | FI-024, FI-025 | UI-013 | EvidenceItem, Decision, AuditEvent | Extraction and source-location evaluation |
| Transaction matching | FR-030 to FR-033 | FI-030, FI-031 | UI-020, UI-021 | Transaction, MatchGroup, MatchMember | Golden matching dataset and E2E-03 |
| Explainable exceptions | FR-034 to FR-036 | FI-032 to FI-036 | UI-022, UI-023 | Exception, ExceptionEvidence, Decision | Duplicate, unmatched and supplier-change fixtures |
| Financial assessment | FR-040 to FR-044 | FI-040 to FI-044 | UI-030, UI-031 | Assessment, AssessmentField, EvidenceGap | E2E-04 and calculation unit tests |
| Investigation case | FR-050 to FR-054 | FI-050 to FI-056 | UI-040 to UI-042 | Case, CaseEvent, EvidenceGap, Decision | E2E-05 and lifecycle tests |
| Versioned approved export | FR-060 to FR-063 | FI-036, FI-044, FI-056 | UI-004, UI-050 | Export, Decision, AuditEvent | E2E-06 and checksum verification |
| Usage and licence control | FR-064, FR-065 | FI-062 | UI-006 | UsageLedger, Organisation | Limit reached and existing-work access test |
| Integrated portfolio workflow | FR-011, FR-012 | FI-060, FI-061 | UI-002, UI-010 | Workspace and derived status views | Portfolio count reconciliation test |

## 2. Non-functional traceability

| Requirement | Design control | Verification |
|---|---|---|
| NFR-001 Tenant isolation | Tenant-scoped access functions and database policies | Cross-organisation read, write, export and delete denied |
| NFR-002 Auditability | Append-only AuditEvent service | Material action coverage report |
| NFR-003 Reproducibility | Versioned deterministic rules | Same input and version produce identical output |
| NFR-004 Money precision | Decimal types throughout | Boundary, rounding and large-value tests |
| NFR-005 Accessibility | Semantic components and design tokens | Keyboard, contrast, label and 200 percent zoom review |
| NFR-006 Recoverability | Backup and isolated restore procedure | Recorded restore test |
| NFR-007 Data deletion | Retention-aware lifecycle and storage deletion | Deleted data inaccessible and excluded from new outputs |
| NFR-008 Processing resilience | Leases, bounded retries and dead-letter state | Timeout and retry-exhaustion tests |
| NFR-009 Observability | Structured safe logging and status views | Correlation from user error to job and audit event |
| NFR-010 AI traceability | Versioned provider adapter and evidence IDs | Output record contains model, schema, sources and review state |

## 3. MVP release evidence index

| Evidence ID | Evidence item | Owner | Required before pilot |
|---|---|---|---|
| EV-001 | Build, lint and type-check results | Engineering founder | Yes |
| EV-002 | Unit and contract test report | Engineering founder | Yes |
| EV-003 | Financial golden-data results | Both founders | Yes |
| EV-004 | Tenant and role denial results | Engineering founder | Yes |
| EV-005 | End-to-end workflow recording or report | Both founders | Yes |
| EV-006 | Extraction and source-link evaluation | Both founders | Yes |
| EV-007 | Backup, restore and deletion result | Engineering founder | Yes |
| EV-008 | Accessibility review | Both founders | Yes |
| EV-009 | Known-defect register | Engineering founder | Yes |
| EV-010 | Pilot terms, users, limits and contacts | Finance and product founder | Yes |
| EV-011 | Release decision and version | Both founders | Yes |

## 4. Change-control rule

When a requirement changes, update its requirement ID, linked ticket, screen, data entity, test and release evidence. Do not close a change only because the interface appears correct.


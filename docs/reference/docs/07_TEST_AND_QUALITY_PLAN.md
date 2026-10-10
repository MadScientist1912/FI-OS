# Test and Quality Plan

## 1. Quality objective

Prove that the integrated workflow is accurate, source-linked, tenant-isolated, recoverable and controlled by human review. Feature completion without test evidence does not satisfy the MVP gate.

## 2. Test layers

| Layer | Coverage | Runs |
|---|---|---|
| Static | Formatting, linting, type checks and secret detection | Every change |
| Unit | Financial rules, permissions, calculations and normalisation | Every change |
| Contract | Web-worker schemas, API payloads and structured assisted output | Every change |
| Integration | Database, storage, jobs, parser and exports | Every merge |
| End-to-end | Upload through approval and export | Daily and release |
| Security | Tenant isolation, file handling, access and secret exposure | Every merge and release |
| Evaluation | Extraction, matching, lineage and unsupported claims | Scheduled and release |
| Recovery | Retry, deletion, backup and restore | Before pilot |

## 3. Financial golden datasets

Version-controlled synthetic datasets must include:

- Exact one-to-one matches
- One-to-many and many-to-one matches
- Date and amount tolerances
- Rounding boundaries
- Multiple currencies rejected or explicitly handled
- Duplicates and near-duplicates
- Reversals and refunds
- Missing and conflicting references
- Supplier bank-detail changes
- Incorrect extracted values
- Conflicting documents
- Missing investigation evidence
- Unsupported file and document layouts

Every pilot defect becomes a permanent synthetic or properly anonymised regression case.

## 4. Matching evaluation

### Metrics

- Precision of proposed matches
- Recall against labelled valid matches
- False-match value and count
- Unmatched value and count
- Reviewer acceptance rate
- Review time per 1,000 records

### Pilot target

At least 95% precision on the agreed labelled match set. Recall is reported rather than hidden, and false matches are treated as more severe than missed proposals.

## 5. Extraction evaluation

Measure field-level exact or tolerance accuracy, source-location correctness, unsupported-layout rejection and human-correction rate.

An extracted value is successful only when both the value and the source reference are correct.

## 6. End-to-end scenarios

### E2E-01 Client onboarding

Create organisation member, create workspace, verify role access and display empty-state next action.

### E2E-02 Evidence processing

Upload an approved data pack, observe processing, inspect evidence source and correct one value.

### E2E-03 Control review

Generate matches and exceptions, approve a valid match, reject an invalid match and assign an exception.

### E2E-04 Assessment

Review extracted fields, calculate approved ratios, resolve an evidence gap and approve the assessment.

### E2E-05 Investigation

Convert an exception into a case, create timeline, complete evidence checklist, approve outcome and export case pack.

### E2E-06 Audit and export

Verify every material step appears in the audit trail and the approved export contains version and approval identity.

## 7. Negative and error scenarios

- Invalid file type and oversized file
- Duplicate upload
- Malware or suspicious file
- Parser timeout or malformed content
- Worker retry exhaustion
- Expired source or export link
- Unauthorised workspace identifier
- Disabled user session
- Missing ratio input
- Assisted output without valid evidence
- Usage limit reached
- File deleted during queued processing
- Model provider unavailable

## 8. Security test register

| Area | Minimum test |
|---|---|
| Tenant isolation | Cross-organisation read, write, export and delete denied |
| Role boundary | Reviewer cannot administer users or approve final output |
| File access | Private, authorised and expiring only |
| Injection | Spreadsheet formulas, document instructions and malicious strings treated safely |
| Logging | Secrets and raw financial content absent |
| Session | Disabled and expired sessions rejected |
| Deletion | Deleted source unavailable and excluded from new outputs |

## 9. Performance targets for pilot

Targets are measured on the agreed pilot data pack rather than invented enterprise scale.

- Main authenticated pages: useful content visible within 3 seconds under pilot load
- API read operations: 95th percentile below 1 second where no background job is required
- Upload status: visible within 2 seconds of accepted transfer
- Background job: progress state available throughout processing
- Tables: usable with the agreed maximum pilot row count
- Export: completes within agreed operational timeout or provides background status

## 10. Release evidence pack

Before pilot approval, retain:

- Test run summary and commit identifier
- Golden-dataset versions and results
- Known defects and severity
- Tenant-isolation results
- Dependency and secret scan results
- Backup and restore result
- Deletion test result
- Accessibility review
- Manual workflow demonstration notes
- Founder approval record

## 11. Definition of quality complete

- Acceptance behaviour demonstrated
- Relevant unit, integration and end-to-end tests pass
- Error states visible and recoverable
- Permission and tenant behaviour verified
- Source lineage complete
- Audit events present
- Documentation updated
- No restricted customer data in repository, logs or fixtures
- Founder reviews the complete change

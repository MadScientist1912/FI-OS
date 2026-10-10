# Data Model and API Surface

## 1. Tenancy rule

Every tenant-owned record contains `organisation_id`. Every client-owned record also contains `workspace_id`. These values are enforced in access functions and database queries, not added only as interface filters.

## 2. Core entities

| Entity | Purpose | Essential fields |
|---|---|---|
| Organisation | Paying customer | id, name, status, timezone, limits |
| User | Authenticated person | id, identity_provider_id, status |
| Membership | User role within organisation | organisation_id, user_id, role, status |
| Workspace | Client engagement | organisation_id, client_name, owner_id, period, retention_policy, status |
| SourceFile | Uploaded evidence | workspace_id, type, checksum, size, storage_key, status |
| ProcessingJob | Background work | file_id, type, status, lease, attempts, error_code |
| EvidenceItem | Source-linked fact | file_id, original_value, normalised_value, location, method, confidence, status |
| Transaction | Normalised financial record | workspace_id, date, amount, currency, counterparty, reference, evidence_item_id |
| MatchGroup | Proposed reconciliation | workspace_id, method, score, reason, status, reviewer_id |
| MatchMember | Transaction in a match | match_group_id, transaction_id, side, contribution |
| Exception | Control issue | workspace_id, rule_code, severity, reason, status, owner_id |
| ExceptionEvidence | Evidence linked to exception | exception_id, evidence_item_id, relationship |
| Assessment | Versioned financial review | workspace_id, version, status, created_by, approved_by |
| AssessmentField | Extracted or calculated field | assessment_id, code, value, formula, method_version, status |
| Case | Investigation | workspace_id, originating_exception_id, owner_id, severity, status, due_date |
| CaseEvent | Timeline event | case_id, occurred_at, description, evidence_item_id, status |
| EvidenceGap | Missing information | subject_type, subject_id, description, status, requested_at |
| Decision | Human outcome | subject_type, subject_id, decision, rationale, user_id, timestamp |
| Export | Versioned output | subject_type, subject_id, version, status, checksum, storage_key |
| AuditEvent | Immutable history | actor_id, action, subject_type, subject_id, timestamp, safe_metadata |
| UsageLedger | Capacity accounting | organisation_id, category, quantity, source_id, timestamp |

## 3. Relationship view

```mermaid
erDiagram
    ORGANISATION ||--o{ MEMBERSHIP : has
    ORGANISATION ||--o{ WORKSPACE : owns
    WORKSPACE ||--o{ SOURCE_FILE : receives
    SOURCE_FILE ||--o{ EVIDENCE_ITEM : produces
    WORKSPACE ||--o{ TRANSACTION : contains
    WORKSPACE ||--o{ EXCEPTION : raises
    EXCEPTION ||--o| CASE : opens
    WORKSPACE ||--o{ ASSESSMENT : versions
    CASE ||--o{ CASE_EVENT : contains
```

## 4. Evidence lineage contract

Every extracted, calculated or generated material output retains:

- Source file ID
- Page, sheet, row, cell or bounding box when available
- Original value
- Normalised value
- Parser, rule or model method
- Method version
- Confidence for probabilistic operations
- Review status
- Reviewer identity and timestamp

An output without required lineage may be displayed only as unsupported or as an evidence gap.

## 5. Money and time handling

- Monetary values use decimal database and application types.
- Currency is explicit and required where money is present.
- Original imported text is retained separately.
- Normalisation rules are versioned.
- Timestamps are stored in UTC.
- Dates without a time retain their source timezone or reporting context.
- Calculation results record formula and input IDs.

## 6. State models

### Processing job

`waiting -> validating -> processing -> completed`

Alternative terminal or intervention states: `needs_input`, `completed_with_warnings`, `failed`, `deleted`.

### Evidence item

`unreviewed -> verified | corrected | unsupported -> superseded`

### Exception

`open -> assigned -> under_review -> confirmed | false_positive | resolved`

An exception can create a case before resolution.

### Assessment

`draft -> needs_evidence | under_review -> approved | rejected -> superseded`

### Case

`open -> triage -> evidence_required | analysis -> awaiting_approval -> closed`

A closed case may become `reopened` through an authorised decision.

## 7. API surface

The final route syntax can change. Responsibilities and access controls may not.

### Workspaces

| Operation | Purpose |
|---|---|
| Create workspace | Establish client engagement and policy |
| List workspaces | Return authorised client list and status |
| Get workspace | Return client overview |
| Update workspace | Change approved metadata or owner |
| Archive/delete | Apply retention-aware lifecycle operation |

### Files and evidence

| Operation | Purpose |
|---|---|
| Request upload | Authorise file metadata and private transfer |
| Complete upload | Verify checksum and create processing job |
| Get processing status | Return safe job progress and errors |
| List evidence | Filter by file, type, status and workflow use |
| Get source view | Return authorised time-limited source access |
| Review evidence | Accept, correct or mark unsupported |
| Delete file | Apply policy and invalidate future use |

### Control

| Operation | Purpose |
|---|---|
| Generate matches | Run versioned deterministic rules |
| List matches | Filter by method, score and status |
| Decide match | Accept, reject or correct with rationale |
| List exceptions | Filter by type, severity, owner and age |
| Decide exception | Confirm, false-positive or resolve |
| Convert to case | Create case with linked evidence |

### Assess and Investigate

| Operation | Purpose |
|---|---|
| Create assessment version | Start controlled review snapshot |
| Calculate approved metrics | Run versioned calculations |
| Review assessment field | Accept or correct with evidence |
| Submit/approve assessment | Enforce role and completeness checks |
| Create/update case | Manage authorised case lifecycle |
| Manage evidence gaps | Request, receive or waive with reason |
| Approve case outcome | Record outcome, rationale and approver |

### Export, audit and usage

| Operation | Purpose |
|---|---|
| Create export | Generate versioned draft or approved pack |
| Download export | Authorised, expiring access and audit event |
| Query audit | Filter safe audit records |
| Get usage | Display purchased limits and consumption |

## 8. Error response rules

- Use stable machine-readable error codes.
- Give a safe user-facing explanation and recovery action.
- Never expose stack traces, storage keys, raw SQL or model-provider internals.
- Return the same not-found response for unauthorised and absent tenant records.
- Record security-relevant denial events without leaking the target record.
- File-processing errors identify the stage without reproducing sensitive content.

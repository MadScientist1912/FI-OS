# API Contract Examples

## 1. Purpose

These examples illustrate the intended API shape. They are design contracts for implementation and testing, not deployed endpoint documentation.

## 2. Common response metadata

Successful and failed responses include a correlation identifier. Paginated collections also include a cursor and result limit. Protected resources never expose internal storage keys, SQL details, model-provider messages or the existence of inaccessible tenant records.

## 3. Create workspace

```http
POST /api/v1/workspaces
Idempotency-Key: 7adf1c7e-...
Content-Type: application/json
```

```json
{
  "client_name": "Synthetic Trading Ltd",
  "client_reference": "DEMO-001",
  "reporting_period_end": "2026-03-31",
  "owner_user_id": "usr_demo_lead",
  "retention_policy_code": "pilot_90_days"
}
```

```json
{
  "data": {
    "workspace_id": "wsp_demo_001",
    "status": "draft",
    "next_action": "upload_evidence"
  },
  "correlation_id": "cor_01"
}
```

## 4. Request file upload

```http
POST /api/v1/workspaces/wsp_demo_001/files/upload-request
```

```json
{
  "evidence_type": "bank_transactions",
  "file_name": "synthetic_bank_march.csv",
  "mime_type": "text/csv",
  "size_bytes": 24821,
  "checksum_sha256": "example-checksum"
}
```

The response returns a short-lived authorised upload operation and a file identifier. It does not return a permanent public URL.

## 5. Processing status

```json
{
  "data": {
    "job_id": "job_demo_101",
    "status": "needs_input",
    "stage": "column_mapping",
    "safe_error_code": "REQUIRED_COLUMN_UNMAPPED",
    "recovery_action": "Map transaction reference and resubmit"
  },
  "correlation_id": "cor_02"
}
```

## 6. Evidence item

```json
{
  "evidence_item_id": "ev_demo_201",
  "file_id": "fil_demo_001",
  "type": "transaction",
  "original_value": "18,500.00",
  "normalised_value": "18500.00",
  "currency": "GBP",
  "source_location": {
    "kind": "spreadsheet_cell",
    "sheet": "Transactions",
    "row": 42,
    "column": "Amount"
  },
  "method": "csv_transaction_parser",
  "method_version": "1.0.0",
  "review_status": "unreviewed"
}
```

## 7. Match proposal decision

```http
POST /api/v1/matches/mat_demo_301/decisions
Idempotency-Key: e017c562-...
```

```json
{
  "decision": "accepted",
  "rationale": "Amount and verified reference match the supplier invoice",
  "expected_version": 3
}
```

The service verifies organisation, workspace, role, record version and source membership before appending the decision and audit event.

## 8. Convert exception to case

```json
{
  "exception_id": "exc_demo_401",
  "title": "Supplier bank details changed before payment",
  "severity": "high",
  "owner_user_id": "usr_demo_reviewer",
  "due_date": "2026-09-30"
}
```

The resulting case references the existing exception and evidence records. It must not duplicate the original source file or transaction.

## 9. Safe error response

```json
{
  "error": {
    "code": "RESOURCE_NOT_FOUND",
    "message": "The requested resource is unavailable",
    "recovery_action": "Return to the authorised workspace list"
  },
  "correlation_id": "cor_03"
}
```

The same external response is used when the resource is absent or belongs to another organisation. Security-relevant details are recorded only in protected audit and diagnostic records.

## 10. Contract-test requirements

- Requests reject unknown or malformed critical fields.
- Money values are strings using an approved decimal format.
- Dates and timestamps follow documented ISO formats.
- Enum values are versioned and validated.
- Idempotent operations return the existing outcome when the key and payload match.
- Reusing an idempotency key with a conflicting payload fails safely.
- Every tenant resource is authorised before it is returned or changed.
- Error responses contain no stack traces, storage keys, SQL or raw customer content.


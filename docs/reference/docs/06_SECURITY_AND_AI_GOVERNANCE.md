# Security, Privacy and AI Governance

## 1. Security objective

Protect financial evidence, prevent cross-tenant access, preserve a defensible audit trail and keep all assisted conclusions under human authority.

The internal MVP uses synthetic or safely anonymised data. Live customer data is prohibited until the pilot release gate is approved.

## 2. Data classification

| Class | Examples | Required handling |
|---|---|---|
| Public | Product marketing and public documentation | Normal access controls |
| Internal | Roadmap, synthetic tests and architecture notes | Private repository and team access |
| Confidential | Pilot terms, customer contacts and usage records | Restricted role-based access |
| Restricted financial | Uploaded ledgers, statements, extracted values and case evidence | Tenant isolation, private storage, encryption, audit and retention |
| Secret | Credentials, API keys and signing material | Secret store only; never source control or logs |

## 3. Tenant isolation

### Required controls

- Authenticate before resolving a customer record.
- Resolve organisation membership and role for every protected operation.
- Require `organisation_id` on all tenant records.
- Require `workspace_id` on all client records.
- Apply tenant filters in shared database access functions.
- Use database-enforced row isolation where supported and testable.
- Return non-disclosing responses for inaccessible records.
- Test horizontal and vertical privilege escalation.

### Required denial tests

- User from Organisation A cannot list, read, update, export or delete Organisation B records.
- Reviewer cannot perform administrator or approver actions.
- Disabled user cannot use an existing session.
- Expired file and export links cannot be reused.
- Guessed identifiers do not reveal record existence.

## 4. File security

- Approved extension and MIME-type allowlist
- Maximum file and archive size
- Malware scanning before processing
- Checksum and duplicate detection
- Private storage only
- Expiring authorised access
- Parser time and memory limits
- No active document execution
- Safe handling of malformed spreadsheets and PDFs
- Retention and deletion state visible to authorised users

Raw files and extracted customer data must not appear in application logs.

## 5. Secrets and environments

- Local secrets remain outside source control.
- Pilot secrets use a managed secret store.
- Development and pilot credentials are separate.
- No production credential is available to local tests.
- Privileged credentials have named owners and rotation procedures.
- Access is removed immediately when a founder, contractor or user leaves.

## 6. Audit requirements

Audit events are append-only and cover:

- Sign-in, failed sign-in and sign-out
- User, role and workspace changes
- Upload, processing, download and deletion
- Evidence acceptance, correction and unsupported decisions
- Match and exception outcomes
- Assessment and case state changes
- Final approvals and rejections
- Export creation and download
- Retention and financial-rule changes
- Usage-limit changes and overrides

Audit metadata must be sufficient to explain an action without copying restricted source content.

## 7. Privacy and retention

Before a live pilot:

- Define controller and processor responsibilities.
- Document processing purposes and data categories.
- Set workspace retention and deletion rules.
- Define data-subject request handling where applicable.
- Record model-provider and infrastructure subprocessors.
- Confirm whether the ICO fee is required.
- Execute pilot and data-processing terms.
- Test deletion from application, storage and backup lifecycle.

## 8. AI responsibility boundary

### Permitted assisted functions

- Extract fields from approved document types
- Explain deterministic rule results in plain language
- Suggest source-linked inconsistencies and questions
- Draft a case chronology from selected evidence
- Draft a report narrative for human editing

### Prohibited autonomous functions

- Lending, credit or insurance decisions
- Payment blocking or release
- Suspicious activity report filing
- Case closure
- Inventing missing financial values
- Removing a source reference
- Presenting a suggestion as approved fact
- General-model training on customer data

## 9. AI output record

Every material assisted output stores:

- Provider and model identifier
- Model or configuration version
- Generation timestamp
- Structured input references, not uncontrolled copied context
- Output schema version
- Supporting evidence IDs
- Confidence or uncertainty indication when applicable
- Human review state
- Reviewer correction and final decision

## 10. Prompt-injection and document-content risk

Uploaded content is untrusted data. Instructions embedded in files must never change application behaviour, request credentials, invoke tools or override policies. Extraction passes operate under fixed schemas and treat document text as content only.

## 11. Pilot security gate

Pilot release requires:

- No unresolved critical or high-severity security defect
- Tenant-isolation test suite passing
- File-security tests passing
- Secret scan clean
- Audit coverage demonstrated
- Deletion and retention verified
- Backup and restore tested
- Model data-flow reviewed
- Incident contacts and procedure approved
- Customer terms signed

## 12. Incident minimum procedure

1. Stop affected processing or access.
2. Preserve safe logs and audit evidence.
3. Determine organisations, workspaces and data involved.
4. Rotate affected credentials.
5. Notify the designated founder and customer contact according to terms.
6. Correct the defect and add a regression test.
7. Record root cause, impact and prevention action.

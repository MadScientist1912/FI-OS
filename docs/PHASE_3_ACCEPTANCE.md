# Phase 3 acceptance gate

Phase 3 establishes durable workspaces, private file intake, processing status,
source-linked evidence review and material audit history. Phase 4 control logic
has not started.

## Workspace lifecycle

- [x] Authorised administrators and leads can create durable workspaces.
- [x] Workspace detail reads require explicit active workspace membership.
- [x] Leads can update name, period and owner with optimistic version checks.
- [x] Archive preserves retained records and requires an explicit confirmation.
- [x] Create, update and archive mutations are payload-bound and idempotent.
- [x] Managed overview counts files, open jobs, evidence and pending reviews.

## Private source intake

- [x] CSV, XLSX and PDF metadata are allowlisted with configurable size limits.
- [x] Browser and server SHA-256 checks detect altered transfers.
- [x] Server checks declared size, content type and file signature.
- [x] The local threat guard rejects the standard antivirus test marker.
- [x] Upload tokens are random, hashed at rest, scoped to one file and expire.
- [x] Private storage rejects path traversal and exposes no permanent public URL.
- [x] Active duplicate files are rejected; failed transfers can be corrected and
      re-registered.
- [x] Upload and completion actions create safe audit metadata.

## Processing jobs

- [x] Verified files create one durable, idempotent processing job.
- [x] Waiting, validating, processing, needs-input, completed, warning and failed
      states are constrained by the database and typed contracts.
- [x] The UI shows stage, progress, safe error code and a recovery action.
- [x] Retry validates state, attempt limit and optimistic job version.
- [x] Phase 3 queues work without claiming Phase 4 parsing or financial results.

## Evidence and audit

- [x] Evidence items preserve original and normalised values, currency, source
      file, structured location, method/version, confidence and review status.
- [x] Workspace and source composite foreign keys prevent cross-workspace links.
- [x] Reviewers and leads can accept, correct, reject or mark evidence
      unsupported with a required rationale.
- [x] Auditor access is read-only.
- [x] Corrections preserve the original value and every previous reviewed value.
- [x] Evidence reviews and audit events reject update and delete operations.
- [x] Evidence decisions use payload-bound idempotency and optimistic versions.
- [x] Managed evidence detail and audit history return safe, non-cacheable data.

## Verification

- [x] ESLint passes.
- [x] Strict TypeScript passes.
- [x] Production build passes without dynamic storage-tracing warnings.
- [x] Unit, integration and security tests pass.
- [x] PostgreSQL-compatible migration tests cover tenant isolation, composite
      ownership, evidence history and stale review denial.
- [x] Desktop and mobile Playwright tests pass for upload validation, safe
      recovery, job retry, role restrictions and protected API boundaries.
- [x] Desktop and mobile evidence/settings screenshots were visually reviewed.
- [ ] A credentialed Auth0 and PostgreSQL smoke test requires deployment
      credentials and approved callback URLs.
- [ ] Real client uploads require an encrypted managed store and production
      malware scanner; local preview remains synthetic-only.

Phase 4 is gated on review of this checklist.

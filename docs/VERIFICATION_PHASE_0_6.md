# Phase 0 through Phase 6 verification

Updated: 27 September 2026

## Final results

| Check | Result | Evidence |
| --- | --- | --- |
| Documentation understanding | Pass | Product, architecture, data, UI, API, security/AI, test and roadmap plans recorded |
| ESLint | Pass | No lint errors in the final source tree |
| Strict TypeScript | Pass | `tsc --noEmit` completed successfully |
| Production build | Pass | Next.js 16.3.5 compiled the Firebase session boundary, Firestore routes, Phase 5/6 workflows and earlier protected routes |
| Unit, integration and security tests | 40 passed | Earlier phases plus Firebase direct-access denial, no SQL web-runtime imports, strict Phase 5 CSV parsing, exact ratios/gaps/approval and Phase 6 lifecycle/gap/closure/narrative rules |
| Browser tests | 53 passed, 1 expected project skip | Desktop/mobile regression, Control panel formatting, and Phase 4 protected API authentication and origin checks |
| Historical SQL regression | Pass | All four superseded SQL migrations still run in PGlite, preserving evidence for the original row-isolation design without creating a web runtime dependency |
| Firebase browser boundary | Pass by inspection and build | Firestore and Storage rules deny browser reads/writes; product records use protected Admin SDK routes |
| Production dependency audit | 2 moderate transitive advisories | Current `uuid` advisory is reached only through Firebase Admin's optional Google Cloud Storage client; `npm audit fix` cannot update it within the published dependency range |
| Visual review | Pass | Earlier screens and the managed Control queue, register and review dialog checked at desktop and iPhone-sized widths with synthetic fixture data |

The expected Playwright skip is the mobile-only overflow assertion omitted from
the desktop project. The all-route sweep still renders every product page in
both projects and checks page-level horizontal overflow.

## Phase 5 and 6 findings

- Firebase Authentication uses the Microsoft provider and requires a verified
  TOTP second factor before exchanging an ID token for the application session.
- The login flow renders the TOTP QR locally and supports Microsoft
  Authenticator without sending the setup secret to a QR service.
- Firestore now owns identity, memberships, workspaces, upload and job metadata,
  evidence and reviews, assessment and case records. Browser rules deny direct
  database and object access.
- Phase 5 preserves approved field confidence and source locations, calculates
  net margin in exact integer basis points, creates missing/conflict gaps and
  gates checksummed source-appended export on lead approval.
- Phase 6 reuses evidence IDs, enforces case transitions, audits evidence-gap
  changes, labels source-generated narratives unapproved, and requires outcome,
  rationale and approver before checksummed case-pack export.

## Phase 4 findings

- Controlled processing imports bank, ledger and supplier CSVs with stable
  Firestore document IDs, bounded bulk writes and an atomic final job/audit
  commit so interrupted work can be retried safely.
- Unique exact and bounded tolerance proposals require unambiguous counterparts
  on both sides. Duplicates and unmatched rows become reviewable exceptions.
- Later matches close prior unmatched exceptions with an append-only event.
- Supplier account pairs are HMAC fingerprinted; account changes generate a
  high-severity exception without storing raw bank details in Control records.
- Match and exception review uses version checks and append-only history.
- Versioned CSV export is gated on completed jobs and closed review, includes
  source identifiers and checksum, and records creation and downloads in audit.
- Malformed or unsupported sources receive safe `needs_input` recovery; the
  operator-triggered processor has a bounded retry count.

## Phase 3 findings

- Workspace create, read, update and archive operations are durable, tenant
  scoped, permission checked, idempotent and audited. Version checks stop stale
  updates.
- Upload reservations bind a file name, approved MIME type, exact byte count,
  SHA-256 checksum, private object key, hashed token and expiry to one workspace.
- Transfer verifies the authenticated tenant before the file lookup, then checks
  token, expiry, size, MIME, checksum, signature and the local threat marker.
- Active duplicate checksums are rejected. A failed integrity transfer no longer
  blocks the user from registering a corrected copy.
- Files are written outside the public application tree through a storage
  adapter. Local production use fails closed unless explicitly enabled.
- Processing jobs constrain their states and retry transitions, preserve safe
  error codes and recovery actions, and stop after the configured attempt limit.
- Evidence items preserve the source file, original and normalized values,
  currency, source location, extraction method/version and confidence.
- Human evidence decisions require a reviewer rationale. Corrections retain the
  original value and previous normalized values in an append-only history.
- Evidence review uses optimistic versions and payload-bound idempotency, so a
  stale or repeated request cannot silently overwrite another decision.
- Source-file, job, evidence and review documents carry organisation and
  workspace scope. Browser rules deny direct access, while protected server
  services recheck membership before resolving records.
- Workspace, upload, job and evidence actions append safe audit metadata without
  file contents, evidence values or reviewer rationale.
- Managed APIs respond with `private, no-store`, a correlation identifier and
  safe recovery text. Guessed resource identifiers are not resolved before
  authentication.

## Earlier security and regression evidence

- The access corpus matched 32,769 expected decisions: 14,645 allowed, 7,539
  denied for excess privilege and 10,585 concealed at the resource boundary.
- The archived 20-organisation, 160-workspace PostgreSQL dataset still passes
  its original row-level-security regression under a restricted role; current
  product access uses the Firestore server boundary described above.
- Microsoft owns first-factor credential entry. Firebase verifies Microsoft plus
  TOTP and the server rechecks revoked session, user, organisation membership
  and workspace membership state on each protected request.
- The last active organisation administrator cannot be disabled or demoted.
- All Phase 1 routes remain responsive and free of browser exceptions. Dialog
  focus, Escape close, trigger focus restoration and selected source lineage
  continue to pass.

## Scope and external prerequisites

Phase 5 and 6 are implemented as thin Firestore pilot slices. A finance reviewer
must approve the Phase 5 field template, labelled rule dataset and thresholds
before real-client financial decisions. The narrative generator is a
deterministic source template; no external AI provider is configured.

A credentialed Microsoft OAuth, Firebase TOTP, revoked-session and IAM smoke
test needs deployment credentials and the client tenant. All product records,
including Control decisions and chunked exports, use Firestore; private source
bytes remain behind the storage adapter. The health endpoint therefore reports
`configured_unverified`, and the project must not set
`FIO_FIREBASE_MANAGED_JOURNEY_READY=true` until the full managed journey passes.

The local storage implementation satisfies the documented development adapter
boundary. A real customer environment needs an encrypted persistent volume or
S3-compatible implementation, tested backup and restore, and a managed malware
scanner. The built-in signature and antivirus marker checks are a local safety
baseline. Do not use real client files in synthetic preview mode.

The access corpus uses the published scale of the Kaggle Amazon.com Employee
Access Challenge but contains no copied competition rows. Provenance and counts
are recorded in `docs/PHASE_2_DATASET_TEST_REPORT.md`.

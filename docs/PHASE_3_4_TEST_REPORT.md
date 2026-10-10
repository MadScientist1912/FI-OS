# Phase 3 and Phase 4 test report

Date: 18 September 2026

## Result

The available local tests pass. No regression was found in the tested Phase 3
intake/evidence path or the Phase 4 Control pilot. The authenticated managed
journey has not been exercised against a live PostgreSQL service and Auth0.

| Check | Result | Scope |
| --- | --- | --- |
| Strict TypeScript | Pass | Entire repository (`tsc --noEmit`) |
| ESLint | Pass | Entire repository |
| Unit, integration and security | 31 passed | Includes all four migrations in PostgreSQL-compatible PGlite |
| Desktop/mobile browser | 53 passed, 1 expected skip | Chromium desktop and iPhone-sized Chromium; the skip is a mobile-only assertion in the desktop project |
| Production build | Pass | Next.js 16.3.5 compiled every product and protected API route |
| Live preview smoke | Pass | Evidence, Control and Settings pages return 200 on port 3108; unauthenticated file and Control APIs return 401 |

## Phase 3 evidence

- File policy tests cover approved CSV metadata and bytes, size/type/signature
  mismatch, SHA-256 integrity, the local threat marker and guarded job-state
  recovery.
- Database integration tests cover source reservation and completion, active
  duplicate handling, failed-job retry, source-linked evidence, corrections,
  immutable review history, stale review denial and tenant row isolation.
- Browser tests cover synthetic CSV intake, unsupported-file recovery,
  needs-input queue recovery, auditor read-only presentation, authentication
  before resource lookup and cross-origin mutation denial.

## Phase 4 evidence

- Rule tests cover signed minor-unit parsing, invalid dates and layouts,
  supplier detail validation, unique exact/tolerance matches, duplicate
  ambiguity, supplier HMAC fingerprints and CSV formula escaping.
- Database integration tests process bank, ledger and supplier fixtures through
  the controlled job handler. They verify source row lineage, proposals,
  duplicate/unmatched and supplier-change exceptions, later match resolution,
  replay behavior, safe needs-input status, append-only history, cross-workspace
  foreign-key rejection and tenant isolation.
- Browser tests verify the Control preview at desktop and mobile sizes,
  exception-panel spacing, protected resource authentication and cross-origin
  mutation denial.

## Environment limit

The preview runs in synthetic demo mode. Its health endpoint reports
`readiness: not_configured` for managed access. PostgreSQL is not listening on
port 5432; Docker Desktop is installed but its daemon did not start in this
environment. Auth0 credentials are also not configured. Consequently, these
checks do not establish a credentialed browser journey through real upload,
processing, reviewer decisions and export, nor do they certify real client
data or the production storage/malware services. That journey remains the
deployment smoke test for the managed pilot.

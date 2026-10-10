# Phase 7 and 8 implementation and test evidence

Updated: 3 October 2026. Scope: the managed CSV pilot and synthetic preview.

## Implemented behavior

Phase 7 adds a workspace export centre for Control CSV, approved assessment JSON
and closed investigation JSON. Saved packs are immutable application snapshots
with versions, source references, reviewer history and SHA-256 checksums. Download
verifies the stored checksum and appends an audit event. Creation is tenant and
role checked, payload-bound idempotent, and transactionally metered. The earlier
on-demand assessment/case export routes now direct callers to the versioned
centre. The latest 100 versions per output type are displayed.

The organisation administration page displays cumulative pilot allowances and
recent usage entries. Administrators can change allowances with an audited
transaction; a new limit cannot be below recorded usage. Default allowances are
25 created workspaces, 500 MiB reserved uploads, 250 initial jobs and 500 exports.
These are operational pilot limits, not payment collection or recurring billing.
Reservations consume upload allowance even when an upload expires or fails;
retrying a job does not consume another initial-job allowance. Usage starts with
the new ledger: existing managed organisations need an offline baseline before
limits are relied on commercially.

Audit history uses stable cursor pagination, including a document-ID tie-breaker
for events with the same timestamp. Heavy upload, processing and export requests
have a per-user, per-organisation budget of 30 per minute. Budget counters contain
hashed identities, counts and TTL expiry, not financial content.

Phase 8 adds bounded streaming uploads, source checksum verification immediately
before parsing, a private Firebase Storage adapter and a clamd INSTREAM adapter.
Production upload fails closed without a configured malware scanner. Local
signature screening remains development-only. Firestore processing locks
serialize Control imports; individual bulk-write failures are observed, and
retries preserve existing evidence and decisions. Evidence-review counters are
updated transactionally. Assessments now block approval for zero revenue,
incompatible currencies or changed reviewed evidence. Closed investigations
reject changes until authorised reopening.

Microsoft login uses in-memory browser token persistence; after creating the
HTTP-only server session it signs out the client SDK. The server requires the
Microsoft provider and the specific TOTP factor. Browser origin checks reject
cross-site mutation requests.

Offline maintenance supports AES-256-GCM encrypted workspace backups,
retention deletion and scoped restoration. Deletion requires archive state,
an explicit expired retention date, no legal hold and no unfinished jobs.
Deleting/restoring workspaces are inaccessible. Source bytes, evidence, review
history and saved export records are included in backup; deletion and restoration
append safe audit records. This utility is limited to 15,000 documents and
50 MB of source bytes per offline snapshot. See `PILOT_RELEASE_RUNBOOK.md`.

## Public datasets and evaluation scope

### UCI Online Retail

Source: [UCI Online Retail](https://archive.ics.uci.edu/dataset/352/online+retail),
Chen, D. (2015), DOI 10.24432/C5BW33, CC BY 4.0.
Downloaded workbook SHA-256:
`43465a06f2ccf7c8b5bd2892bc7defb52f97487934fe93b16ae4c3936424676d`.

All 541,909 source rows were inspected by a read-only adaptation script.
The versioned CSV contains 1,994 rows: 1,800 regular rows, 150 cancellations,
40 zero values and all four fractional-penny cases. Quantity × unit price is
calculated with decimal arithmetic and rounded HALF_UP to pennies. Original
invoice/stock identifiers and Excel row numbers preserve lineage. Customer IDs
and product descriptions are omitted.

There is no genuine bank counterpart or fraud ground truth in this dataset.
Tests generate bank counterparts and alter 200 amounts outside the tolerance.
On that explicitly labelled fixture: 1,794 expected matches, 1,794 proposals,
100% precision, 100% recall, zero false matches and zero false-match value.
This establishes deterministic behavior on the test construction; it does not
establish production reconciliation or fraud-detection accuracy. Fifty additional
generated datasets exercise ambiguity, currency and date boundaries.

The seven-run local matcher timing report is saved in
`.local/reports/public-data-results.json` for 1,994 rows on each side under Node
24.19.0. The latest measurement is recorded in `VERIFICATION.md`. This is an
in-process rule benchmark, not a hosted API latency or concurrent-user capacity
measurement.

### Apple FY2024

Source: [Apple's published FY2024 financial statements](https://www.apple.com/newsroom/pdfs/fy2024-q4/FY24_Q4_Consolidated_Financial_Statements.pdf),
page 1, twelve months ended 28 September 2024. Annual GAAP total net sales
391,035 million USD and net income 93,736 million USD were manually normalized
to the approved CSV layout. Exact minor-unit calculations produce 23.97% net
margin. The Firestore test executes upload, processing, evidence acceptance,
assessment creation, submission, approval, export and verified download.
This exercises CSV processing, not automated PDF extraction.

Dataset provenance is versioned in `tests/datasets/public`; downloads, detailed
logs, screenshots and machine-generated reports remain in ignored `.local`.

## Verification and release boundary

Use `VERIFICATION.md` for the final recorded test counts, dependency audit and
build result. The suites cover unit/integration/security behavior, Firestore and
scanner protocol behavior, and desktop/mobile browser regression.

Browser tests cover the synthetic UI, protected-route rejection, desktop/mobile
layout and automated WCAG A/AA checks across all eight workspace tabs. They found
and fixed a ratio-card contrast failure and missing progressbar semantics.
Screenshots were visually inspected. Automated accessibility checks do not
replace assistive-technology testing by a named reviewer.

Firestore tests use real Admin SDK transactions against a local demo emulator
with generated authenticated principals. They exercise tenant/workspace roles,
concurrent quota requests, idempotent exports, stable audit pagination,
anonymous-rule denial, competing Control imports, immutable versions, tamper
rejection, unfinished-source review rejection, corrupted-source processing
rejection, legal holds, deletion and encrypted backup/restore. Scanner tests
exercise the protocol against a local fixture server; they do not certify an
installed ClamAV engine or its signature feed.

The credentialed Microsoft/TOTP browser journey, revoked-session check, hosted
Firestore/Storage IAM, real scanner, hosted backup policy and deployment latency
remain the managed-pilot release gate. The preview must remain labelled synthetic
and readiness must not be marked ready until that evidence is recorded.

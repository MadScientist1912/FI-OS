# Phase 4 Control pilot acceptance

Updated: 18 September 2026. Phase 4 implements a bounded deterministic
Control workflow over private, screened CSV files in a managed workspace.
The synthetic role preview remains separate from authenticated records.

## Implemented boundary

- [x] One approved bank/ledger layout (`date,reference,counterparty,amount,currency`)
      and one supplier layout (`supplier_id,account_number,sort_code,effective_date`).
      Unknown layouts, invalid dates/amounts, malformed UTF-8 and oversized
      datasets fail closed to a safe `needs_input` job state.
- [x] At most 2,000 data rows are parsed per file. Amounts are parsed as signed
      integer minor units without floating-point input arithmetic.
- [x] Imported rows retain their private source file, exact row number and
      deterministic evidence item. Supplier account numbers and sort codes are
      fingerprinted with a server-side HMAC key; only a masked last four is
      displayed in evidence.
- [x] Unique exact and tolerance proposals include both transaction IDs,
      method, score, version and reason. Tolerance requires the same normalized
      reference/currency, a difference of at most 50 minor units and three
      calendar days. Ambiguous counterparts do not get proposals.
- [x] Duplicate and unmatched transactions, changed supplier payment details
      and rejected matches create exceptions with source lineage.
- [x] Match decisions require reviewer rationale and optimistic version;
      decision history is append-only. Exceptions support comments, assignment
      to an active reviewer/lead with due date, resolution, reopening and a
      retained Investigate handoff record. Events and material actions are
      audited; later automatic matching leaves a resolution event.
- [x] Leads can create versioned, SHA-256 checked CSV exports only after all
      Control jobs finish and all proposals/exceptions are reviewed. Downloads
      are tenant-scoped and audited. Formula-like CSV text is escaped.
- [x] New Control tables have forced row-level security and workspace-scoped
      foreign keys. API mutations require a live session, workspace permission,
      same-origin request and payload-bound idempotency key.
- [x] Managed Control presents queue, proposals, exceptions, source register,
      reviewer actions, safe errors and export gate at desktop and narrow widths.

## Verification

- [x] Strict TypeScript, ESLint and Next.js production build pass.
- [x] All 31 unit, integration and security tests pass, including Phase 4 rule,
      PostgreSQL-compatible migration, source lineage, tenant isolation,
      duplicate ambiguity, supplier-change and safe failure fixtures.
- [x] Desktop/mobile Phase 4 browser checks pass; the managed queue, register
      and review dialog were visually inspected with synthetic fixture data.
- [ ] A credentialed Auth0 and live PostgreSQL smoke test requires deployment
      credentials and an available database host.
- [ ] A labelled finance dataset and threshold sign-off are required before
      customer-facing financial decisions. The tested fixtures are synthetic.

## Pilot limits and later phases

Processing is triggered by an authorised user from the Control screen; this is
not a background worker. The pilot accepts only the two published CSV layouts.
XLSX/PDF intake can retain a file but Control processing marks these formats as
unsupported. The Phase 4 handoff record does not claim the Phase 6 case
workflow. Production use also requires the Phase 3 external storage, malware,
backup and credentialed integration gates.

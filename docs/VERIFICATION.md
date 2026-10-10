# Phase 0 through Phase 8 local verification

Updated: 3 October 2026. This report covers the managed CSV pilot implementation
and synthetic browser preview. It is not a hosted production certification.

## Final checks

| Check                                     | Result                             | Evidence                                                                                                                     |
| ----------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Unit, integration and security regression | 45 passed                          | Parsing, exact ratios, permissions, tenancy, lifecycle, ingestion policy, generated/public data and historical SQL isolation |
| Firestore and scanner protocol            | 13 passed                          | Admin SDK against a loopback demo emulator, generated principals, local private test storage and scanner fixture server      |
| Browser regression                        | 75 passed, 1 expected desktop skip | Desktop/mobile workflow paths, layout, protected API rejection, download and automated WCAG A/AA checks                      |
| Strict TypeScript and ESLint              | Passed                             | Entire application, services, scripts and tests                                                                              |
| Production build                          | Passed                             | Next.js 16.3.8 compiled all routes and completed its TypeScript check                                                        |
| Clean dependency installation             | Passed                             | `npm ci --ignore-scripts` from the regenerated lockfile, followed by all checks above                                        |
| Production dependency audit               | 0 advisories                       | Fresh `npm audit --omit=dev` on 3 October 2026                                                                               |
| Development dependency audit              | 5 advisories: 3 high, 2 moderate   | Firebase CLI's `braces`/`chokidar` and Pub/Sub/OpenTelemetry chains; no critical advisory                                    |
| Production HTTP startup                   | Passed (5 checks)                  | Compiled server, managed mode, demo access disabled, no deployment credentials                                               |

Detailed output, data metrics and screenshots are saved under ignored
`.local/reports`. Earlier Phase 0–6 evidence is archived in
[VERIFICATION_PHASE_0_6.md](VERIFICATION_PHASE_0_6.md); its dependency counts and
storage notes are historical, not current release claims. The expected browser
skip is a mobile-only assertion omitted from the desktop project. All eight
workspace tabs were checked by axe in both projects; desktop/mobile export
screenshots were visually inspected. Automated checks do not replace manual
assistive-technology review.

The compiled production server was also started with managed mode selected and
demo authentication disabled. `scripts/verify-production-boundary.mjs` passed
all five HTTP checks; its report is `.local/reports/production-http-smoke.json`.
The login page correctly reports missing configuration, and health reports
`not_configured` with the credentialed smoke test still required.

The lockfile pins Next.js 16.3.8 and Firebase JS 12.19.0, with explicit overrides
for gRPC 1.14.5, `uuid`, brace expansion and FTP security patches. The remaining
development advisories are [unbounded recursive brace patterns](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
(no published patch) and [OpenTelemetry baggage allocation](https://github.com/advisories/GHSA-8988-4f7v-96qf)
(the patched major version is outside the CLI's published dependency range).
They are not in the production dependency audit. Keep the emulator loopback-only
and use trusted paths/configuration; developer-toolchain review remains open.
No audit result by itself establishes application security.

## Service scenarios

The Firestore suite exercises upload registration, stored-byte processing,
evidence acceptance, concurrent assessment creation, approval, immutable export
and checksummed download using Apple's published FY2024 values. It also covers:

- Concurrent cumulative quotas, free idempotent replay and failed-request rollback.
- Organisation/workspace role isolation, disabled membership and anonymous rule denial.
- Case gaps, approval/closure gates, reopening and preservation of earlier exports.
- UCI-derived Control ingestion, matching, repeated processing, decisions and CSV export.
- Competing Control jobs, processing locks and review blocked until source completion.
- Stored-byte corruption rejected before financial or Control evidence is created.
- Export tampering rejected and stable audit pagination with tied timestamps.
- Legal holds, expired retention, encrypted backup, deletion, scoped restore and corruption denial.
- Per-user/per-organisation heavy-operation request budgets.
- clamd INSTREAM framing, clean verdicts, threat/unknown reply rejection and production fail-closed configuration.

Service tests use generated authenticated principals. They do not exercise a real
Microsoft login, TOTP enrollment or a credentialed hosted browser journey.

## Public and generated data

Source provenance, adaptation, licences and committed CSV fixtures are in
`tests/datasets/public` and [FINAL_PHASES_ACCEPTANCE.md](FINAL_PHASES_ACCEPTANCE.md).

- UCI Online Retail: all 541,909 workbook rows inspected; 1,994 selected actual
  transaction rows tested, including cancellations, zeros and fractional pennies.
- Generated bank counterparts with 200 altered amounts: 1,794 expected matches,
  1,794 proposals, zero false matches and zero false-match value. Precision and
  recall are both 100% for this construction. The source has no real matching or
  fraud ground truth, so these are fixture results, not production accuracy.
- Fifty further generated datasets exercise unique/ambiguous counterparts,
  currency, date, sign and amount boundaries.
- Apple FY2024 annual GAAP Revenue and Net profit: exact minor-unit calculation
  yields a source-linked 23.97% margin. Values were manually adapted into CSV;
  automated PDF extraction is outside this test.
- The seven-run local matcher benchmark is recorded in
  `.local/reports/public-data-results.json`. The final seven-run p95 was 401 ms;
  it measures an in-process matcher under Node 24.19.0, not hosted API latency.

## Release boundary

Phase 7 implements versioned outputs, audit and cumulative pilot allowances.
Phase 8 implements local hardening, private Firebase Storage integration,
fail-closed malware integration, accessibility fixes and offline maintenance.
Assess and Investigate remain the documented, narrow CSV pilot workflows;
there is no configured external AI provider or payment/billing service.

The following checks require the deployment owner and configured services:

1. Microsoft/Firebase Identity Platform and TOTP enrollment, login, revoked
   sessions, lead/reviewer/auditor accounts and the hosted upload-to-export journey.
2. Hosted Firestore/Storage rules, indexes, IAM, approved region and private-bucket access.
3. A real malware engine/signature feed, threat detection and scanner downtime.
4. Hosted backups, a restore drill, retention policy and measured recovery objectives.
5. Hosted load/latency, assistive-technology review and named finance/security sign-off.

No credentialed hosted journey has been run. The preview remains synthetic.
Managed readiness must stay unverified until the
[pilot release runbook](PILOT_RELEASE_RUNBOOK.md) is completed. Do not set
`FIO_FIREBASE_MANAGED_JOURNEY_READY=true` based on emulator or preview results.

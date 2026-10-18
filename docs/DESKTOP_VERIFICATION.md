# FI/OS desktop preview verification

Recorded: 10 October 2026. This is local acceptance of an unsigned Windows
preview and commercial test-mode code, not a real paid client deployment.

## Desktop usability correction — 18 October 2026

The original preview deliberately disabled all live controls because no service
endpoints or licence keys were configured. That did not establish a usable
desktop workspace, and its internet-related copy obscured the actual cause.

The replacement `0.2.0-preview.2` includes a separate static, synthetic workspace
and an enabled **Open sample workspace** button. Its build produces 24 static
pages from the existing preview components, with an allowlisted asset manifest.
It runs through a private application protocol; there is no Node/Next server to
start, no Firebase administrator code in the package and no remote dependency for
sample navigation. The sample's session cannot reach a managed API or external
HTTP endpoint. The activation view now explains the missing live-service setup.

The commercial plus deployment suites pass 43 checks, including new tests for
preview-only demo access, static asset allowlisting, denied API paths and path
traversal. The three production-authentication checks still pass. ESLint and
TypeScript pass. Packaged workflow acceptance is recorded separately by
`scripts/verify-desktop.mjs` in `.local/reports/fios-desktop-smoke.json`.

The replacement executable passed its full packaged workflow with Playwright's
browser connection emulated offline: client navigation and all workspace tabs,
evidence drawer, review confirmation, labelled JSON export through Electron's
native DownloadItem, auditor restrictions and automated accessibility. The sample
has no native IPC bridge and managed API/remote HTTP requests are denied. This
establishes an interactive sample, not a live financial-data service.

The table below is the earlier receipt for `0.2.0-preview.1`; its disabled-control
check alone must not be interpreted as functional desktop acceptance.

| Check | Result | Evidence/scope |
| --- | --- | --- |
| Windows x64 package | Built | Electron 44.7.0, preview 0.2.0-preview.1, ZIP, executable and checksum receipt |
| Actual packaged executable | Passed | Native activation page launched with an isolated local test profile |
| Renderer security | Passed | Sandboxed, context isolation on, Node/process unavailable in renderer, no native bridge on remote product content |
| Desktop accessibility/layout | Passed | axe in supported single-page Electron mode, no reported violations or horizontal overflow |
| Commercial generated-data tests | 32 passed | Altered/copied/expired licences, firm isolation, payment states, signed/replayed webhooks, concurrent checkout, private downloads and release integrity |
| Existing regression/security | 48 passed | Finance arithmetic, evidence/case rules, permissions, isolation and production demo denial |
| Deployment configuration | 8 passed | Includes desktop-service public-key gate; earlier managed configuration tests retained |
| Browser navigation and downloads | 17 applicable passed, 1 expected skip | Desktop/mobile; disabled unconfigured sales, accessible subscriber UI and server rejection |
| ESLint and TypeScript | Passed | Updated application and desktop/commerce sources |
| Production build | Passed | Updated Next.js standalone output |
| Production dependency audit | Passed | Zero reported vulnerabilities; 260 production dependencies |
| Compiled production boundary | Passed | Unconfigured Microsoft access and commercial downloads remain blocked; no client query can mark payment as confirmed |

The subscriber page initially failed the contrast check on the pale-blue `/OS`
wordmark. It was corrected to the accessible primary blue; both desktop and mobile
cases then passed without relaxing assertions. Electron's default axe driver
attempted a browser-only new-page operation; its documented single-page mode
works for this frame-free native view and passed the same accessibility rules.

Generated billing fixtures run in memory. They are not payments processed by a
Stripe sandbox account. HTTP download tests use generated artifact bytes; the
signature-verification flag in those fixtures is not a publisher certificate.
The actual Windows package remains **unsigned**, with `salesReady: false` and
`backendConfigured: false` in its local manifest.

No Firebase project, Entra tenant, live subscription, deployed commerce endpoint,
cloud storage or hosted service was created by this work. Actual Windows code
signing, Microsoft/MFA from the desktop, two-firm hosted workflows, genuine Stripe
checkout/renewals, automatic lease renewal, real scanner/backup recovery and hosted
load remain release gates in [desktop subscriptions](DESKTOP_SUBSCRIPTIONS.md).

The executable preview and screenshot are under `.local/desktop-releases` and
`.local/screenshots/fios-desktop-activation.png`; these generated artifacts are
excluded from source publication. The build and smoke scripts regenerate them.

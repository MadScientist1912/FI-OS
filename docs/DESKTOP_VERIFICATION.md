# FI/OS desktop preview verification

Recorded: 10 October 2026. This is local acceptance of an unsigned Windows
preview and commercial test-mode code, not a real paid client deployment.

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

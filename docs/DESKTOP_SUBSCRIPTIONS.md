# FI/OS desktop subscriptions

Decision: 10 October 2026. The owner selected a separate desktop app on every
user's computer and Stripe test mode, with prices to be decided later.

## Usable desktop preview — 18 October 2026

Version `0.2.0-preview.1` contained the activation screen with unset service
endpoints. Its disabled controls did not indicate a problem with the user's
internet connection. That build could not open a financial workspace.

Version `0.2.0-preview.2` bundles the existing synthetic workspace as static
application assets. Close the old FI/OS window, extract the entire new ZIP to a
new folder, open `FIOS.exe`, then select **Open sample workspace**. No internet,
subscription, Microsoft tenant, Node.js installation or local web server is
required for that sample. Navigation, evidence inspection, sample review actions,
role switching and a labelled sample export run inside the desktop application.

The sample is available only in the preview edition. It uses a separate
non-persistent application session, accepts no live API requests and blocks
external network traffic. Its changes reset on app exit. It does not activate a
paid licence or open client records. Live financial work still follows the
connected subscription/identity model below.

## What a client does

1. The firm's administrator signs in to the subscriber portal with Microsoft
   and the required authenticator code, then selects the subscription.
2. Stripe hosts checkout. Returning to the website is not proof of payment.
   The service checks the current subscription and paid invoice at Stripe.
3. Subscribed colleagues download the approved Windows package from the private
   download endpoint. It is not a public GitHub release or a source-code ZIP.
4. Each colleague extracts the package and opens `FIOS.exe`. It includes its
   own runtime, so Node.js and Docker are not required on the user's computer.
5. The app shows an installation ID. The colleague enters that ID in the portal,
   downloads a signed `.fios-license` file, and imports it into the desktop app.
6. The colleague signs in with the firm's Microsoft account and two-factor
   authentication. Existing administrator, lead, reviewer and auditor permissions
   govern financial work. A licence cannot grant a role or access another firm.
7. The firm reviews evidence, runs Control/Assess/Investigate and downloads
   approved exports as before. Colleagues work in the same shared client records.

This first implementation is a connected desktop client. Financial records,
identity checks, private upload processing and the audit trail remain in the
online service. It is not a fully offline/local database. A fully offline edition
would require a different database, identity, synchronization and recovery design.

## Implemented locally

- Electron 44.7.0 Windows x64 application with a native activation window,
  unique installation UUID, licence import and a secure product window.
- A usable, bundled offline sample workspace in preview. The setup screen names
  missing live configuration explicitly and offers an immediate demo action.
- The activation renderer has sandboxing and context isolation enabled. It has
  no Node.js or filesystem access; its four IPC methods validate the sender.
  Remote product content has no preload or native IPC bridge.
- Only the approved HTTPS product origin receives installation/licence headers.
  Auth popups are limited to that origin, the configured Firebase Auth origin
  and `login.microsoftonline.com`. Private credentials do not go to auth hosts.
- Licence signatures use Ed25519. The desktop receives public verification keys,
  never the vendor's private key. Windows secure storage encrypts the local licence.
- The managed product's `desktop_service` mode checks the signed licence after
  verifying current Microsoft/MFA identity and active organisation membership.
  Product APIs still apply the existing workspace/role checks.
- `/downloads` provides subscription, payment-management, private Windows
  download and activation actions. The new commercial endpoints are under
  `/api/commerce/{checkout,billing,entitlement,download,activate,webhook}`.
- Vendor code supports server-owned Stripe prices/customer bindings, hosted
  Checkout, customer billing portal, bounded signed-webhook verification, safe
  event records and licences issued only against fresh paid subscriptions.
- Downloads check current payment before streaming the private artifact. Release
  filenames are allowlisted and bytes checked against SHA-256. Unsigned preview
  releases are rejected by the commercial download endpoint.
- The local Windows preview ZIP includes the executable, runtime and upstream
  licence notices. Source allowlisting excludes the Next.js server, Firebase
  Admin SDK, commerce service, `.env`, datasets and private keys from the package.

## Subscription policy in this preview

No price or live payment capability is enabled. The provider accepts only
`sk_test_` credentials and rejects live events. A trial or unconfirmed checkout
does not unlock a paid download. Access requires `active` status, a paid latest
invoice, the mapped firm/customer, one configured recurring price and a current
billing period. Scheduled cancellation retains the already-paid period;
cancelled, paused, past-due, unpaid and incomplete subscriptions cannot get a
fresh download or activation.

The initial model is one subscription per firm. Seat-based pricing, device
allowances, trials, annual discounts, tax policy and paid commercial terms have
not been selected or enforced. Do not market seat limits until they exist.

Licence leases last at most seven days and never outlast the paid billing period.
Payment changes block new activation/download immediately when the provider is
reachable. An already issued lease remains valid until expiry; instant revocation
is not implemented. The app closes the product window when the lease expires and
the server rejects further licensed requests. Expiry does not delete records.
The firm's offline maintenance backup/recovery tooling remains independent of
subscription access. Automated lease renewal is not implemented in this preview;
a signed replacement file must currently be imported from the portal.

The installation UUID binds ordinary licence copies to a different installation.
It is not hardware attestation or tamper-proof DRM. A client with full control of
their computer can change local files. Server identity, tenant permissions and
fresh payment checks for issuance/download remain the trusted boundary.

## Developer build and checks

```powershell
npm ci
node node_modules/electron/install.js
npm run test:commercial
npm run desktop:demo:build
npm run desktop:build
npm run desktop:smoke
```

The explicit runtime installer is required by current Electron packaging.
`desktop:build` emits an unsigned preview in `.local/desktop-releases`, with a
SHA-256 receipt. It intentionally refuses stable-channel builds until a signed
release pipeline is configured. `desktop:smoke` launches the actual packaged
Windows executable with an isolated test profile, checks the native activation
view, renderer isolation, disabled sales controls, layout and accessibility.

`apps/desktop/desktop.config.json` currently has unset live endpoints and no
verification key. The package explains “Live service is not set up yet” and
enables **Open sample workspace**. It does not substitute synthetic records for
live client records or accept unsigned licences for managed access.

## Vendor setup still required

1. Stripe sandbox account and a recurring **test** price. Store its secret key
   and webhook secret only on the server, outside chat/source/packages. Subscribe
   the endpoint to Checkout completion and subscription/invoice changes. Configure
   the Stripe customer portal. Test actual sandbox checkout, decline, renewal,
   cancellation, retries and account recovery against provider delivery.
2. Create a vendor Ed25519 signing key in the secret store; register only its
   public key in the desktop config and `FIO_LICENSE_PUBLIC_KEYS_JSON`. Keep old
   verification keys during rotation until their leases expire.
3. Configure the shared Firebase/Firestore backend, business Entra provider and
   role test users. Use `FIO_DISTRIBUTION_MODE=desktop_service` in the product
   service; leaving the legacy managed-web mode enabled does not establish
   subscription enforcement for financial APIs. Purchase/account collections
   use the existing deny-all browser rules and server IAM.
   Organisation onboarding is currently the existing administrator bootstrap,
   not public self-service signup. The existing managed-auth build targets one
   approved Entra tenant; onboarding firms from different tenants requires an
   explicit tenant-routing/identity design and acceptance tests before offering
   one shared commercial service to those firms.
4. Configure the public HTTPS product and portal origins, hosting, private
   scanner/storage, backups and monitoring. The existing free-only decision
   still blocks paid cloud provisioning. Agree hosting costs before activation.
5. Supply a Windows publisher identity and signing mechanism. Create a signed
   stable package, verify the signature, and place its manifest/artifact on the
   server's private release storage. The current preview is not sale-ready.
6. Test the complete real journey across two colleagues, all four roles and two
   firms: checkout → confirmed subscription → download → device activation →
   Microsoft/MFA → upload → scan → review → approval → export. Include offline
   startup, expired/copied licences, scanner failure, tenant isolation, recovery
   and hosted load. Approve the resulting acceptance record before client use.

The code defaults to **no sale**, and no Stripe/Firebase/Entra resource has been
created or charged as part of this desktop implementation.

## Server-only environment

Use a protected environment/secret store rather than committing a populated file.
The web server can mount the same commercial runtime in its API routes; a separate
loopback listener is also available through `npm run start --workspace @fio/commerce`.

```dotenv
FIOS_COMMERCE_MODE=test
FIOS_STRIPE_SECRET_KEY=
FIOS_STRIPE_PRICE_ID=
FIOS_STRIPE_WEBHOOK_SECRET=
FIOS_PORTAL_ORIGIN=
FIOS_LICENSE_KEY_ID=
FIOS_LICENSE_PRIVATE_KEY_PATH=
FIOS_RELEASE_MANIFEST_PATH=
FIO_DISTRIBUTION_MODE=desktop_service
FIO_LICENSE_PUBLIC_KEYS_JSON=
```

The portal origin is an HTTPS origin with no path; desktop public endpoints also
use HTTPS origins. `/downloads` lives under the portal origin. The initial download
manifest requires product, stable channel, signature-verification result, ZIP
filename, byte size and SHA-256. None of these flags replace actual signature
verification or independent release approval.

## Primary references

Checked 10 October 2026:

- [Electron security](https://www.electronjs.org/docs/latest/tutorial/security)
- [Electron packaging](https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging)
- [Electron secure storage](https://www.electronjs.org/docs/latest/api/safe-storage)
- [Stripe subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks)
- [Stripe subscription status](https://docs.stripe.com/billing/subscriptions/overview)
- [Stripe Checkout creation](https://docs.stripe.com/api/checkout/sessions/create)

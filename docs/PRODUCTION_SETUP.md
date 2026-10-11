# FI/OS production preparation

Updated: 10 October 2026.

The latest owner instruction changes distribution to a separate desktop app on
each user's computer, with Stripe test mode and pricing undecided. Follow
[desktop subscriptions](DESKTOP_SUBSCRIPTIONS.md) for that delivery path. The
desktop uses the existing shared online service; this document still covers its
backend infrastructure gates. Cloud provisioning is paused during the pivot.
The £0/no-billing instruction remains in force; packaging does not enable paid
cloud services or remove the need for a secure backend.

This is the ordered release plan requested by the product owner. The application
is the existing narrow CSV pilot. A successful local build is not a hosted
deployment or a credentialed acceptance test.

## Agreed choices and outstanding inputs

| Item | Current decision |
| --- | --- |
| Product display name | FI/OS |
| Firebase project | Create a new project in the owner's specified Google account; display name FI/OS |
| Regional data services and hosting | London, `europe-west2` |
| Hosting | Google Cloud Run prepared; provisioning deferred under the free-only decision |
| GitHub owner | Connected account `MadScientist1912`; private repository [FI-OS](https://github.com/MadScientist1912/FI-OS) created |
| Monthly budget / billing account | Free Spark plan, £0/month; do not link billing or upgrade to Blaze |
| Microsoft identity | Business Entra tenant; owner will establish it when a client is ready |
| Initial administrator and role test accounts | Required once the business tenant exists |

The latest owner instruction is to use the free plan. Follow
[free-plan setup](FREE_PLAN_SETUP.md) for the currently authorized scope;
the paid pilot gates below remain a future plan requiring a new budget decision.
The selected no-billing configuration is `deploy/free-plan.config.json`.

The project ID must be globally unique and will be recorded after creation.
Creating a project does not choose every product's location. Select London
explicitly for Firestore, Storage, Artifact Registry, Cloud Run and regional
secret replication. Firebase Authentication is not a regional Firestore
resource; this plan does not claim every identity service operates only in the UK.

## Gate 1 — Configure Firebase

1. Connect the official Firebase plugin or authorize the Firebase CLI in the
   designated Google account. Confirm the account before creating the project.
   Use display name `FI/OS`; retain the Spark plan with no linked billing account.
2. Register a Firebase web app, then record its public SDK configuration in a
   private copy of `deploy/pilot.config.example.json`. Public SDK identifiers are
   not Admin credentials. Restrict the web API key appropriately for Firebase
   Authentication and verify the deployed hostname.
3. Create the default Firestore database in Native mode, Standard edition, in
   `europe-west2`. Deploy the prepared Firestore indexes and deny-all rules.
   Keep TTL disabled on Spark. If a paid pilot is later approved, enable TTL
   only for `requestBudgets.expiresAt`; do not enable it on evidence, decisions
   or client workspaces. TTL removal is asynchronous and does not replace
   request-limit checks.
4. After billing is approved, create the private Firebase Storage bucket in
   London. Enforce uniform bucket access and public-access prevention; deploy
   `storage.rules`. The browser must have no direct object or database access.
5. Create the dedicated `fios-runtime` service account. Use Application Default
   Credentials from Cloud Run, with Firestore data access, only the necessary
   Auth session/user permissions, object access scoped to the source bucket and
   Secret Manager access scoped to the fingerprint secret. Review the exact
   Auth custom-role permissions against the current API before granting them.
   Do not use Owner/Editor or downloaded Admin JSON keys for runtime deployment.
6. Record successful server access and unsuccessful browser access to both
   Firestore and Storage. Resource creation alone does not pass this gate.

Firebase Storage currently requires the Blaze pay-as-you-go plan. The spending
limit remains a decision, not an assumed commitment. Alerts-only budgets do
not enforce a spending cap; inspect eligible spend-cap coverage and set Cloud
Run instance/usage limits separately.

## Gate 2 — Activate Microsoft and TOTP

The business tenant is currently absent. Keep this gate pending. Do not substitute
personal Microsoft accounts or `common` without a new product-owner decision.

1. In the agreed Entra tenant, register a **single-tenant** application. The
   single-tenant registration is an identity boundary; the browser `tenant`
   parameter is not a replacement for the registration's account-type policy.
2. Add the Firebase-provided OAuth callback URL, normally
   `https://PROJECT_ID.firebaseapp.com/__/auth/handler`, exactly as displayed by
   Firebase. Enable `microsoft.com` in Firebase Authentication and enter the
   Microsoft client ID and client secret securely in that provider's configuration.
   No Microsoft client secret belongs in browser code, Docker arguments or GitHub.
3. Upgrade Firebase Authentication to Identity Platform and enable TOTP MFA.
   Confirm verified email addresses. Configure the approved tenant GUID as
   `NEXT_PUBLIC_MICROSOFT_TENANT`; production access stays closed without it.
4. Have the named administrator complete Microsoft sign-in and TOTP enrollment
   in Microsoft Authenticator. The issuer shown for new enrollments is `FI/OS`.
   Existing authenticator entries may retain the previous issuer display name;
   do not reset users' factors merely for branding.
5. Bootstrap only the existing Microsoft-authenticated Firebase user, using
   `scripts/firebase-bootstrap.ts`, then sign in again and complete a fresh
   authenticator challenge. Keep `BOOTSTRAP_DEMO_WORKSPACE=false` for client data.
6. Enroll named lead, reviewer and auditor test users. Confirm wrong/expired codes,
   missing factors, disabled membership and revoked sessions deny product access.

Enabling MFA or creating access credentials is a security-sensitive account
change. Review the exact account/app and scopes at that step. The owner enters
passwords, TOTP codes and private client secrets through the service's secure UI.

## Gate 3 — Deploy the pilot

Proceed only after Gates 1 and 2, the spending limit, billing account and the
private GitHub destination are settled.

1. Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`,
   `npm run test:deployment`, `npm run test:cloud`, `npm run build` and browser
   regression checks. The committed GitHub workflow repeats these local checks;
   it has read-only repository permissions and performs no deployment.
2. Build the repository-root `Dockerfile` for Linux. Supply only the five
   `NEXT_PUBLIC_*` identifiers as build arguments. Next.js embeds browser values
   at build time: rebuild whenever the Firebase web app or Entra tenant changes.
   The image records these values and rejects a runtime mismatch. Runtime uses a
   non-root Node user. Admin credentials and private secrets are excluded from
   the build context.
3. Push the app image to a London Artifact Registry repository. Review and record
   immutable digests for the Node base, app image and official ClamAV image.
   Mirror the reviewed ClamAV image if required. Verify signature loading,
   updates, memory use and startup time in the actual Cloud Run environment.
   Docker/Cloud Run execution has not been established merely by this template.
4. Create a stable random supplier-fingerprint secret in Secret Manager with
   regional replication. Grant the runtime identity access to that secret only;
   put its **name and numeric version**, never its value, in the pilot config.
   Keep backup encryption keys in a separate operator secret and identity.
5. Generate the service manifest for review:

   ```powershell
   node scripts/render-cloud-run.mjs .local/production/pilot.config.json .local/production/cloud-run.service.json
   ```

   Rendering requires a positive agreed budget, London, valid public Firebase
   configuration, the business tenant and immutable image/secret versions.
   It creates no resources and grants no access. Apply the reviewed manifest
   with the intended Google project and region explicitly selected.
6. The manifest uses a loopback ClamAV sidecar on 3310. Only the web container's
   8080 port is ingress. The web process starts after the scanner startup probe.
   Validate real INSTREAM scanning, rejection and outages; TCP startup success
   alone is not antivirus acceptance. Sidecar CPU runs outside request periods
   for signature updates while an instance exists, which affects billing.
7. Start with zero minimum instances, one maximum instance and concurrency four.
   These are conservative pilot defaults, not proven capacity or a hard spending
   cap. Change them only after measured load and budget review. Decide the
   HTTPS hostname and invoker/access policy after managed sign-in is configured;
   the generator does not make the service public or add `allUsers` IAM access.
8. Configure scheduled Firestore backups/PITR and Storage recovery policy in the
   agreed region. Record retention, recovery owner, RPO and RTO. The small offline
   workspace utility is limited to 15,000 documents / 50 MB and does not replace
   infrastructure backups. Do not place backups or encryption keys in GitHub.
9. Monitor process liveness at `/api/v1/health/live`, Firestore/readiness at
   `/api/v1/health`, scanner health/signature age, error rates, p95 latency,
   denied requests, quota/usage and backup failures. Send operational alerts to
   a named owner. Log safe codes/correlation IDs rather than source rows, tokens,
   passwords, QR secrets or exported financial data.
10. Keep `FIO_FIREBASE_MANAGED_JOURNEY_READY=false`. Production preflight validates
    settings only; it cannot certify IAM, backups, the scanner or user journeys.

## Gate 4 — Test hosted workflows

Use dedicated synthetic engagements and named accounts, initially with generated
CSV fixtures and the documented public UCI/Apple fixtures. The generated retail
bank counterparts are not real-bank matching ground truth. Do not use client
records until the pilot's data/access arrangements are approved.

Complete `deploy/hosted-acceptance.example.json` with evidence references, dates,
reviewers, measured results and failed/retested cases. Never include passwords,
session cookies or raw financial rows in that record.

| Hosted test | Required evidence |
| --- | --- |
| Microsoft enrollment and fresh TOTP | Correct business tenant, verified email, wrong/expired code rejection, fresh session |
| Four roles and a second test organisation | Positive permissions, denied actions, cross-tenant 404/403, immediate membership disable |
| Upload to export | Stored checksum, scan verdict, processing result, original source location, correction and reviewer decision |
| Control / Assess / Investigate | Explainable rules, ratios, missing-evidence blocks, lead approval and case closure |
| Versioned export | Output checksum, frozen source references, creation and download audit events |
| Real scanner | Approved antivirus test sample rejected; scanner outage fails closed; signatures loaded and updated |
| Restore | Restore approved synthetic data while services are offline; compare bytes, reviews and export checksums; measure RTO/RPO |
| Load | Agreed concurrent role mix and workload, p50/p95 latency, error/timeout rate, 429 behavior, scanner pressure and cost |
| Operational readiness | Alert delivery, backup failure handling, tenant support process and rollback rehearsal |

The local smoke script accepts only a loopback compiled server. It does not test
hosted credentials. Once the hosted record is signed off by the named owners,
set the readiness flag to true on the reviewed revision. Preserve the accepted
image digest and configuration for rollback; source restoration is a separate
offline procedure.

## Source references

- [Firebase resource locations](https://firebase.google.com/docs/projects/locations)
- [Firestore locations](https://firebase.google.com/docs/firestore/locations)
- [Firebase Storage billing changes](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)
- [Microsoft provider](https://firebase.google.com/docs/auth/web/microsoft-oauth)
- [Firebase TOTP](https://firebase.google.com/docs/auth/web/totp-mfa)
- [Cloud Run container startup dependencies](https://docs.cloud.google.com/run/docs/configuring/services/containers)
- [Official ClamAV Docker guidance](https://docs.clamav.net/manual/Installing/Docker.html)
- [Budget alerts and spend caps](https://docs.cloud.google.com/billing/docs/how-to/budgets)

Checked 10 October 2026. Existing identity/runtime identifiers (`@fio/*`,
`fio_session`, API service ID and historical records) retain compatibility.

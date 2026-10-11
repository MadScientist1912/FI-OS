# FI/OS

FI/OS is a financial evidence, control, assessment and investigation platform for UK accounting and advisory practices. The repository contains the Phase 0–8 CSV pilot, including controlled Assess/Investigate workflows, versioned exports, usage allowances and local release-hardening evidence. Existing internal package names, identifiers and historical source documents remain compatible with earlier versions.

Production configuration and the ordered Firebase → Microsoft/TOTP → hosting → hosted-test gates are documented in [production setup](docs/PRODUCTION_SETUP.md). Production builds always disable synthetic access, including when a stale `FIO_ALLOW_DEMO_AUTH=true` variable is present.

The latest delivery direction is a separate Windows desktop application on each colleague's computer, with a shared online service and subscription-gated downloads. See [desktop subscriptions](docs/DESKTOP_SUBSCRIPTIONS.md). A runnable unsigned Windows preview is packaged locally; it is not a live commercial release. Stripe integration is restricted to test mode, pricing is unset, and Firebase/Entra/hosted sales acceptance remains pending. The desktop contains no database administrator or payment-provider secrets.

The default preview is synthetic and does not authenticate or persist records. Managed mode now uses Firebase Authentication, Microsoft sign-in, required TOTP two-factor authentication and Firestore for identity, memberships, workspaces, assessments, cases and audit events. The TOTP QR is rendered locally in the browser and works with Microsoft Authenticator. A server session is issued only when the Firebase token confirms `microsoft.com` as the first factor and includes `sign_in_second_factor`.

Firestore now owns organisation identity, workspaces, upload and processing metadata, evidence review, deterministic Control records, Assess and Investigate. The web application has no PostgreSQL runtime dependency. The health endpoint reports `configured_unverified` until the complete managed journey is exercised with client credentials; it does not claim an end-to-end production journey before then.

## Run the synthetic preview

Node.js 22.15 or later and npm are required.

```powershell
npm ci
npm run preview
```

Open `http://127.0.0.1:3108` and choose a synthetic role.

## Configure Firebase managed mode

1. Create a Firebase project and web app. Upgrade Firebase Authentication with Identity Platform, enable the Microsoft provider, and enable TOTP multi-factor authentication.
2. Register the Microsoft OAuth redirect domain shown by Firebase, normally `PROJECT_ID.firebaseapp.com`, in the Microsoft app registration.
3. Create Firestore and deploy `firestore.rules`, `firestore.indexes.json` and `storage.rules`. Browser access is denied; product data is read and written by authenticated server routes using Admin SDK IAM.
4. Copy `.env.example` to `.env.local`, set `FIO_AUTH_MODE=firebase`, and provide the Firebase web-app and Admin credentials. Prefer workload identity or Application Default Credentials in hosted environments instead of a long-lived key.
5. Sign in once so Firebase creates the Microsoft user. Then bootstrap the organisation membership:

```powershell
$env:BOOTSTRAP_ADMIN_EMAIL = "pilot-admin@example.com"
npm run firebase:bootstrap
```

Set `BOOTSTRAP_DEMO_WORKSPACE=true` only to load the documented synthetic Revenue and Net profit records for a Phase 5 walkthrough.

The first interactive sign-in enrolls a TOTP factor if none exists, signs the user out, and asks them to sign in again. The second sign-in verifies the current Microsoft Authenticator code before the server creates an eight-hour, HTTP-only session cookie. Disabling the Firestore user or membership blocks an otherwise valid session.

## Phase 5 Assess

The pilot field set is deliberately narrow pending client finance sign-off: Revenue and Net profit. An approved financial-statement CSV can create review candidates, and starting an assessment reads only accepted or corrected Firestore evidence records. The assessment preserves confidence and source locations and creates explicit missing or conflict gaps. After evidence is reviewed, an evidence-blocked assessment can be refreshed into a superseding version. Net margin uses integer minor units and basis points; the record stores its formula, calculation version and both input evidence IDs. A workspace lead must approve the reviewed version before its source-appended JSON pack can be downloaded.

## Phase 6 Investigate

An authorised reviewer can create a manual case or convert a Firestore control exception. Conversion reuses evidence document IDs rather than copying evidence. The API enforces the lifecycle from open through triage, evidence, analysis, approval and closure. Required evidence gaps block approval, and closure requires an outcome, rationale and lead approver. The assisted narrative is a deterministic, source-citing draft labelled `unapproved`; it cannot close a case. Closed cases can be exported as checksummed JSON packs.

## Verification

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The automated suite verifies exact ratio arithmetic, input lineage, assessment approval gating, case transitions, evidence-gap blocking, closure requirements, permissions, tenant isolation and the existing interface paths. `npm run test:cloud` additionally tests Firestore transactions, concurrent quotas, immutable exports, encrypted backup/restore, retention deletion and malware protocol behavior against a loopback demo emulator. See [final-phase acceptance](docs/FINAL_PHASES_ACCEPTANCE.md) and [the release runbook](docs/PILOT_RELEASE_RUNBOOK.md). A credentialed Microsoft/Firebase smoke test still requires a configured external Firebase and Microsoft tenant.

## Phase 7 and 8

The Exports tab creates saved Control CSV, approved assessment JSON and closed investigation JSON versions with source references, checksums and download audit events. Administration displays cumulative pilot allowances; administrators can update them with an audited transaction. A synthetic example download is clearly labelled in preview mode.

Private source storage can use Firebase Storage. Production intake requires a configured private-network ClamAV service and bounded checksum-verified uploads. The offline maintenance CLI supports encrypted backup, retention deletion and scoped restore. It requires the web service and workers to be stopped.

Public-data fixtures use UCI Online Retail (CC BY 4.0) and Apple's published FY2024 annual figures, with source provenance committed alongside the CSV files. Generated counterpart transactions and injected defects are explicitly identified. These tests establish local pilot behavior; they do not certify real client data or hosted infrastructure.

## Repository map

- `apps/web`: Next.js UI, managed session boundary and protected APIs.
- `packages/cloud`: Firebase Admin initialization and Firestore repositories.
- `packages/assess`: Phase 5 field, gap, ratio and lifecycle rules.
- `packages/investigate`: Phase 6 case lifecycle and source-draft rules.
- `packages/ingestion`, `packages/storage`: controlled intake rules and the private source-byte adapter used by Firestore-backed uploads.
- `packages/control`: pure deterministic CSV, matching and export rules used by the Firestore service.
- `packages/database`: archived SQL migrations retained only for earlier-phase regression evidence; the web runtime does not import them.
- `firestore.rules`, `storage.rules`: deny direct browser access.
- `scripts/firebase-bootstrap.ts`: explicit first-organisation bootstrap.
- `docs`: product requirements, architecture decisions and acceptance evidence.

# FI/OS

FI/OS helps accounting practices investigate financial discrepancies and explain how a reviewer reached a decision. It links bank and ledger entries to the original source rows, the investigation and the reviewer’s conclusion.

**Preview status**

The browser and Windows demos use synthetic records. You can try the workflow without a Firebase account, Microsoft sign-in or payment. Use sample data only. The hosted service still needs end-to-end testing before it can handle client work.

![FI/OS Control showing a £12,500 bank and ledger match beside a supplier bank-detail change that needs independent verification](docs/control-preview.png)

*In this example the amount, date and reference agree. The supplier’s bank details also changed before payment. A reviewer still needs to verify the change independently. The percentage describes this one match.*

## Run the browser demo

Install [Node.js](https://nodejs.org/) 22.15 or later with npm. Run these commands in a terminal.

```sh
git clone https://github.com/MadScientist1912/FI-OS.git
cd FI-OS
npm ci
npm run preview
```

Open [the preview login](http://127.0.0.1:3108/login), choose a reviewer role and select **Enter product preview**. The demo starts with the default configuration. Leave Firebase settings unset. Stop the server with Ctrl+C.

### Follow a payment through review

1. Open the sample workspace and select **Evidence**. Open **Bank transaction** to see the original amount and its location in row 42.
2. In **Control**, compare the £12,500 bank and ledger entries for invoice `INV-2038`. Inspect the rule behind the proposed match.
3. Open the linked case for **Supplier bank-detail change**. In **Investigate**, follow the timeline and identify the evidence still needed before a lead can close the case.
4. In **Exports**, select **Download synthetic sample**. Open the JSON file and look for evidence ID `EV-201` to trace the output back to its source.

Switch to **Read-only Auditor** to see how the available actions change. Preview decisions are temporary. The sample download illustrates the export format and contains no live client records.

## What the application does

| Area | What a reviewer can do |
| --- | --- |
| Evidence | Check original and normalised values against their source locations and flag missing evidence. |
| Control | Compare bank and ledger CSVs, review proposed matches and investigate duplicates, unmatched transactions or supplier detail changes. |
| Assess | Review revenue and net profit, then trace the net margin calculation to its inputs. |
| Investigate | Turn an exception into a case, record a rationale and request lead approval. Required evidence gaps block closure. |
| Exports and audit | Trace saved versions to their source records. The managed implementation supports Control CSVs and JSON packs for approved assessments and closed cases. |

FI/OS works with defined CSV layouts. Reviewers make the final decisions. An exception is a reason to investigate and does not establish fraud.

## Windows desktop preview

If you already have the preview ZIP, extract the entire archive, run `FIOS.exe` and select **Open sample workspace**. The bundled sample works offline and resets when you close the app. Live sign-in and activation stay disabled until a service is configured.

To build the unsigned Windows x64 preview from source, run the following after `npm ci` on Windows.

```sh
node node_modules/electron/install.js
npm run desktop:demo:build
npm run desktop:build
```

Find the ZIP in `.local/desktop-releases/`. The build needs internet access to fetch Electron. See the [desktop verification notes](docs/DESKTOP_VERIFICATION.md) for the scope of local testing.

## Managed deployment

The managed application uses Next.js and TypeScript with Firebase Authentication, Firestore and private file storage. It checks Microsoft sign-in, a time-based one-time password and organisation membership before granting access. Each Windows client connects to a shared service for live work.

A hosted pilot still requires a configured business tenant, private upload scanning, access and recovery tests, signed distribution and a verified upload-to-export workflow. The commerce code uses Stripe test mode and subscription checks. The proposed one-time licence model has no live checkout or activation path yet.

- [Production setup](docs/PRODUCTION_SETUP.md) covers configuration and deployment checks.
- [Desktop and licensing implementation](docs/DESKTOP_SUBSCRIPTIONS.md) explains the existing test-mode code.
- [Pilot release runbook](docs/PILOT_RELEASE_RUNBOOK.md) describes operational checks and recovery.

Keep credentials, private keys and customer records outside version control. Use [.env.example](.env.example) only as a configuration reference.

## Development and tests

Run commands from the repository root.

| Command | Purpose |
| --- | --- |
| `npm run lint` and `npm run typecheck` | Check source style and TypeScript types. |
| `npm test` | Run unit, integration and access-control tests. |
| `npm run test:commercial` and `npm run test:deployment` | Check desktop policies, test-mode billing and deployment configuration. |
| `npx playwright install chromium` then `npm run test:e2e` | Run the browser suite with Chromium. |
| `npm run build` | Build the web app with production settings. Production disables demo access. |

The [verification workflow](.github/workflows/verify.yml) includes the Firestore emulator setup for `npm run test:cloud`. The [test datasets](tests/datasets/) include synthetic access checks, an [adapted UCI Online Retail sample](tests/datasets/public/uci-retail-provenance.json) and [Apple FY2024 figures](tests/datasets/public/apple-provenance.json). Generated counterpart transactions and injected discrepancies let tests check known outcomes.

## Repository guide

| Path | Contents |
| --- | --- |
| [apps/web](apps/web) | Next.js interface, authentication and API routes |
| [apps/desktop](apps/desktop) and [apps/desktop-demo](apps/desktop-demo) | Electron client and offline sample workspace |
| [apps/commerce](apps/commerce) and [packages/licensing](packages/licensing) | Test billing, downloads and licence checks |
| [packages](packages) | Review rules, permissions, storage and Firestore repositories |
| [tests](tests) | Domain, integration, security, deployment and browser checks |
| [docs](docs) | Architecture decisions, setup guides and historical test reports |

For an example of how a decision flows through the code, start with the [matching rules](packages/control/src/rules.ts), follow the [Control service](packages/cloud/src/control.ts) and inspect the [case lifecycle](packages/investigate/src/domain.ts).

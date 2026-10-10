# System Architecture

## 1. Architecture objective

Deliver a secure, understandable MVP that two founders can operate. The design uses a modular monolith for the authenticated web application and API, plus one Python worker for financial file processing. Microservices are excluded until paid usage proves a scaling need.

## 2. Environment model

| Environment | Weeks | Hosting | Data |
|---|---:|---|---|
| Local development | 1-13 | Founder computers and local containers | Synthetic only |
| Internal test | 4-14 | Local; optional free preview | Synthetic or safely anonymised |
| Pilot | 15-16 and after gate | Isolated managed environment | Contractually approved pilot data |

No paid production database, production storage or live customer environment is required before the MVP test gate.

## 3. Component view

```mermaid
flowchart TD
    U[Authenticated reviewer] --> W[Next.js web application]
    W --> A[Application API]
    A --> P[(PostgreSQL)]
    A --> S[Private object storage]
    A --> J[Job table]
    J --> R[Python worker]
    R --> P
    R --> S
```

## 4. Technology choices

| Layer | MVP choice | Reason |
|---|---|---|
| Web | Next.js and TypeScript | Shared interface and server application |
| UI | Accessible components plus owned design tokens | Fast consistent delivery |
| API | Server-side TypeScript routes/modules | One deployable application boundary |
| Worker | Python | Spreadsheet, PDF and financial-data ecosystem |
| Database | PostgreSQL | Relational integrity and transactions |
| Authentication | Managed provider | Avoid custom authentication risk |
| Storage | Private S3-compatible storage | Controlled file access |
| Jobs | PostgreSQL job table | Avoid a separate queue during MVP |
| AI | Server-side provider adapter | Structured output, logging and cost control |
| Tests | TypeScript unit/integration, Pytest and Playwright | Full workflow coverage |

## 5. Module boundaries

| Module | Responsibility | Must not do |
|---|---|---|
| Identity | Authentication, users, roles and membership | Financial processing |
| Workspaces | Client records, owners and retention | Direct file parsing |
| Ingestion | Upload, validation, processing and deletion | Produce final conclusions |
| Evidence | Facts, transactions, source locations and corrections | Decide customer outcomes |
| Control | Matching rules and exceptions | Call model provider directly from UI |
| Assess | Fields, ratios, questions and approval state | Invent missing evidence |
| Investigate | Cases, timelines, gaps and outcomes | Close without approval |
| Decisions | Append-only review outcomes | Rewrite prior decisions |
| Exports | Versioned reports and packs | Export unauthorised workspace data |
| Audit | Business and security history | Store raw documents in logs |
| Commercial | Licence and usage limits | Delete prior customer work at limit |

## 6. Repository layout

```text
finance-integrity-os/
  apps/
    web/
      app/
      modules/
      components/
  services/
    worker/
      ingestion/
      extraction/
      matching/
      reporting/
  packages/
    contracts/
    database/
    finance-rules/
    permissions/
    ui/
  docs/
  tests/
    golden-data/
    integration/
    end-to-end/
    security/
  scripts/
```

## 7. Synchronous request flow

1. Authenticate user.
2. Resolve organisation membership and role.
3. Resolve workspace and enforce access.
4. Validate request contract.
5. Execute business operation in a transaction when required.
6. Append audit event.
7. Return a safe response without internal storage keys or model messages.

## 8. Background processing flow

1. API creates a job with organisation, workspace, file and job type.
2. Worker leases the job for a bounded period.
3. Worker downloads the file through authorised private storage access.
4. Parser produces structured intermediate output.
5. Validation rejects unsupported or unsafe content.
6. Worker writes source-linked evidence in one transaction.
7. Job becomes completed, completed-with-warnings or failed.
8. Bounded retries end in a visible dead-letter state.

## 9. Dependency rules

- UI components cannot contain financial business logic.
- Finance rules cannot depend on web framework code.
- Browser code cannot call model providers or object storage directly except through authorised upload/download operations.
- All web-worker payloads use shared versioned contracts.
- New infrastructure requires an approved decision record.
- Customer data must not be copied into developer logs, fixtures or source control.

## 10. Deployment progression

### Before MVP gate

- Local containers for database and storage emulator
- Synthetic datasets
- Automated checks on every change
- Optional free preview containing no customer financial data
- Production hosting cost remains GBP 0

### After MVP gate

- Separate pilot account or project
- Managed database and private storage
- Managed secrets
- Restricted network and access policy
- Backup, restore, retention and deletion verification
- Monitoring and incident contacts

## 11. Architecture acceptance

- One integrated deployable application and one worker
- Explicit module ownership
- Cross-tenant denial at server and database access layers
- Idempotent file and job operations
- Deterministic financial rules versioned and tested
- No direct model access from the browser
- No critical single step without visible recovery behaviour

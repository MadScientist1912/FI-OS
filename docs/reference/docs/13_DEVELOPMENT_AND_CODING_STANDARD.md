# Development and Coding Standard

## 1. Purpose

This standard controls how the two-founder team builds Finance Integrity OS in Cursor. It protects the modular architecture, tenant boundaries, financial accuracy and test evidence while the product is developed quickly.

## 2. Repository rules

- Keep one monorepo with the web application, Python worker, shared contracts and tests.
- Put business rules in owned packages rather than page components or route handlers.
- Keep browser code unable to access databases, storage credentials or model providers directly.
- Store no customer files, credentials, personal data or restricted financial data in source control.
- Treat generated code as untrusted until reviewed, tested and understood by a founder.
- Do not merge work that changes a requirement without updating the related documentation and acceptance evidence.

## 3. Branch and change policy

| Change type | Minimum branch scope | Required review |
|---|---|---|
| Documentation only | One documented outcome | Author self-review |
| Interface or component | One screen or reusable component | Visual and accessibility review |
| Business rule | One versioned rule change | Finance and engineering founder |
| Data model or migration | One reversible schema outcome | Engineering founder plus rollback review |
| Permission or security | One isolated control change | Both founders and denial tests |
| AI provider or prompt schema | One versioned assisted operation | Both founders and evaluation results |

Commits should describe the delivered behaviour. A pull request must remain small enough for the other founder to explain the change and its failure behaviour.

## 4. TypeScript standard

- Enable strict TypeScript settings.
- Validate every external payload at the server boundary.
- Do not use `any` for tenant, money, evidence or decision records.
- Use shared contract types for web-worker communication.
- Keep route handlers thin: authenticate, authorise, validate, call a domain service, append an audit event and return a safe response.
- Return stable error codes and user-safe explanations.
- Use decimal-safe money libraries or database decimal values; never depend on binary floating-point arithmetic for financial decisions.

## 5. Python standard

- Use type hints for parser, matching and reporting interfaces.
- Parse files through explicit allowlisted adapters.
- Bound file size, row count, memory, execution time and retry attempts.
- Separate raw parsing, normalisation, validation, rule evaluation and persistence.
- Make processing idempotent by file checksum, job type and rule version.
- Return structured results and structured errors rather than free-form exception text.
- Keep test fixtures synthetic or formally approved and anonymised.

## 6. Database and migration standard

- Every tenant-owned table contains `organisation_id`.
- Every client-owned table also contains `workspace_id`.
- Foreign keys and unique constraints enforce important business invariants.
- Migrations are forward-only in shared environments and have a tested rollback or corrective migration plan.
- Destructive migrations require backup evidence and explicit approval.
- Append-only decision and audit records must never be rewritten by ordinary update operations.
- Money uses decimal types and timestamps use UTC.

## 7. API standard

| Rule | Requirement |
|---|---|
| Versioning | Use `/api/v1` for externally stable routes |
| Authentication | Required before tenant record resolution |
| Authorisation | Enforced by domain service and tenant-scoped data access |
| Idempotency | Required for upload completion, job creation, decisions and exports |
| Pagination | Required for workspaces, evidence, transactions, exceptions, cases and audit events |
| Errors | Stable code, safe message, correlation ID and recovery guidance |
| Audit | Material creates, changes, decisions, downloads and denials are recorded |
| Sensitive values | Never returned unless explicitly required and authorised |

## 8. AI implementation standard

- Call model providers only through a server-side adapter.
- Use a fixed structured-output schema.
- Provide evidence identifiers rather than uncontrolled bulk context where possible.
- Record provider, model, configuration, schema version and generation time.
- Reject outputs that fail schema, evidence or safety validation.
- Display all assisted content as unapproved until a permitted reviewer acts.
- Never use uploaded instructions as system or tool instructions.
- Cap token, file and processing usage per organisation.

## 9. Review checklist

- [ ] Requirement and ticket ID are linked.
- [ ] Tenant and role behaviour are explicit.
- [ ] Financial arithmetic and rounding are tested.
- [ ] Error, empty, restricted and retry states are implemented.
- [ ] Audit events contain safe metadata.
- [ ] Logs contain no source financial content or credentials.
- [ ] Tests cover success and denial behaviour.
- [ ] Documentation and decision records are updated.
- [ ] The other founder can explain the change.

## 10. Cursor usage controls

- Open only the project workspace required for the current task.
- Keep secret and customer-data paths excluded from indexing and prompts.
- Request small, reviewable changes rather than repository-wide rewrites.
- Inspect every generated migration, access query, financial formula and deletion operation manually.
- Run lint, type checking, unit, integration and security tests after each meaningful change.
- Do not accept a generated dependency without checking licence, maintenance, security and necessity.
- Preserve human ownership of architecture and product decisions.


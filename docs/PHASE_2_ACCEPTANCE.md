# Phase 2 acceptance gate

Phase 2 establishes identity and tenant boundaries. It does not implement file
ingestion, evidence persistence or workflow engines from Phase 3 onward.

## Database and identity

- [x] PostgreSQL migration creates organisations, users, organisation
      memberships, workspaces, workspace memberships, idempotency keys and
      audit events.
- [x] Synthetic seed creates two organisations and explicit workspace access.
- [x] Auth0 Next.js SDK owns login, logout, callback and encrypted session
      handling when managed mode is configured.
- [x] Auth0 subject maps to a local user; active user, organisation and
      membership are rechecked on every protected request.
- [x] Disabled users and memberships are denied without relying on UI state.
- [x] Development role preview cannot authenticate to protected APIs.

## Tenancy and permissions

- [x] Tenant-owned tables carry `organisation_id`; workspace records and
      memberships preserve the workspace boundary.
- [x] PostgreSQL row-level security denies cross-tenant reads and writes.
- [x] Every tenant query uses a transaction-scoped organisation and user
      context.
- [x] Workspace access requires an explicit active membership.
- [x] Organisation and workspace permissions are deny-by-default and typed.
- [x] Missing and inaccessible workspace records use the same safe response.

## Mutations and audit

- [x] Membership updates validate strict payloads and same-origin browser
      requests.
- [x] Membership writes require payload-bound idempotency keys.
- [x] Role/status change and audit event commit in one transaction.
- [x] The last active administrator cannot be removed.
- [x] Audit rows reject update and delete operations.
- [x] Login resolution and access denials create safe audit metadata.

## Verification

- [x] ESLint passes.
- [x] Strict TypeScript passes.
- [x] Production build passes.
- [x] Unit, integration and security tests pass.
- [x] A deterministic 32,769-decision corpus covers every workspace role and
      action plus vertical escalation, cross-tenant, missing, disabled and
      wrong-user membership cases.
- [x] All 24 organisation role/action combinations match the independent test
      policy matrix.
- [x] A 20-organisation, 160-workspace database dataset passes PostgreSQL RLS
      and explicit workspace-membership checks as a restricted role, including
      tenant-local reuse of the same idempotency key.
- [x] Protected API boundaries pass in desktop and mobile browser projects.
- [x] Development login, workspace access list and organisation administration
      remain visually complete at desktop and narrow widths.
- [ ] A real Auth0 tenant login/callback/logout smoke test requires deployment
      credentials and approved Auth0 callback URLs.

Dataset provenance, exact decision counts and third-party data handling are in
`docs/PHASE_2_DATASET_TEST_REPORT.md`.

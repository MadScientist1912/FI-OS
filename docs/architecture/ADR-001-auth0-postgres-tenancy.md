# ADR-001: Auth0 identity with PostgreSQL tenant enforcement

Date: 12 September 2026  
Status: Approved for Phase 2  
Owner: Product engineering

## Context

Finance Integrity OS needs managed authentication, immediate disabled-user
checks, explicit client-workspace access and non-disclosing cross-tenant
responses. Local development must remain usable with synthetic data before a
paid pilot environment exists.

## Decision

Use Auth0's maintained Next.js SDK for OIDC login, logout, callback handling and
encrypted server-managed session cookies. Map the immutable Auth0 `sub` claim
to a local user. Resolve the active organisation membership from PostgreSQL on
every protected request; provider identity alone never grants product access.

Use PostgreSQL row-level security as the second tenant boundary. All tenant
queries execute inside a transaction that sets local `app.organisation_id` and
`app.user_id` values. Every workspace action also requires an explicit active
workspace membership and a domain permission check.

Development preview mode is restricted to synthetic UI state and cannot call
protected Phase 2 APIs. When `FIO_AUTH_MODE=auth0`, missing provider settings
fail closed. Live environments must not enable demo auth.

## Consequences

- Auth0 owns credentials, MFA and account recovery; the application owns roles,
  organisation status and workspace authority.
- Disabling a local user or membership takes effect on the next request without
  waiting for the Auth0 session to expire.
- A user with more than one organisation needs the namespaced organisation
  claim until an organisation switcher is designed.
- Pilot deployment needs a configured Auth0 tenant, approved callback/logout
  URLs and a non-superuser PostgreSQL account.
- Authentication can be replaced behind the server access module if commercial
  or regional requirements change.

## Verification

Unit tests cover the role matrix. PostgreSQL-compatible integration tests apply
the real migration under a non-owner role and prove cross-tenant rows are
hidden, foreign writes are rejected, audit events are immutable and
idempotency keys cannot be reused with changed payloads. Browser tests prove
that development role state cannot authenticate to protected APIs.

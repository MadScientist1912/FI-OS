# Phase 2 dataset test report

Date: 12 September 2026

## Decision

Phase 2 passes the external-data-informed authorization and multi-tenant test
gate. No Phase 3 finance-processing behavior was exercised or added.

The closest Kaggle source is the
[Amazon.com Employee Access Challenge](https://www.kaggle.com/c/amazon-employee-access-challenge/data).
Its data files require Kaggle sign-in and acceptance of the competition rules,
and its historical approval outcome is not the Finance Integrity OS policy.
The repository therefore does not copy or redistribute those rows. The
published corpus size of 32,769 entries is used as the volume target.

Expected authorization outcomes come from the product's approved Phase 2 role
matrix. Scenario coverage follows
[NIST role-based access control](https://csrc.nist.gov/Projects/Role-Based-Access-Control)
and the
[OWASP authorization testing guide](https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/05-Authorization_Testing/README),
including vertical privilege escalation, horizontal tenant access, guessed
resource identifiers and disabled access.

## Results

| Dataset or check | Volume | Result |
| --- | ---: | --- |
| Deterministic workspace authorization corpus | 32,769 decisions | Pass |
| Expected allowed actions | 14,645 | Pass |
| Expected excess-privilege denials | 7,539 | Pass |
| Expected concealed resources | 10,585 | Pass |
| Cross-tenant references | 1,928 | Pass |
| Memberships belonging to another user | 3,698 | Pass |
| Disabled memberships | 2,587 | Pass |
| Missing memberships | 2,372 | Pass |
| Organisation role/action matrix | 24 combinations | Pass |
| PostgreSQL tenant dataset | 20 organisations, 160 workspaces | Pass |
| Tenant-scoped shared idempotency key | 20 independent records | Pass |
| Unit, integration and security suite | 17 tests | Pass |
| Desktop and mobile browser suite | 33 passed, 1 intentional skip | Pass |

Every generated decision matched an independent test oracle. The database test
ran the production migration, changed to a restricted application role, and
verified that each organisation saw exactly its eight workspace rows and only
the four workspaces explicitly assigned to its test user. All 20 attempts to
look up a neighbouring organisation's workspace returned no rows. The same
idempotency key was then written once per organisation, with each tenant seeing
only its own response and request hash.

## Reproduction

Run:

```text
npm test
npm run test:e2e
```

The corpus generator is deterministic and uses reserved `example.invalid`
addresses. It contains no client, Kaggle or other third-party records. Its
provenance and selection rationale are documented in `tests/datasets/README.md`.

## Remaining external dependency

A credentialed Auth0 redirect, callback, session and logout smoke test still
requires a configured Auth0 tenant and approved callback/logout URLs. The local
tests cover application-side authentication order, authorization, safe errors,
tenant isolation, idempotency and audit immutability without those credentials.

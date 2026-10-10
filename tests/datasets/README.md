# Phase 2 external-data testing

The Phase 2 security corpus is synthetic and deterministic. It contains no
client information and no copied third-party dataset rows.

## Sources and selection

- [Amazon.com Employee Access Challenge](https://www.kaggle.com/c/amazon-employee-access-challenge/data)
  is the closest Kaggle access-control dataset. Its published 32,769-row size is
  used as the stress-test target. The competition files are gated by Kaggle
  sign-in and competition rules, so they are not downloaded or redistributed.
  Its `ACTION` field records historical approvals rather than the required
  Finance Integrity OS policy and is therefore not used as an expected result.
- [NIST Role-Based Access Control](https://csrc.nist.gov/Projects/Role-Based-Access-Control)
  informs the role-assignment and transaction-authorisation dimensions.
- [OWASP Authorization Testing](https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/05-Authorization_Testing/README)
  informs horizontal access, vertical privilege escalation and insecure direct
  object reference probes.

`phase-two-access-corpus.ts` generates 32,769 expected decisions spanning all
workspace roles and actions, cross-tenant references, absent and disabled
memberships, memberships belonging to another user, and vertical privilege
escalation. `phase-two-multitenant-dataset.test.ts` separately loads 20 synthetic
organisations and 160 workspaces into the production migration, switches to a
restricted database role, and verifies row-level and explicit-membership access.


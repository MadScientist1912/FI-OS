# Operations and Support

## 1. Purpose

This document defines the minimum operating model for internal testing, controlled pilots and licensed V1 customers. It does not create a promise of unlimited support.

## 2. Operating ownership

| Area | Primary owner | Backup | Evidence |
|---|---|---|---|
| Customer and pilot communication | Finance and product founder | Engineering founder | Contact and decision log |
| Application availability | Engineering founder | Named contractor after approval | Monitoring and incident record |
| Security response | Engineering founder | Finance and product founder | Incident report and regression test |
| Financial-rule changes | Finance and product founder | Engineering founder | Rule version and golden-data results |
| Releases and rollback | Engineering founder | Finance and product founder | Release evidence pack |
| Billing and usage limits | Finance and product founder | Engineering founder | Usage ledger and customer terms |

## 3. Environment controls

### Local development

- Synthetic data only.
- Local database and storage emulator.
- No production credentials.
- Automated checks before merging.

### Internal test

- Synthetic or safely anonymised data only.
- Optional free preview with no customer financial data.
- Same configuration contracts as the proposed pilot where practical.
- Security, deletion, backup and recovery evidence retained.

### Controlled pilot

- Separate managed environment and secrets.
- Signed pilot and data-processing terms.
- Named users, client workspaces and capacity limits.
- Private storage, monitoring, backup and incident contacts enabled.

## 4. Monitoring minimums

| Signal | Trigger | Required response |
|---|---|---|
| Authentication denials | Unusual rate or privileged denial | Review actor, organisation and source without exposing target data |
| Failed processing jobs | Retry exhausted or repeated parser failure | Stop retry loop, preserve safe diagnostics and notify owner |
| Cross-tenant denial test | Any failure | Block release and investigate immediately |
| File access | Public access or expired-link reuse | Revoke access and activate incident procedure |
| AI usage | Approaching purchased limit | Warn authorised user and block new processing at limit |
| Export failures | Approved report missing or corrupt | Pause affected workflow and regenerate only after integrity review |
| Storage or database capacity | Agreed threshold exceeded | Prevent uncontrolled growth and approve capacity change |

## 5. Support severity

| Severity | Definition | Initial action target | Example |
|---|---|---|---|
| Critical | Confirmed data exposure, cross-tenant access or material integrity failure | Immediate during contracted support window | Another customer can access a workspace |
| High | Core workflow unavailable or approved output materially incorrect | Same business day | Matching job repeatedly fails for approved format |
| Medium | Important function impaired with workaround | Two business days | Filter or export formatting problem |
| Low | Cosmetic issue, question or improvement request | Next planned review | Label or spacing defect |

Response targets apply only when included in the customer's purchased support terms.

## 6. Release procedure

1. Freeze the release candidate and assign a version.
2. Run static, unit, contract, integration, end-to-end and security tests.
3. Record golden-dataset versions and accuracy results.
4. Review migrations, backup, rollback and deletion impact.
5. Confirm no critical or high defect remains open.
6. Approve the release through both founder roles.
7. Deploy to the controlled environment.
8. Run smoke tests using non-sensitive records.
9. Monitor processing, access and error signals.
10. Retain release evidence and communicate material changes.

## 7. Backup and recovery

- Define recovery point and recovery time targets before accepting customer data.
- Back up relational records and required private storage metadata.
- Encrypt backups and restrict access.
- Test restoration into an isolated environment before the pilot.
- Verify restored tenant boundaries and evidence-to-export integrity.
- Record the date, version, operator, result and corrective actions.

## 8. Data deletion

Deletion must address the application record, source file, derived evidence, queued jobs, exports and the documented backup lifecycle. The user-facing state must show whether deletion is scheduled, processing, completed or failed. A completed deletion must be verified through access attempts and future-processing checks.

## 9. Customer offboarding

1. Confirm contractual end date and authorised requester.
2. Disable new processing and revoke users or links.
3. Provide permitted exports within the agreed period.
4. Apply retention and deletion policy.
5. Verify deletion and record evidence.
6. End hosting or support obligations according to the licence terms.
7. Preserve only legally and contractually permitted operational records.

## 10. Service review metrics

- Successful and failed jobs by type.
- Median and 95th-percentile processing time.
- Matching precision and reviewer correction rate.
- Source-link completeness.
- Open defects by severity and age.
- Support hours by customer and cause.
- Storage, AI and processing cost by customer.
- Licence and usage consumption.


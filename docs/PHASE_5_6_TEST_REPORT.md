# Phase 5/6 and Firebase test report

Updated: 27 September 2026

## Automated scope

- Phase 5 golden ratio: £42,600 / £480,000 produces exactly 888 basis points, displayed as 8.88%, with both evidence IDs retained.
- The approved financial-statement CSV layout converts decimal values to exact minor units and rejects ambiguous headers.
- Missing and conflicting approved values become gaps and do not produce a ratio.
- Assessment approval is rejected before review and while a gap remains open.
- Case lifecycle rejects state shortcuts.
- Required evidence gaps block approval.
- Closure requires an outcome, rationale and approver.
- Assisted narrative remains `unapproved` and cites every source event.
- Existing Phase 0–4 unit, integration, security and browser regressions remain in the standard suite.

## External checks still required

This repository cannot provision or certify the client’s Firebase and Microsoft tenants. Before a managed pilot, run a credentialed smoke test that verifies Microsoft OAuth redirect configuration, TOTP enrollment and challenge in Microsoft Authenticator, revoked-session handling, disabled membership handling, Firestore IAM, index deployment, backup/restore and the regional configuration.

Firestore owns upload metadata, processing jobs, evidence and reviews, Control records, assessments and investigations. Private file bytes remain behind the storage adapter. Run the complete credentialed upload-to-export journey before setting `FIO_FIREBASE_MANAGED_JOURNEY_READY=true` or describing the service as end-to-end ready.

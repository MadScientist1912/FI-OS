# Pilot and Release Runbook

## 1. Purpose

Define the evidence required to move from local MVP testing into a controlled customer pilot and provide a repeatable operating procedure for onboarding, support and rollback.

## 2. Pilot eligibility

A pilot customer must have:

- A named commercial sponsor
- A named operational reviewer
- One agreed client or entity
- One repeatable approved data pack
- Defined baseline workflow and time measurement
- Signed pilot and data-processing terms
- Agreed user count, file limits and processing limits
- Agreed success measures and end date
- Support and incident contacts

## 3. Release gate

### Product

- Assess, Control and Investigate operate in one workspace.
- Evidence is reused without repeated upload or re-keying.
- Final outputs require human approval.
- Draft and approved output states are clear.

### Accuracy

- Matching precision target passes.
- Extraction accuracy and source-location results are documented.
- Unsupported documents fail closed.
- Known limitations are communicated.

### Security and privacy

- Tenant-isolation tests pass.
- No unresolved critical security defect.
- Private storage and expiring access tested.
- Retention, deletion, backup and restore tested.
- Pilot and data-processing terms signed.
- Incident procedure and contacts approved.

### Operations

- Monitoring and job failure alerts are active.
- Support owner and response expectations are documented.
- Usage limits are configured.
- Rollback and access-revocation procedures are tested.
- Release version and test evidence are retained.

## 4. Pilot onboarding sequence

1. Confirm pilot scope and approved users.
2. Create organisation and client workspace.
3. Configure retention, file and usage limits.
4. Verify roles using non-sensitive data.
5. Validate the customer data pack outside the application where contractually permitted.
6. Upload a controlled sample.
7. Demonstrate source review, correction and approval.
8. Record baseline completion time.
9. Begin the agreed pilot workflow.

## 5. Daily pilot operations

- Review failed and delayed processing jobs.
- Review high-severity security or access events.
- Confirm usage remains within purchased limits.
- Record customer-reported defects and operational workarounds.
- Avoid direct database changes; use audited application operations.
- Preserve a reproducible synthetic test for every confirmed defect.

## 6. Weekly pilot review

| Area | Measure |
|---|---|
| Adoption | Active users and completed workflows |
| Efficiency | Time per data pack and reviewer effort |
| Accuracy | Match precision, correction rate and false exceptions |
| Trust | Source-link completeness and approval compliance |
| Reliability | Failed jobs, retries and unresolved defects |
| Cost | Storage, model and processing cost per data pack |
| Commercial | Feedback, conversion intent and next decision |

## 7. Incident and pause conditions

Pause affected processing immediately for:

- Suspected cross-tenant access
- Exposed credential or public file access
- Uncontrolled deletion or retention failure
- Material unsupported conclusion presented as approved
- Corrupt or unrecoverable customer output
- Repeated high-severity processing failure

The founders decide whether to pause one workspace or the entire pilot based on scope and evidence.

## 8. Rollback procedure

1. Stop new processing.
2. Revoke affected sessions or links.
3. Preserve safe audit and diagnostic evidence.
4. Restore the previously approved application version if safe.
5. Verify database and file integrity.
6. Communicate status through agreed contacts.
7. Add regression coverage before resuming.

## 9. Pilot completion report

The report records:

- Initial problem and baseline
- Data pack and workflow scope
- User and processing volumes
- Time reduction
- Accuracy and correction metrics
- Material defects and resolutions
- Customer feedback
- Actual operating cost
- Purchase or conversion decision
- Agreed V1 changes

## 10. Conversion gate

Move from pilot to fixed-version licence only when the customer accepts the defined version scope, limits, support period, upgrade policy, hosting arrangement and data responsibilities.

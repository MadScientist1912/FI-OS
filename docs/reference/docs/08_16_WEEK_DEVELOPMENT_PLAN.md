# 16-Week Development Plan

## Delivery model

- Two-week themes are divided into weekly demonstrable outcomes.
- One integrated workflow remains the priority.
- Scope is frozen weekly.
- Customer discovery continues while development proceeds.
- Production hosting remains GBP 0 through internal MVP testing.
- Pilot spending is released only after the Week 14 gate.

## Weekly operating rhythm

| Day | Activity |
|---|---|
| Monday | Confirm one weekly outcome, acceptance criteria and owners |
| Tuesday | Implement the smallest vertical slice |
| Wednesday | Demonstrate current workflow and record feedback |
| Thursday | Complete tests, error states and documentation |
| Friday | Review evidence, risks, cost, scope and release readiness |

## Month 1: Foundation and evidence

### Week 1 - Product contract and workspace skeleton

**Product**

- Confirm buyer, primary user and repeatable data pack.
- Finalise navigation, screen register and accepted file formats.
- Freeze V1 boundaries.

**Build**

- Initialise monorepo, formatting, tests and automated checks.
- Establish application shell and design tokens.
- Establish local database and storage emulator.
- Create architecture and decision records.

**Customer**

- Complete five interviews.
- Obtain synthetic or safely anonymised example files.

**Exit gate**

- One buyer, one primary workflow and one approved data pack.

### Week 2 - Identity, tenancy and workspaces

**Build**

- Add organisations, users, memberships, roles and workspaces.
- Integrate managed authentication.
- Implement shared tenant-scoped database access.
- Add initial security and business audit events.

**Tests**

- Cross-organisation read and write denied.
- Disabled user rejected.
- Role boundary demonstrated.

### Week 3 - Secure file ingestion

**Build**

- Add approved upload types and limits.
- Add checksums, duplicate detection and processing states.
- Add local private storage abstraction.
- Add retention and deletion operations.

**Tests**

- Unsupported, oversized and duplicate files handled safely.
- Deleted files cannot be retrieved.

### Week 4 - Evidence fabric

**Build**

- Parse approved CSV and XLSX layouts.
- Add limited supported PDF extraction.
- Create evidence items and normalised transactions.
- Implement source viewer and correction workflow.

**Exit gate**

- Reviewer can trace a displayed value back to its source.

## Month 2: Control workflow

### Week 5 - Deterministic exact matching

- Implement decimal money handling.
- Add exact match rules by approved amount, date and reference.
- Store method, reason, score and rule version.
- Create first financial golden dataset.

### Week 6 - Tolerances and exceptions

- Add explicitly configured date and amount tolerances.
- Add duplicate and unmatched-item detection.
- Add supplier bank-detail change alert.
- Add severity and evidence relationships.

### Week 7 - Human review workflow

- Add accept, reject, correct, comment and assign actions.
- Add append-only decisions.
- Add exception-to-case operation.
- Complete relevant audit coverage.

### Week 8 - Control alpha

- Complete Control dashboard and filters.
- Add control summary and exception export.
- Run labelled matching evaluation.
- Demonstrate the complete Control workflow to design partners.

**Exit gate**

- At least 95% precision on agreed labelled matches.
- Every exception includes reason and source evidence.

## Month 3: Assess and Investigate

### Week 9 - Assessment extraction

- Implement only the approved financial-field set.
- Add confidence, source location and human correction.
- Reject unsupported layouts safely.

### Week 10 - Ratios and assessment output

- Add approved calculations with formulas and input links.
- Add inconsistency questions and evidence gaps.
- Add assessment status and approval flow.
- Generate versioned draft output.

### Week 11 - Investigation workspace

- Complete exception-to-case journey.
- Add case ownership, severity and lifecycle.
- Build source-linked timeline.
- Add evidence-gap checklist.

### Week 12 - Case decision and export

- Add editable assisted narrative.
- Enforce human approval before closure.
- Record correction and decision reasons.
- Generate versioned case pack.

**Exit gate**

- Exception moves from Control to Investigate without re-upload or re-keying.

## Month 4: Integration, hardening and pilot gate

### Week 13 - Integrated workspace

- Connect global and client navigation.
- Complete portfolio and workspace dashboards.
- Add cross-workflow statuses and counts.
- Verify evidence reuse across all modules.

### Week 14 - Internal MVP test gate

- Add bounded retry, timeout and rate-limit handling.
- Complete security, deletion and backup tests locally.
- Complete extraction and unsupported-claim evaluation.
- Fix critical workflow and accessibility defects.
- Prepare release evidence pack.

**Gate decision**

Production spending remains locked unless all critical criteria pass.

### Week 15 - Controlled pilot preparation

- Approve live pilot environment and release deferred budget.
- Complete pilot and data-processing terms.
- Configure isolated managed services.
- Establish monitoring, backup, support and incident contacts.
- Configure one committed pilot workspace.

### Week 16 - Controlled pilot launch

- Train initial users.
- Capture baseline workflow time.
- Process agreed pilot data pack.
- Measure matching, corrections, exceptions and review time.
- Record defects and conversion actions.

## MVP test gate criteria

- Integrated Assess, Control and Investigate journey works in one workspace.
- Tenant-isolation suite passes.
- Matching precision target passes.
- Every material conclusion is source-linked.
- Human approval is enforced.
- Deletion and backup tests pass.
- No unresolved critical security defect.
- Pilot scope and support owner are defined.
- At least one pilot is committed, preferably paid.

## Scope-control rule

Any work that does not improve the agreed pilot journey, safety or paid conversion is deferred. New features require an explicit decision record, named owner, test data and timeline impact.

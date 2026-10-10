# Phase 1 acceptance gate

Phase 2 remains blocked until every required Phase 1 item below is complete.

## Product and design

- [x] Landing page explains the three connected workflows.
- [x] App shell provides global and workspace navigation.
- [x] Admin, lead, reviewer and auditor presentation states are selectable.
- [x] Cards, metrics, tables, status badges, forms and action panels use shared tokens.
- [x] Evidence source drawer and reviewer confirmation dialog work in the browser.
- [x] Empty, unavailable, loading, success and safe error states are designed.
- [x] Backend-dependent controls clearly identify their later phase.
- [x] Synthetic content is labelled and contains no customer data.

## Verification

- [x] ESLint passes.
- [x] Strict TypeScript passes.
- [x] Unit tests pass.
- [x] Production build passes.
- [x] Chromium desktop E2E passes.
- [x] Chromium narrow-viewport E2E passes.
- [x] Desktop landing, dashboard, evidence, control and assess views visually inspected.
- [x] Narrow landing, dashboard and workspace views visually inspected.
- [x] No observed page-level horizontal overflow or clipped action controls.
- [x] All Phase 1 routes render without browser exceptions at desktop and narrow widths.
- [x] Reviewer dialogs and the evidence drawer support focus entry, Tab containment, Escape and focus restoration.
- [x] Workspace form validation and safe not-found recovery paths pass browser tests.
- [x] Every evidence drawer shows the selected synthetic source row and field.

The checked verification results and any limitations are recorded in `VERIFICATION.md` after the final run.

# Finance Integrity OS

## MVP Documentation Pack

This pack is the implementation baseline for building and testing Finance Integrity OS from the ground up. It is written for a two-founder team using Cursor and a local-first development model.

**Target:** integrated MVP completed and internally tested in 16 weeks  
**Production-hosting cost before MVP gate:** GBP 0  
**Initial buyer:** UK accounting and advisory practices serving SME clients  
**Commercial model:** fixed-version licence, paid onboarding, prepaid usage and paid major upgrades

## Product definition

Finance Integrity OS is one secure evidence-and-decision platform with three connected workspaces:

| Workspace | Purpose | MVP output |
|---|---|---|
| Assess | Review financial credibility before a decision | Source-linked fields, ratios, inconsistencies and questions |
| Control | Reconcile records and identify operational exceptions | Matches, duplicates, unmatched items and change alerts |
| Investigate | Examine high-risk exceptions after detection | Timeline, evidence gaps, narrative, decision log and case pack |

All three workspaces reuse the same client record, files, evidence items, decisions and audit events.

## Documentation map

| Document | Use |
|---|---|
| `docs/01_PRODUCT_SCOPE.md` | Product vision, target user, boundaries and outcomes |
| `docs/02_REQUIREMENTS.md` | Functional requirements, non-functional requirements and user stories |
| `docs/03_UX_AND_LAYOUT.md` | Navigation, screen layout, design system and accessibility |
| `docs/04_ARCHITECTURE.md` | System components, module boundaries, environments and processing flows |
| `docs/05_DATA_MODEL_AND_API.md` | Core entities, evidence lineage, state models and API surface |
| `docs/06_SECURITY_AND_AI_GOVERNANCE.md` | Tenant isolation, file security, data handling and AI controls |
| `docs/07_TEST_AND_QUALITY_PLAN.md` | Automated tests, financial golden datasets and release evidence |
| `docs/08_16_WEEK_DEVELOPMENT_PLAN.md` | Weekly build, customer and quality outcomes |
| `docs/09_BACKLOG_AND_ACCEPTANCE.md` | Prioritised epics, tickets and definition of done |
| `docs/10_PILOT_AND_RELEASE_RUNBOOK.md` | Pilot preparation, launch gates, support and rollback |
| `docs/11_FINANCE_AND_STAGE_GATES.md` | Pre-MVP and post-MVP expenditure controls |
| `docs/12_DECISION_LOG.md` | Approved architecture and product decisions |
| `design/SCREEN_REGISTER.md` | Screen-by-screen implementation register |
| `planning/DELIVERY_CHECKLIST.md` | Weekly founder review and evidence checklist |

## Recommended reading order

1. Product scope
2. Requirements
3. UX and layout
4. Architecture
5. Data model and API
6. Security and AI governance
7. Test plan
8. Development plan
9. Backlog
10. Pilot runbook
11. Finance gates

## Non-negotiable controls

- One buyer segment and one repeatable pilot data pack before expansion.
- One shared evidence model, not three disconnected products.
- Deterministic financial rules before model-generated explanations.
- Every material conclusion linked to source evidence.
- Human review required before any final output.
- Tenant isolation enforced in server and database access.
- No live customer data or paid production environment before the MVP gate.
- No bank feeds, ERP integrations or automated regulated decisions in V1.
- Every feature must include tests and auditable error handling.

## Delivery stages

| Stage | Environment | Data | Production spend | Exit condition |
|---|---|---|---|---|
| Build | Local development | Synthetic | GBP 0 | Core workflows implemented |
| Internal test | Local and optional free preview | Synthetic or safely anonymised | GBP 0 | Test and security gates pass |
| Controlled pilot | Isolated pilot environment | Contractually approved customer data | Released after gate | Pilot outcomes measured |
| V1 licence | Managed production environment | Approved customer data | Customer-funded limits | Paid conversion and support model |

## Target application repository

```text
finance-integrity-os/
  apps/
    web/
  services/
    worker/
  packages/
    contracts/
    database/
    finance-rules/
    permissions/
    ui/
  docs/
  tests/
    golden-data/
    integration/
    end-to-end/
    security/
  scripts/
  README.md
```

## Ownership

| Area | Finance/Product Founder | AI/Engineering Founder |
|---|---|---|
| Customer discovery and pilot scope | Accountable | Consulted |
| Financial rules and labelled datasets | Accountable | Responsible for implementation |
| UX acceptance and workflow value | Accountable | Responsible for delivery |
| Architecture and code quality | Consulted | Accountable |
| Security and data handling | Joint approval | Accountable for implementation |
| Testing and release evidence | Joint approval | Responsible for automation |
| Pricing, licences and pilot conversion | Accountable | Consulted |

No document in this pack is legal, regulatory, accounting or security certification. Live-data use requires appropriate professional review and customer terms.

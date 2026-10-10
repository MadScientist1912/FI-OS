# UX, Navigation and Layout

## 1. Experience goal

The platform should feel calm, rigorous and review-oriented. It must make evidence, uncertainty, status and human responsibility visible. It must not resemble a trading application or use visual design that implies unsupported certainty.

## 2. Information architecture

### Global navigation

| Item | Purpose |
|---|---|
| Portfolio | Cross-client attention queue and status |
| Clients | Find, create and manage client workspaces |
| Reports | Approved assessments, control summaries and case packs |
| Activity | Organisation-wide operational and audit events |
| Administration | Users, roles, policies, licence and usage |

### Client workspace navigation

| Tab | Purpose |
|---|---|
| Overview | Client health, workflow progress and next action |
| Evidence | Files, facts, transactions and source viewer |
| Control | Matches, exceptions and reviewer decisions |
| Assess | Financial fields, ratios, gaps and questions |
| Investigate | Cases, timelines, missing evidence and outcomes |
| Exports | Draft and approved output versions |
| Audit | Complete client activity trail |

## 3. Page shell

Every authenticated page uses:

1. A 240 px collapsible global navigation.
2. An organisation switch indicator without cross-tenant data leakage.
3. A page header with title, context, status and primary action.
4. A main content region no wider than 1,440 px.
5. A contextual side panel only when evidence or approval information is required.
6. A persistent client header inside a client workspace.

### Client header contents

- Client name and internal reference
- Engagement owner
- Reporting period
- Retention policy summary
- Last successful processing time
- Draft, review or approved status
- Unresolved review count

## 4. Main screen layouts

### Portfolio

| Region | Content |
|---|---|
| Summary row | Active clients, processing failures, high-risk exceptions, pending approvals |
| Attention queue | Priority, client, issue, age, owner and next action |
| Client table | Workflow status, evidence health, open cases and latest approved output |
| Activity rail | Recent uploads, corrections, approvals and exports |

Primary action: **Create client workspace**.

### Client overview

| Region | Content |
|---|---|
| Workflow strip | Evidence, Control, Assess, Investigate and approval status |
| Next action | Highest-priority safe action with owner |
| Evidence health | Missing files, warnings and last processing state |
| Exception summary | Severity and age distribution |
| Decisions | Recent reviewer and approver outcomes |
| Latest output | Current approved version and export action |

### Evidence upload

The upload flow uses a stepper:

1. Select evidence type and period.
2. Choose approved files.
3. Validate type, size, checksum and malware status.
4. Preview detected columns or document fields.
5. Confirm required mappings.
6. Process and display status.

Users must be able to leave the page without losing background-job visibility.

### Evidence viewer

| Column | Content |
|---|---|
| Left | File list and evidence-item filters |
| Centre | Source page, sheet, cell or transaction row |
| Right | Original value, normalised value, method, confidence, review and linked outputs |

Primary actions: accept, correct, mark unsupported and comment.

### Control centre

Header metrics show imported count, matched count and value, unmatched count and value, duplicates, supplier-detail changes and completion percentage.

The main table includes severity, rule, plain-language reason, amount, counterparty, date, source, owner, status and age. Filters must be URL-addressable and preserved when opening a record.

### Assess workspace

Sections are ordered as entity summary, extracted fields, approved ratios, inconsistencies, evidence gaps, reviewer questions and approval.

Each metric opens an explanation panel containing inputs, formula, source, calculation version and review state.

### Investigation workspace

| Region | Content |
|---|---|
| Header | Case ID, owner, severity, status, due date and originating exception |
| Timeline | Chronological source-linked events |
| Evidence panel | Available, requested and missing evidence |
| Narrative | Editable assisted draft with source references |
| Decision panel | Outcome, rationale, reviewer and approver |
| Activity rail | Comments, corrections and status changes |

## 5. Status language

### Evidence

`Unreviewed`, `Verified`, `Corrected`, `Unsupported`, `Superseded`

### Processing

`Waiting`, `Validating`, `Processing`, `Needs input`, `Completed`, `Completed with warnings`, `Failed`, `Deleted`

### Workflow output

`Draft`, `Needs evidence`, `Under review`, `Approved`, `Rejected`, `Superseded`

### Case

`Open`, `Triage`, `Evidence required`, `Analysis`, `Awaiting approval`, `Closed`, `Reopened`

Statuses must always include text and an icon. Colour alone is insufficient.

## 6. Visual system

### Colour tokens

| Token | Value | Use |
|---|---|---|
| Ink 900 | `#16202A` | Primary text and navigation |
| Slate 600 | `#586574` | Secondary text |
| Canvas | `#F6F8FA` | Application background |
| Surface | `#FFFFFF` | Cards, tables and panels |
| Trust Blue | `#2166D1` | Primary actions and links |
| Review Amber | `#B76E00` | Warnings and pending review |
| Risk Red | `#B42318` | High severity and destructive actions |
| Evidence Green | `#18794E` | Verified or approved evidence |
| Border | `#D8DEE6` | Dividers and controls |

### Typography and spacing

- Inter with system-ui fallback
- Tabular numerals for financial tables
- 8 px spacing system
- Page title: 28/36 px
- Section title: 20/28 px
- Body: 14-16/22-24 px
- Metadata: minimum 12/18 px

### Core components

- Status and severity badges
- Evidence-reference chip
- Source viewer
- Confidence indicator with explanation
- Processing stepper
- Review decision panel
- Exception table
- Timeline
- Evidence-gap checklist
- Approval banner
- Empty, warning, error and restricted states

## 7. Interaction rules

- The primary action is singular and visible.
- Destructive actions require confirmation and explain the consequence.
- Filters and table state survive navigation.
- Users can inspect source evidence without losing their place.
- Draft assisted content is visually distinct from verified facts.
- Bulk actions are available only for low-risk homogeneous records.
- Keyboard access must cover tables, dialogs, evidence navigation and decisions.

## 8. Accessibility acceptance

- WCAG 2.2 AA target
- Minimum 4.5:1 normal-text contrast
- Visible keyboard focus
- Semantic headings and table labels
- Form labels and inline error explanation
- Error summary at the top of failed forms
- No status conveyed by colour alone
- Zoom to 200% without loss of operation

# Screen Register

## Global screens

| ID | Screen | Primary user | Main action | MVP acceptance |
|---|---|---|---|---|
| UI-001 | Sign in | All | Authenticate | Safe errors; disabled user denied |
| UI-002 | Portfolio dashboard | Admin, Lead | Open highest-priority client task | Counts reconcile to authorised records |
| UI-003 | Client list | Admin, Lead, Reviewer | Find or create workspace | Search and role restrictions work |
| UI-004 | Reports | Lead, Reviewer, Auditor | Open or download approved output | Draft and approved versions distinct |
| UI-005 | Organisation activity | Admin, Auditor | Filter audit events | No raw restricted data displayed |
| UI-006 | Administration | Admin | Manage users, roles and policies | Changes confirmed and audited |

## Client workspace screens

| ID | Screen | Main content | Primary action | Critical state |
|---|---|---|---|---|
| UI-010 | Workspace overview | Workflow strip, evidence health, exceptions, decisions | Continue next action | Empty, processing, review, approved |
| UI-011 | Upload evidence | File type, period, validation and mapping | Submit approved file | Invalid, duplicate, failed, needs input |
| UI-012 | Evidence library | Files, evidence types, status and filters | Open evidence item | Deleted and unsupported |
| UI-013 | Source viewer | Source content, values, method and links | Accept or correct | Unreviewed, corrected, unsupported |
| UI-020 | Control dashboard | Match and exception metrics | Open review queue | Processing and no-data |
| UI-021 | Match review | Candidate records, reason and score | Accept or reject | Conflict and stale decision |
| UI-022 | Exception queue | Severity, reason, amount, owner and age | Assign or decide | High severity and overdue |
| UI-023 | Exception detail | Rule, evidence, comments and decisions | Open case | Missing evidence |
| UI-030 | Assessment | Fields, ratios, questions and gaps | Submit for approval | Needs evidence |
| UI-031 | Assessment approval | Output diff, sources and reviewer notes | Approve or reject | Unreviewed source |
| UI-040 | Case list | Status, severity, owner and due date | Open case | Overdue and awaiting approval |
| UI-041 | Case workspace | Timeline, evidence gaps, narrative and decision | Submit outcome | Missing rationale or evidence |
| UI-042 | Case approval | Outcome, rationale, sources and history | Approve closure | Unapproved assisted content |
| UI-050 | Exports | Version, status, creator and date | Generate or download | Draft watermark and expired link |
| UI-051 | Workspace audit | Actor, action, subject and time | Filter history | Restricted event metadata |

## Reusable component register

| ID | Component | Used in |
|---|---|---|
| C-001 | Application shell | All authenticated screens |
| C-002 | Client context header | All workspace screens |
| C-003 | Status badge | Tables, headers and detail views |
| C-004 | Severity badge | Exceptions and cases |
| C-005 | Evidence-reference chip | Evidence, Control, Assess and Investigate |
| C-006 | Source viewer | Evidence and approval screens |
| C-007 | Processing stepper | Upload and job status |
| C-008 | Review decision panel | Matches, exceptions, evidence and approvals |
| C-009 | Evidence-gap checklist | Assess and Investigate |
| C-010 | Timeline | Investigation and audit |
| C-011 | Approval banner | Assessment, case and exports |
| C-012 | Empty/error/restricted state | Every workflow |

## Responsive policy

The MVP is desktop-first for professional review. At widths below 1,024 px, navigation collapses and side panels become drawers. Financial comparison tables may scroll horizontally. No information or action may disappear solely because of viewport size.

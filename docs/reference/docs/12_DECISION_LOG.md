# Product and Architecture Decision Log

This file records decisions that change scope, architecture, data handling, release risk or commercial commitments.

## Active decisions

| ID | Decision | Reason | Status |
|---|---|---|---|
| D-001 | Build one integrated evidence platform with three workflow views. | Avoid duplicated data and disconnected audit trails. | Approved |
| D-002 | Make Control production-ready first; keep Assess and Investigate thin. | Control has the clearest repeatable operational workflow. | Approved |
| D-003 | Use a modular monolith plus one Python worker. | Lowest operating complexity for two founders. | Approved |
| D-004 | Use PostgreSQL as the system of record. | Relational integrity, transactions and tenant-aware data. | Approved |
| D-005 | Use managed authentication. | Reduce risk and delivery time. | Approved |
| D-006 | Use deterministic finance rules before assisted explanation. | Accuracy, reproducibility and auditability. | Approved |
| D-007 | Require source links and human approval for material conclusions. | Trust and controlled decision-making. | Approved |
| D-008 | Keep production hosting at GBP 0 until internal MVP testing passes. | Protect cash and avoid premature live-data risk. | Approved |
| D-009 | Use synthetic or safely anonymised data before the pilot gate. | Reduce privacy and security exposure. | Approved |
| D-010 | Use fixed-version licences with capped usage and paid major upgrades. | Avoid unlimited lifetime service obligations. | Approved |

## Decision record structure

Every new decision records:

- Decision ID and title
- Date and owner
- Context and problem
- Options considered
- Selected decision
- Product, technical, security and commercial consequences
- Cost and schedule impact
- Required tests or migration
- Reversal conditions
- Approval status

## Pending decisions

| ID | Question | Decision deadline | Evidence needed |
|---|---|---|---|
| P-001 | Managed authentication provider | Before Week 2 implementation | Price, tenant support, security and local development |
| P-002 | Pilot cloud provider | Week 14 gate | UK/EU region, cost, backup, private storage and operations |
| P-003 | Supported PDF layouts | Before Week 4 | Design-partner sample set and extraction evaluation |
| P-004 | Approved assessment fields and ratios | Before Week 9 | Buyer interviews and finance-founder sign-off |
| P-005 | V1 capacity limits | Before pilot terms | Data-pack size, model cost and customer willingness to pay |

## Superseded decisions

Move a decision here rather than deleting it. Record the replacing decision ID and reason so the project history remains understandable.

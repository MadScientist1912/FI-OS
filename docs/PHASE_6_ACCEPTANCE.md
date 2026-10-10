# Phase 6 Investigate acceptance

**Implementation state:** Thin pilot slice implemented; external Firebase smoke test pending.

| Requirement | Evidence |
|---|---|
| FI-050 exception-to-case | Case creation can reference a Firestore Control exception and reuses its evidence item IDs without copying evidence. Manual cases require explicit authority. |
| FI-051 lifecycle | The domain allows only documented state transitions and records each action in the audit collection. |
| FI-052 timeline | Case events retain evidence item IDs and the managed UI presents them beside each event. |
| FI-053 evidence gaps | Required, received and waived states are durable. Required gaps block approval and changes are audited. |
| FI-054 assisted narrative | The deterministic source template lists evidence IDs and is visibly stored and rendered as `unapproved`. It cannot decide or close a case. |
| FI-055 closure | Only a lead can close or reopen. Closure requires outcome, rationale and approver, and is blocked by required gaps. |
| FI-056 case pack | Only a closed case downloads. The JSON pack contains origin, timeline, evidence references, gaps, narrative, decisions and SHA-256 checksum. |

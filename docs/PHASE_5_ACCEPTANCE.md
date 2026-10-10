# Phase 5 Assess acceptance

**Implementation state:** Thin pilot slice implemented; external Firebase smoke test pending.

| Requirement | Evidence |
|---|---|
| FI-040 approved field extraction | Firestore assessment creation accepts only reviewed Revenue/Turnover and Net profit/Profit after tax evidence, retaining confidence, file ID and source location. Missing or conflicting values are not guessed. |
| FI-041 financial ratios | Net margin uses integer minor units and basis points, records `net_profit / revenue × 100`, calculation version and both evidence IDs. Unit tests cover the documented 8.88% result. |
| FI-042 questions and gaps | Missing evidence and conflicting accepted values create open questions and prevent a ratio. |
| FI-043 approval | The domain transition blocks approval before `under_review` and while any gap is open. The API requires workspace-lead `assessment.approve` authority. |
| FI-044 export | Only an approved assessment downloads. The JSON pack includes approval identity, version, ratio details, source appendix and SHA-256 checksum. |

The approved pilot template is `pilot-financial-fields/v1`. Expansion requires a recorded client finance decision.

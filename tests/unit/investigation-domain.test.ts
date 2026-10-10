import assert from "node:assert/strict";
import test from "node:test";
import { SafeDomainError } from "../../packages/contracts/src/errors";
import {
  createAssistedNarrative,
  transitionCase,
  type CaseGap,
} from "../../packages/investigate/src/domain";

test("case lifecycle blocks shortcuts and closure with required evidence", () => {
  assert.equal(transitionCase("open", "triage", []), "triage");
  assert.throws(() => transitionCase("open", "analysis", []), SafeDomainError);
  const gaps: CaseGap[] = [
    { id: "gap_1", description: "Supplier call record", status: "required" },
  ];
  assert.throws(
    () => transitionCase("analysis", "awaiting_approval", gaps),
    SafeDomainError,
  );
});

test("case closure requires outcome, rationale and an identified approver", () => {
  assert.throws(
    () => transitionCase("awaiting_approval", "closed", [], { outcome: "substantiated" }),
    SafeDomainError,
  );
  assert.equal(
    transitionCase("awaiting_approval", "closed", [], {
      outcome: "substantiated",
      rationale: "Independent verification supports the recorded account.",
      approverUserId: "usr_lead",
    }),
    "closed",
  );
});

test("assisted narrative stays unapproved and cites every source event", () => {
  const narrative = createAssistedNarrative({
    title: "Supplier bank details changed",
    timeline: [
      { description: "Details changed", evidenceItemId: "EV-201" },
      { description: "Payment posted", evidenceItemId: "EV-202" },
    ],
    gaps: [],
  });
  assert.equal(narrative.status, "unapproved");
  assert.deepEqual(narrative.sourceEvidenceItemIds, ["EV-201", "EV-202"]);
  assert.match(narrative.text, /No conclusion is approved/);
});

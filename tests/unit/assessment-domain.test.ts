import assert from "node:assert/strict";
import test from "node:test";
import { SafeDomainError } from "../../packages/contracts/src/errors";
import {
  buildAssessment,
  nextAssessmentStatus,
  type AssessmentEvidence,
} from "../../packages/assess/src/domain";
import { parseAssessmentCsv } from "../../packages/assess/src/csv";

const evidence = (
  id: string,
  label: string,
  amountMinor: string,
): AssessmentEvidence => ({
  id,
  label,
  amountMinor,
  currency: "GBP",
  confidence: 0.98,
  sourceFileId: "file_statement",
  sourceLocation: { sheet: "P&L", row: id === "EV-1" ? 12 : 28 },
  reviewStatus: "accepted",
});

test("assessment ratios preserve source IDs and use exact integer basis points", () => {
  const result = buildAssessment([
    evidence("EV-1", "Revenue", "48000000"),
    evidence("EV-2", "Net profit", "4260000"),
  ]);
  assert.equal(result.gaps.length, 0);
  assert.equal(result.ratios[0]?.valueBasisPoints, "888");
  assert.equal(result.ratios[0]?.displayValue, "8.88%");
  assert.deepEqual(result.ratios[0]?.inputEvidenceItemIds, ["EV-2", "EV-1"]);
});

test("missing and conflicting inputs become explicit review gaps", () => {
  const missing = buildAssessment([evidence("EV-1", "Revenue", "48000000")]);
  assert.equal(missing.gaps[0]?.type, "missing");
  assert.equal(missing.ratios.length, 0);

  const conflict = buildAssessment([
    evidence("EV-1", "Revenue", "48000000"),
    evidence("EV-3", "Turnover", "49000000"),
    evidence("EV-2", "Net profit", "4260000"),
  ]);
  assert.equal(conflict.gaps[0]?.type, "conflict");
  assert.equal(conflict.fields.some((field) => field.key === "revenue"), false);
  assert.equal(conflict.ratios.length, 0);
});

test("assessment approval is blocked before review and while gaps remain", () => {
  assert.equal(nextAssessmentStatus("draft", "submit", true), "needs_evidence");
  assert.equal(nextAssessmentStatus("draft", "submit", false), "under_review");
  assert.throws(
    () => nextAssessmentStatus("under_review", "approve", true),
    SafeDomainError,
  );
  assert.equal(nextAssessmentStatus("under_review", "approve", false), "approved");
});

test("approved financial-statement CSV creates exact minor-unit candidates", () => {
  const fields = parseAssessmentCsv(
    'field,value,currency\nRevenue,"480,000.00",gbp\nNet profit,42600,GBP\n',
  );
  assert.deepEqual(
    fields.map((field) => [field.label, field.amountMinor, field.currency, field.row]),
    [
      ["Revenue", "48000000", "GBP", 2],
      ["Net profit", "4260000", "GBP", 3],
    ],
  );
  assert.throws(
    () => parseAssessmentCsv("name,amount,currency\nRevenue,1,GBP\n"),
    SafeDomainError,
  );
});

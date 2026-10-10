import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  parseTransactionCsv,
  proposeMatches,
  normalizeReference,
  type MatchableTransaction,
} from "@fio/control/rules";
import { parseAssessmentCsv } from "@fio/assess/csv";
import { buildAssessment, type AssessmentEvidence } from "@fio/assess/domain";
import { readLimitedBody } from "../../packages/ingestion/src/body";

const retail = readFileSync(
  "tests/datasets/public/uci-retail-ledger.csv",
  "utf8",
);
function matchable(text: string, side: "bank" | "ledger") {
  return parseTransactionCsv(text, side).map((row, i) => ({
    ...row,
    id: `${side}_${i}`,
    evidenceItemId: `ev_${side}_${i}`,
    sourceFileId: side,
  }));
}
test("public retail provenance is reproducible; 1,994 adapted rows retain source locations and negative values", () => {
  const provenance = JSON.parse(
    readFileSync("tests/datasets/public/uci-retail-provenance.json", "utf8"),
  );
  assert.equal(
    createHash("sha256").update(Buffer.from(retail)).digest("hex"),
    provenance.sample_sha256,
  );
  const rows = matchable(retail, "ledger");
  assert.equal(rows.length, 1994);
  assert.ok(rows.some((r) => r.amountMinor < 0));
  assert.ok(rows.some((r) => r.amountMinor === 0));
  assert.ok(rows.every((row) => /-R\d+$/.test(row.reference)));
  assert.equal(provenance.source_counts.total_rows, 541909);
});
test("public-derived labelled reconciliation measures precision, recall, false value and performance", () => {
  const ledger = matchable(retail, "ledger");
  // Actual source values, with intentionally generated bank counterparts.
  const banks = ledger.map((r, i) => ({
    ...r,
    id: `bank_${i}`,
    side: "bank" as const,
    evidenceItemId: `ev_bank_${i}`,
    sourceFileId: "generated_bank",
    amountMinor: r.amountMinor + (i % 10 === 0 ? 10000 : 0),
  }));
  const expected = new Set(
    ledger
      .map((_, i) => i)
      .filter((i) => i % 10 !== 0)
      .map((i) => `bank_${i}:ledger_${i}`),
  );
  const runs: number[] = [];
  let matches: ReturnType<typeof proposeMatches> = [];
  for (let run = 0; run < 7; run++) {
    const start = performance.now();
    matches = proposeMatches(banks, ledger);
    runs.push(performance.now() - start);
  }
  const truePositives = matches.filter((m) =>
    expected.has(`${m.bankId}:${m.ledgerId}`),
  ).length;
  const falseMatches = matches.filter(
    (m) => !expected.has(`${m.bankId}:${m.ledgerId}`),
  );
  const precision = truePositives / Math.max(1, matches.length);
  const recall = truePositives / expected.size;
  assert.equal(falseMatches.length, 0);
  assert.ok(precision >= 0.95);
  assert.equal(recall, 1);
  const report = {
    fixture:
      "UCI actual values with generated bank counterparts; not real matching ground truth",
    sourceRows: ledger.length,
    generatedBankRows: banks.length,
    expectedMatches: expected.size,
    proposed: matches.length,
    truePositives,
    falseMatches: falseMatches.length,
    falseMatchValueMinor: falseMatches.reduce(
      (sum, m) =>
        sum + Math.abs(banks.find((r) => r.id === m.bankId)!.amountMinor),
      0,
    ),
    precision,
    recall,
    milliseconds: runs,
    p95Milliseconds: [...runs].sort((a, b) => a - b)[
      Math.ceil(runs.length * 0.95) - 1
    ],
    node: process.version,
  };
  mkdirSync(".local/reports", { recursive: true });
  writeFileSync(
    ".local/reports/public-data-results.json",
    JSON.stringify(report, null, 2),
  );
});
test("50 generated datasets exercise unique, ambiguous, currency, date and magnitude boundaries", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const bank: MatchableTransaction[] = Array.from(
      { length: 100 },
      (_, i) => ({
        id: `b${i}`,
        evidenceItemId: `e${i}`,
        sourceFileId: "synthetic",
        row: i + 2,
        side: "bank",
        date: "2024-06-01",
        reference: `SEED${seed}ROW${i}`,
        normalizedReference: normalizeReference(`SEED${seed}ROW${i}`),
        counterparty: "Synthetic",
        amountMinor: (seed * 997 + i * 113) * (i % 3 === 0 ? -1 : 1),
        currency: "GBP",
      }),
    );
    const ledger = bank.map((r, i) => ({
      ...r,
      id: `l${i}`,
      side: "ledger" as const,
      currency: i % 5 === 0 ? "USD" : "GBP",
    }));
    const matches = proposeMatches(bank, ledger);
    assert.equal(matches.length, 80);
    assert.equal(new Set(matches.map((m) => m.ledgerId)).size, 80);
    assert.ok(matches.every((m) => m.bankId.slice(1) === m.ledgerId.slice(1)));
    const ambiguous = proposeMatches(bank, [
      ...ledger,
      ...ledger.map((r) => ({ ...r, id: `dup_${r.id}` })),
    ]);
    assert.equal(ambiguous.length, 0);
    const distant = proposeMatches(
      bank,
      ledger.map((r) => ({ ...r, date: "2025-06-01" })),
    );
    assert.equal(distant.length, 0);
  }
});
test("Apple FY2024 published annual figures produce 23.97% with exact source-linked decimal values", () => {
  const rows = parseAssessmentCsv(
    readFileSync("tests/datasets/public/apple-fy2024.csv", "utf8"),
  );
  const evidence: AssessmentEvidence[] = rows.map((r, i) => ({
    ...r,
    id: `apple_${i}`,
    confidence: 1,
    sourceFileId: "apple_fy2024",
    sourceLocation: { page: 1, csvRow: r.row, periodEnd: "2024-09-28" },
    reviewStatus: "accepted",
  }));
  assert.equal(evidence[0]!.amountMinor, "39103500000000");
  const assessment = buildAssessment(evidence);
  assert.equal(assessment.ratios[0]!.displayValue, "23.97%");
  assert.equal(assessment.gaps.length, 0);
  assert.ok(
    buildAssessment(
      evidence.map((e, i) => ({ ...e, currency: i ? "GBP" : "USD" })),
    ).gaps.some((g) => g.type === "invalid_ratio"),
  );
  assert.ok(
    buildAssessment(
      evidence.map((e, i) => ({ ...e, amountMinor: i ? e.amountMinor : "0" })),
    ).gaps.some((g) => g.type === "invalid_ratio"),
  );
});
test("streaming upload rejects oversized chunked bodies without trusting Content-Length", async () => {
  const request = new Request("http://localhost/upload", {
    method: "PUT",
    body: new Uint8Array(1025),
  });
  await assert.rejects(readLimitedBody(request, 1024), {
    code: "FILE_TOO_LARGE",
  });
  assert.equal(
    (
      await readLimitedBody(
        new Request("http://localhost/upload", { method: "PUT", body: "abc" }),
        3,
      )
    ).length,
    3,
  );
});

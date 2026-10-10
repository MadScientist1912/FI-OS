import assert from "node:assert/strict";
import test from "node:test";
import { SafeDomainError } from "../../packages/contracts/src/errors";
import {
  duplicateRows,
  moneyMinor,
  parseSupplierCsv,
  parseTransactionCsv,
  proposeMatches,
  type MatchableTransaction,
} from "../../packages/control/src/rules";
import { buildControlCsv } from "../../packages/control/src/export";

test("the pilot parser preserves signed minor units and rejects ambiguous layouts", () => {
  assert.equal(moneyMinor("-1,234.56", 2), -123456);
  const parsed = parseTransactionCsv(
    "date,reference,counterparty,amount,currency\r\n2026-03-01, INV-7 ,\"Acme, Ltd\",-12.50,GBP\r\n",
    "bank",
  );
  assert.equal(parsed[0]?.normalizedReference, "INV7");
  assert.equal(parsed[0]?.counterparty, "Acme, Ltd");
  assert.equal(parsed[0]?.amountMinor, -1250);
  assert.throws(() => parseTransactionCsv(
    "date,reference,counterparty,amount,currency\n2026-02-30,A,B,12,GBP\n",
    "bank",
  ), SafeDomainError);
  assert.throws(() => parseTransactionCsv(
    "date,reference,counterparty,amount,currency\n2026-03-01,A,B,12.345,GBP\n",
    "bank",
  ), SafeDomainError);
  assert.throws(() => parseTransactionCsv(
    "date,reference,counterparty,amount,currency\n2026-03-01,A,B,12,GBP,extra\n",
    "bank",
  ), SafeDomainError);
  assert.throws(() => parseTransactionCsv(
    "date,reference,counterparty,amount,currency\n\n2026-03-01,A,B,12,GBP\n",
    "bank",
  ), SafeDomainError);
});

test("the matching rule proposes only unique exact or bounded tolerance counterparts", () => {
  const row = (id: string, side: "bank" | "ledger", amountMinor: number,
    date = "2026-03-01"): MatchableTransaction => ({
    id, side, amountMinor, date, row: 2, reference: "INV-7",
    normalizedReference: "INV7", counterparty: "Acme", currency: "GBP",
    evidenceItemId: `evi_${id}`, sourceFileId: `fil_${side}`,
  });
  const banks = [row("bank_a", "bank", 10000), row("bank_b", "bank", 7000)];
  const ledgers = [row("ledger_a", "ledger", 10000),
    row("ledger_b", "ledger", 7040, "2026-03-03")];
  const matches = proposeMatches(banks, ledgers);
  assert.deepEqual(matches.map((item) => item.method), ["exact", "tolerance"]);
  assert.equal(matches[0]?.score, 100);
  assert.equal(proposeMatches([banks[0]!], [ledgers[0]!, row("ledger_dup", "ledger", 10000)]).length, 0);
  assert.equal(proposeMatches([banks[0]!, row("bank_dup", "bank", 10000)], [ledgers[0]!]).length, 0);
  assert.equal(proposeMatches([banks[0]!], [ledgers[0]!], new Set(["bank_a"])).length, 0);
  assert.equal(duplicateRows([banks[0]!, row("bank_copy", "bank", 10000)]).length, 1);
});

test("supplier accounts are fingerprinted and export text is formula-safe", () => {
  const csv = "supplier_id,account_number,sort_code,effective_date\nSUP-1,12345678,112233,2026-03-01\n";
  assert.throws(() => parseSupplierCsv(csv, "short"), SafeDomainError);
  const supplier = parseSupplierCsv(csv, "a".repeat(32))[0]!;
  assert.equal(supplier.accountLastFour, "5678");
  assert.match(supplier.accountFingerprint, /^[a-f0-9]{64}$/);
  assert.throws(() => parseSupplierCsv(
    "supplier_id,account_number,sort_code,effective_date\nSUP-1,abc12345678,112233,2026-03-01\n",
    "a".repeat(32)), SafeDomainError);
  const exportCsv = buildControlCsv([{
    recordType: "transaction", id: "ctx_1", status: "accepted",
    sourceFileId: "fil_1", evidenceItemId: "evi_1",
    reference: "=HYPERLINK(\"https://invalid\")", amountMinor: -1250,
    currency: "GBP", ruleVersion: "v1", reason: "safe",
  }]);
  assert.match(exportCsv, /"'=HYPERLINK/);
  assert.match(exportCsv, /"'-1250"/);
});

import { createHmac } from "node:crypto";
import { SafeDomainError } from "../../contracts/src/errors";

export const CONTROL_RULE_VERSION = "control-csv/v1";
export const MAX_CONTROL_ROWS = 2000;

export type ControlSide = "bank" | "ledger";
export type ParsedTransaction = {
  row: number;
  side: ControlSide;
  date: string;
  reference: string;
  normalizedReference: string;
  counterparty: string;
  amountMinor: number;
  currency: string;
};
export type ParsedSupplier = {
  row: number;
  supplierKey: string;
  accountFingerprint: string;
  accountLastFour: string;
  effectiveDate: string;
};
export type MatchableTransaction = ParsedTransaction & {
  id: string;
  evidenceItemId: string;
  sourceFileId: string;
};
export type MatchCandidate = {
  bankId: string;
  ledgerId: string;
  method: "exact" | "tolerance";
  score: number;
  reason: string;
};

function invalid(message: string): never {
  throw new SafeDomainError(
    422,
    "CONTROL_LAYOUT_NEEDS_INPUT",
    message,
    "Use the published pilot CSV columns and retry processing",
  );
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let afterQuote = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
        afterQuote = true;
      } else if (char === "\n" || char === "\r") {
        invalid("Multi-line CSV fields are not supported in the pilot");
      } else {
        cell += char;
      }
    } else if (char === ",") {
      row.push(cell);
      cell = "";
      afterQuote = false;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index++;
      row.push(cell);
      if (!row.some((value) => value.trim() !== ""))
        invalid("The CSV contains an empty row");
      rows.push(row);
      row = [];
      cell = "";
      afterQuote = false;
    } else if (char === '"' && cell === "" && !afterQuote) {
      quoted = true;
    } else if (afterQuote && char !== " " && char !== "\t") {
      invalid("The CSV has unexpected characters after a quoted value");
    } else {
      cell += char;
    }
    if (cell.length > 2000) invalid("A CSV field exceeds the pilot limit");
  }
  if (quoted) invalid("The CSV has an unterminated quoted value");
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  if (rows.length < 2) invalid("The CSV needs a header and at least one data row");
  if (rows.length - 1 > MAX_CONTROL_ROWS)
    invalid(`The CSV exceeds the ${MAX_CONTROL_ROWS}-row pilot limit`);
  const width = rows[0]!.length;
  if (rows.some((value) => value.length !== width))
    invalid("The CSV contains rows with missing or extra columns");
  return rows;
}

function columns(rows: string[][], required: string[]) {
  const headers = rows[0]!.map((value) => value.trim().toLowerCase());
  if (new Set(headers).size !== headers.length)
    invalid("The CSV contains duplicate column headings");
  for (const name of required) {
    if (!headers.includes(name)) invalid(`Required column ${name} is missing`);
  }
  return Object.fromEntries(headers.map((name, index) => [name, index])) as Record<string, number>;
}

function column(values: string[], headers: Record<string, number>, name: string) {
  return values[headers[name]!]!;
}

function isoDate(value: string, row: number) {
  const date = value.trim();
  const parsed = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date) {
    invalid(`Row ${row} has an invalid ISO date`);
  }
  return date;
}

export function moneyMinor(value: string, row: number) {
  const amount = value.trim().replaceAll(",", "");
  if (!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(amount))
    invalid(`Row ${row} has an invalid decimal amount`);
  const negative = amount.startsWith("-");
  const [whole, fraction = ""] = (negative ? amount.slice(1) : amount).split(".");
  const minor = BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (minor > BigInt(Number.MAX_SAFE_INTEGER))
    invalid(`Row ${row} exceeds the supported amount range`);
  return Number(negative ? -minor : minor);
}

export function normalizeReference(value: string) {
  return value.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function parseTransactionCsv(text: string, side: ControlSide) {
  const rows = parseCsv(text);
  const header = columns(rows, ["date", "reference", "counterparty", "amount", "currency"]);
  return rows.slice(1).map((values, index): ParsedTransaction => {
    const row = index + 2;
    const reference = column(values, header, "reference").trim();
    const normalizedReference = normalizeReference(reference);
    const currency = column(values, header, "currency").trim().toUpperCase();
    if (!normalizedReference || reference.length > 160)
      invalid(`Row ${row} needs a valid reference`);
    if (!/^[A-Z]{3}$/.test(currency)) invalid(`Row ${row} needs a three-letter currency`);
    return {
      row,
      side,
      date: isoDate(column(values, header, "date"), row),
      reference,
      normalizedReference,
      counterparty: column(values, header, "counterparty").trim().slice(0, 160),
      amountMinor: moneyMinor(column(values, header, "amount"), row),
      currency,
    };
  });
}

export function parseSupplierCsv(text: string, hmacKey: string) {
  if (hmacKey.length < 32) {
    throw new SafeDomainError(503, "SUPPLIER_KEY_UNAVAILABLE",
      "Supplier change screening is unavailable",
      "Ask an administrator to configure the supplier fingerprint key");
  }
  const rows = parseCsv(text);
  const header = columns(rows, ["supplier_id", "account_number", "sort_code", "effective_date"]);
  const seen = new Set<string>();
  return rows.slice(1).map((values, index): ParsedSupplier => {
    const row = index + 2;
    const supplierKey = normalizeReference(column(values, header, "supplier_id"));
    const rawAccount = column(values, header, "account_number").trim();
    const rawSortCode = column(values, header, "sort_code").trim();
    if (!/^[0-9 ]+$/.test(rawAccount) || !/^[0-9 -]+$/.test(rawSortCode))
      invalid(`Row ${row} has unsupported bank detail characters`);
    const account = rawAccount.replaceAll(" ", "");
    const sortCode = rawSortCode.replace(/[ -]/g, "");
    if (!supplierKey || supplierKey.length > 100 || seen.has(supplierKey))
      invalid(`Row ${row} has a missing or repeated supplier ID`);
    if (!/^\d{8}$/.test(account) || !/^\d{6}$/.test(sortCode))
      invalid(`Row ${row} needs an eight-digit account and six-digit sort code`);
    seen.add(supplierKey);
    return {
      row,
      supplierKey,
      accountFingerprint: createHmac("sha256", hmacKey)
        .update(`${sortCode}:${account}`).digest("hex"),
      accountLastFour: account.slice(-4),
      effectiveDate: isoDate(column(values, header, "effective_date"), row),
    };
  });
}

function dayGap(left: string, right: string) {
  return Math.abs(Date.parse(`${left}T00:00:00Z`) - Date.parse(`${right}T00:00:00Z`)) / 86_400_000;
}

export function proposeMatches(
  banks: MatchableTransaction[],
  ledgers: MatchableTransaction[],
  existingBankIds: ReadonlySet<string> = new Set(),
  existingLedgerIds: ReadonlySet<string> = new Set(),
) {
  const usedBanks = new Set(existingBankIds);
  const usedLedgers = new Set(existingLedgerIds);
  const matches: MatchCandidate[] = [];
  const orderedBanks = [...banks].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const bank of orderedBanks) {
    if (usedBanks.has(bank.id)) continue;
    for (const method of ["exact", "tolerance"] as const) {
      const candidates = ledgers.filter((ledger) => {
        if (usedLedgers.has(ledger.id) || bank.currency !== ledger.currency) return false;
        if (method === "exact") return (
          bank.amountMinor === ledger.amountMinor &&
          bank.normalizedReference === ledger.normalizedReference &&
          bank.date === ledger.date
        );
        return (
          bank.normalizedReference === ledger.normalizedReference &&
          Math.abs(bank.amountMinor - ledger.amountMinor) <= 50 &&
          dayGap(bank.date, ledger.date) <= 3
        );
      });
      if (candidates.length !== 1) continue;
      const ledger = candidates[0]!;
      const competingBanks = orderedBanks.filter((other) => {
        if (usedBanks.has(other.id) || other.currency !== ledger.currency) return false;
        if (method === "exact") return (
          other.amountMinor === ledger.amountMinor &&
          other.normalizedReference === ledger.normalizedReference &&
          other.date === ledger.date
        );
        return (
          other.normalizedReference === ledger.normalizedReference &&
          Math.abs(other.amountMinor - ledger.amountMinor) <= 50 &&
          dayGap(other.date, ledger.date) <= 3
        );
      });
      if (competingBanks.length !== 1) continue;
      usedBanks.add(bank.id);
      usedLedgers.add(ledger.id);
      matches.push({
        bankId: bank.id,
        ledgerId: ledger.id,
        method,
        score: method === "exact" ? 100 : Math.max(70, 95 -
          Math.abs(bank.amountMinor - ledger.amountMinor) / 10 - dayGap(bank.date, ledger.date) * 5),
        reason: method === "exact"
          ? "Same reference, date, signed amount and currency"
          : "Same reference and currency within 0.50 currency units and three calendar days",
      });
      break;
    }
  }
  return matches;
}

export function duplicateRows(rows: MatchableTransaction[]) {
  const seen = new Map<string, MatchableTransaction>();
  const duplicates: Array<{ row: MatchableTransaction; first: MatchableTransaction }> = [];
  for (const row of rows) {
    const key = `${row.side}|${row.date}|${row.normalizedReference}|${row.amountMinor}|${row.currency}`;
    const first = seen.get(key);
    if (first) duplicates.push({ row, first });
    else seen.set(key, row);
  }
  return duplicates;
}

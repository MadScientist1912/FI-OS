import { SafeDomainError } from "@fio/contracts/errors";
import { moneyMinor, parseCsv } from "@fio/control/rules";

export type ParsedAssessmentField = {
  label: "Revenue" | "Net profit";
  originalValue: string;
  normalisedValue: string;
  amountMinor: string;
  currency: string;
  row: number;
};

export function parseAssessmentCsv(text: string): ParsedAssessmentField[] {
  const rows = parseCsv(text);
  const headers = rows[0]!.map((cell) => cell.trim().toLowerCase());
  const labelIndex = headers.findIndex((header) => ["field", "label"].includes(header));
  const valueIndex = headers.indexOf("value");
  const currencyIndex = headers.indexOf("currency");
  if (
    labelIndex < 0 ||
    valueIndex < 0 ||
    currencyIndex < 0 ||
    headers.length !== 3
  ) {
    throw new SafeDomainError(
      422,
      "ASSESS_LAYOUT_NEEDS_INPUT",
      "The financial statement CSV must contain field, value and currency columns",
      "Export the approved pilot layout and retry",
    );
  }
  const extracted = rows.slice(1).flatMap((row, index) => {
    const suppliedLabel = row[labelIndex]!.trim();
    const normalizedLabel = suppliedLabel.toLowerCase();
    const label = ["revenue", "turnover"].includes(normalizedLabel)
      ? "Revenue" as const
      : ["net profit", "profit after tax"].includes(normalizedLabel)
        ? "Net profit" as const
        : null;
    if (!label) return [];
    const currency = row[currencyIndex]!.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new SafeDomainError(
        422,
        "ASSESS_CURRENCY_INVALID",
        `Row ${index + 2} has an invalid currency`,
        "Use an ISO three-letter currency code",
      );
    }
    const originalValue = row[valueIndex]!.trim();
    return [{
      label,
      originalValue,
      normalisedValue: originalValue.replaceAll(",", ""),
      amountMinor: String(moneyMinor(originalValue, index + 2)),
      currency,
      row: index + 2,
    }];
  });
  if (!extracted.length) {
    throw new SafeDomainError(
      422,
      "ASSESS_FIELDS_MISSING",
      "No approved assessment fields were found",
      "Provide Revenue or Net profit rows in the approved layout",
    );
  }
  if (extracted.length > 100) {
    throw new SafeDomainError(
      422,
      "ASSESS_FIELD_LIMIT",
      "The statement contains too many approved field rows",
      "Remove duplicate rows and retry",
    );
  }
  return extracted;
}

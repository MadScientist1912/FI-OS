export function safeCsvCell(value: string | number | null | undefined) {
  let text = value == null ? "" : String(value);
  if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function buildControlCsv(rows: Array<{
  recordType: string;
  id: string;
  status: string;
  sourceFileId: string;
  evidenceItemId: string | null;
  reference: string;
  amountMinor: string | number | null;
  currency: string | null;
  ruleVersion: string | null;
  reason: string;
}>) {
  const header = ["record_type", "id", "status", "source_file_id",
    "evidence_item_id", "reference", "amount_minor", "currency",
    "rule_version", "reason"];
  return [header.map(safeCsvCell).join(","),
    ...rows.map((row) => [row.recordType, row.id, row.status,
      row.sourceFileId, row.evidenceItemId, row.reference,
      row.amountMinor, row.currency, row.ruleVersion, row.reason]
      .map(safeCsvCell).join(","))].join("\r\n") + "\r\n";
}

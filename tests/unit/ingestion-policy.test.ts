import assert from "node:assert/strict";
import test from "node:test";
import { SafeDomainError } from "../../packages/contracts/src/errors";
import {
  requireProcessingTransition,
  screenUploadedBytes,
  sha256,
  validateUploadMetadata,
} from "../../packages/ingestion/src/policy";

const csvBytes = new TextEncoder().encode(
  "date,amount,reference\n2026-03-01,125.00,SYN-001\n",
);

function csvMetadata() {
  return validateUploadMetadata({
    evidenceType: "bank_transactions",
    fileName: "synthetic-bank.csv",
    mimeType: "text/csv",
    sizeBytes: csvBytes.byteLength,
    checksumSha256: sha256(csvBytes),
  });
}

test("approved CSV metadata and bytes pass integrity screening", () => {
  const metadata = csvMetadata();
  assert.equal(metadata.extension, "csv");
  assert.deepEqual(screenUploadedBytes(csvBytes, metadata), {
    checksumSha256: sha256(csvBytes),
    scanner: "local-guard/v1",
  });
});

test("upload policy rejects type, size, checksum and signature mismatches", () => {
  const base = {
    evidenceType: "bank_transactions" as const,
    fileName: "synthetic-bank.csv",
    mimeType: "text/csv",
    sizeBytes: csvBytes.byteLength,
    checksumSha256: sha256(csvBytes),
  };
  for (const [change, code] of [
    [{ fileName: "synthetic-bank.exe" }, "UNSUPPORTED_FILE_TYPE"],
    [{ mimeType: "application/pdf" }, "FILE_TYPE_MISMATCH"],
    [{ sizeBytes: 0 }, "INVALID_FILE_SIZE"],
    [{ sizeBytes: 1001 }, "FILE_TOO_LARGE"],
    [{ checksumSha256: "invalid" }, "INVALID_CHECKSUM"],
  ] as const) {
    assert.throws(
      () => validateUploadMetadata({ ...base, ...change }, 1000),
      (error) => error instanceof SafeDomainError && error.code === code,
    );
  }
  const disguisedPdf = new TextEncoder().encode("not-a-pdf");
  const pdfMetadata = validateUploadMetadata({
    ...base,
    fileName: "statement.pdf",
    mimeType: "application/pdf",
    sizeBytes: disguisedPdf.byteLength,
    checksumSha256: sha256(disguisedPdf),
  });
  assert.throws(
    () => screenUploadedBytes(disguisedPdf, pdfMetadata),
    (error) =>
      error instanceof SafeDomainError &&
      error.code === "FILE_SIGNATURE_MISMATCH",
  );
});

test("the local threat guard rejects the standard antivirus test marker", () => {
  const bytes = new TextEncoder().encode(
    "EICAR-STANDARD-ANTIVIRUS-TEST-FILE",
  );
  const metadata = validateUploadMetadata({
    evidenceType: "supporting_document",
    fileName: "security-test.csv",
    mimeType: "text/csv",
    sizeBytes: bytes.byteLength,
    checksumSha256: sha256(bytes),
  });
  assert.throws(
    () => screenUploadedBytes(bytes, metadata),
    (error) =>
      error instanceof SafeDomainError && error.code === "THREAT_DETECTED",
  );
});

test("processing jobs permit recovery transitions and reject stale paths", () => {
  assert.doesNotThrow(() => requireProcessingTransition("waiting", "validating"));
  assert.doesNotThrow(() => requireProcessingTransition("failed", "waiting"));
  assert.doesNotThrow(() => requireProcessingTransition("needs_input", "waiting"));
  assert.throws(
    () => requireProcessingTransition("completed", "waiting"),
    (error) =>
      error instanceof SafeDomainError &&
      error.code === "INVALID_JOB_TRANSITION",
  );
  assert.throws(
    () => requireProcessingTransition("deleted", "processing"),
    SafeDomainError,
  );
});


"use client";

import { useCallback, useEffect, useId, useState } from "react";
import type {
  EvidenceType,
  ProcessingJobSummary,
  SourceFileSummary,
} from "@fio/contracts/ingestion";

type JobView = ProcessingJobSummary & { fileName: string };

const typeOptions: Array<{ value: EvidenceType; label: string }> = [
  { value: "bank_transactions", label: "Bank transactions" },
  { value: "general_ledger", label: "General ledger" },
  { value: "supplier_master", label: "Supplier master" },
  { value: "financial_statements", label: "Financial statements" },
  { value: "supporting_document", label: "Supporting document" },
];

const demoFiles: SourceFileSummary[] = [
  {
    id: "fil_demo_101",
    workspaceId: "wsp_demo_001",
    evidenceType: "bank_transactions",
    fileName: "synthetic_bank_march.csv",
    mimeType: "text/csv",
    sizeBytes: 24821,
    checksumSha256:
      "4c9ca019838ba0aa134956e9f6cf538add044dcd859d678b4131d250fd04dcf8",
    status: "completed",
    malwareStatus: "clear",
    createdAt: "2026-09-12T09:14:00.000Z",
    uploadedAt: "2026-09-12T09:14:04.000Z",
  },
];

const demoJobs: JobView[] = [
  {
    id: "job_demo_101",
    sourceFileId: "fil_demo_101",
    fileName: "synthetic_bank_march.csv",
    status: "needs_input",
    stage: "column_mapping",
    attempts: 1,
    maxAttempts: 3,
    progressPercent: 62,
    safeErrorCode: "REQUIRED_COLUMN_UNMAPPED",
    recoveryAction: "Map transaction reference and resubmit",
    createdAt: "2026-09-12T09:14:04.000Z",
    updatedAt: "2026-09-12T09:14:12.000Z",
  },
];

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function badgeClass(status: string) {
  if (["completed", "clear", "uploaded"].includes(status))
    return "badge badge-success";
  if (["failed", "rejected"].includes(status)) return "badge badge-risk";
  if (["warning", "needs_input"].includes(status))
    return "badge badge-warning";
  return "badge";
}

async function responseData<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as {
    data?: T;
    error?: { message?: string; recovery_action?: string };
  };
  if (!response.ok || !payload.data) {
    throw new Error(
      [payload.error?.message, payload.error?.recovery_action]
        .filter(Boolean)
        .join(". ") || "The request could not be completed",
    );
  }
  return payload.data;
}

async function browserSha256(file: File) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(hash)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

export function EvidenceUpload({
  workspaceId,
  canUpload,
  mode,
  showDemoData,
}: {
  workspaceId: string;
  canUpload: boolean;
  mode: "demo" | "managed";
  showDemoData: boolean;
}) {
  const fileInputId = useId();
  const [evidenceType, setEvidenceType] =
    useState<EvidenceType>("bank_transactions");
  const [selected, setSelected] = useState<File>();
  const [files, setFiles] = useState<SourceFileSummary[]>(
    mode === "demo" && showDemoData ? demoFiles : [],
  );
  const [jobs, setJobs] = useState<JobView[]>(
    mode === "demo" && showDemoData ? demoJobs : [],
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    if (mode !== "managed") return;
    const data = await responseData<{ files: SourceFileSummary[]; jobs: JobView[] }>(
      await fetch(`/api/v1/workspaces/${workspaceId}/files`, {
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
    setFiles(data.files);
    setJobs(data.jobs);
  }, [mode, workspaceId]);

  useEffect(() => {
    refresh().catch((reason: unknown) =>
      setError(reason instanceof Error ? reason.message : "Files are unavailable"),
    );
  }, [refresh]);

  async function upload() {
    if (!selected) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const extension = selected.name.split(".").pop()?.toLowerCase();
      const allowedMime: Record<string, string> = {
        csv: "text/csv",
        xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        pdf: "application/pdf",
      };
      if (!extension || allowedMime[extension] !== selected.type) {
        throw new Error(
          "Choose a CSV, XLSX or PDF whose file content type matches its extension",
        );
      }
      if (selected.size === 0 || selected.size > 10 * 1024 * 1024) {
        throw new Error("Choose a non-empty file no larger than 10 MB");
      }
      const checksum = await browserSha256(selected);
      if (mode === "demo") {
        setNotice(
          `Local validation complete. SHA-256 ${checksum.slice(0, 12)}… was calculated; the file was not transmitted or persisted in preview mode.`,
        );
        setFiles((current) => [
          {
            id: `fil_preview_${Date.now()}`,
            workspaceId,
            evidenceType,
            fileName: selected.name,
            mimeType: selected.type,
            sizeBytes: selected.size,
            checksumSha256: checksum,
            status: "awaiting_upload",
            malwareStatus: "pending",
            createdAt: new Date().toISOString(),
            uploadedAt: null,
          },
          ...current,
        ]);
        return;
      }
      const requestKey = crypto.randomUUID();
      const reservation = await responseData<{
        file_id: string;
        upload_url: string;
        upload_token: string;
      }>(
        await fetch(
          `/api/v1/workspaces/${workspaceId}/files/upload-request`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: {
              "content-type": "application/json",
              "idempotency-key": requestKey,
            },
            body: JSON.stringify({
              evidence_type: evidenceType,
              file_name: selected.name,
              mime_type: selected.type,
              size_bytes: selected.size,
              checksum_sha256: checksum,
            }),
          },
        ),
      );
      await responseData(
        await fetch(reservation.upload_url, {
          method: "PUT",
          credentials: "same-origin",
          headers: {
            "content-type": selected.type,
            "x-upload-token": reservation.upload_token,
          },
          body: selected,
        }),
      );
      const completed = await responseData<{ job: JobView }>(
        await fetch(
          `/api/v1/workspaces/${workspaceId}/files/${reservation.file_id}/complete`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "idempotency-key": crypto.randomUUID() },
          },
        ),
      );
      setNotice(
        `Upload verified and queued as ${completed.job.id}. Processing can continue in the background.`,
      );
      setSelected(undefined);
      const input = document.getElementById(fileInputId) as HTMLInputElement | null;
      if (input) input.value = "";
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The upload could not be completed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function retry(job: JobView) {
    if (mode === "demo") {
      setJobs((current) =>
        current.map((item) =>
          item.id === job.id
            ? {
                ...item,
                status: "waiting",
                stage: "queued",
                attempts: item.attempts + 1,
                progressPercent: 0,
                safeErrorCode: null,
                recoveryAction: null,
              }
            : item,
        ),
      );
      setNotice("Preview job returned to the waiting queue.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await responseData(
        await fetch(
          `/api/v1/workspaces/${workspaceId}/processing-jobs/${job.id}/retry`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "idempotency-key": crypto.randomUUID() },
          },
        ),
      );
      setNotice("Processing job returned to the waiting queue.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Retry was unavailable");
    } finally {
      setBusy(false);
    }
  }

  async function process(job: JobView) {
    if (mode !== "managed") return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await responseData<{
        status: string;
        imported: number;
        recoveryAction?: string;
      }>(
        await fetch(
          `/api/v1/workspaces/${workspaceId}/processing-jobs/${job.id}/process`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "idempotency-key": crypto.randomUUID() },
          },
        ),
      );
      setNotice(
        result.status === "completed"
          ? `${result.imported} approved-field candidate${result.imported === 1 ? "" : "s"} registered for human evidence review.`
          : result.recoveryAction ?? "The source needs input before processing can continue.",
      );
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Processing was unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ingestion-stack">
      <section className="card upload-card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Secure intake</div>
            <h2>Upload source evidence</h2>
          </div>
          <span className="badge">CSV · XLSX · PDF</span>
        </div>
        <ol className="processing-steps" aria-label="Upload workflow">
          <li className={selected ? "done" : "active"}>1 · Select</li>
          <li className={busy ? "active" : ""}>2 · Verify</li>
          <li>3 · Store privately</li>
          <li>4 · Queue job</li>
        </ol>
        {mode === "demo" && (
          <div className="info-summary">
            <strong>Safe preview.</strong> Checksum validation runs in this
            browser. Selected file bytes are not transmitted or persisted.
          </div>
        )}
        {error && <div className="error-summary" role="alert">{error}</div>}
        {notice && <div className="success-summary" role="status">{notice}</div>}
        <div className="upload-fields">
          <label>
            Evidence type
            <select
              value={evidenceType}
              onChange={(event) =>
                setEvidenceType(event.target.value as EvidenceType)
              }
              disabled={!canUpload || busy}
            >
              {typeOptions.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={fileInputId} className="file-picker">
            Source file
            <input
              id={fileInputId}
              type="file"
              accept=".csv,.xlsx,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={!canUpload || busy}
              onChange={(event) => setSelected(event.target.files?.[0])}
            />
          </label>
        </div>
        {selected && (
          <div className="selected-file">
            <span>
              <strong>{selected.name}</strong>
              <small>{formatBytes(selected.size)} · {selected.type || "Unknown type"}</small>
            </span>
            <span className="badge badge-warning">Pending verification</span>
          </div>
        )}
        <div className="upload-actions">
          <small>Maximum 10 MB · SHA-256 required · private storage only</small>
          <button
            className="button"
            type="button"
            disabled={!selected || !canUpload || busy}
            onClick={upload}
          >
            {busy
              ? "Verifying…"
              : mode === "managed"
                ? "Verify, upload and queue"
                : "Validate selected file"}
          </button>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Background processing</div>
            <h2>Job status</h2>
          </div>
          <span className="badge">{jobs.length} job{jobs.length === 1 ? "" : "s"}</span>
        </div>
        {jobs.length === 0 ? (
          <div className="compact-empty">
            <strong>No processing jobs</strong>
            <p>Verified uploads will appear here without blocking your review session.</p>
          </div>
        ) : (
          <div className="job-list">
            {jobs.map((job) => (
              <article key={job.id}>
                <div className="job-heading">
                  <span>
                    <strong>{job.fileName}</strong>
                    <small>{job.id} · stage {job.stage.replaceAll("_", " ")}</small>
                  </span>
                  <span className={badgeClass(job.status)}>{job.status.replaceAll("_", " ")}</span>
                </div>
                {canUpload && job.status === "waiting" && (
                  <div className="job-recovery">
                    <span>Ready for the approved deterministic processor.</span>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => process(job)}
                    >
                      Process now
                    </button>
                  </div>
                )}
                <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progressPercent} aria-label="File processing progress">
                  <span style={{ width: `${Math.max(2, job.progressPercent)}%` }} />
                </div>
                {job.safeErrorCode && (
                  <div className="job-recovery">
                    <span><strong>{job.safeErrorCode}</strong><br />{job.recoveryAction}</span>
                    {canUpload && ["failed", "warning", "needs_input"].includes(job.status) && (
                      <button
                        className="button button-secondary"
                        type="button"
                        disabled={busy}
                        onClick={() => retry(job)}
                      >
                        Return to queue
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Private source register</div>
            <h2>Uploaded files</h2>
          </div>
          <span className="badge">{files.length} file{files.length === 1 ? "" : "s"}</span>
        </div>
        <div className="file-register">
          {files.map((file) => (
            <article key={file.id}>
              <span className="file-mark" aria-hidden="true">{file.fileName.split(".").pop()?.toUpperCase()}</span>
              <span>
                <strong>{file.fileName}</strong>
                <small>
                  {formatBytes(file.sizeBytes)} · SHA-256 {file.checksumSha256.slice(0, 12)}…
                </small>
              </span>
              <span className={badgeClass(file.status)}>{file.status.replaceAll("_", " ")}</span>
            </article>
          ))}
          {files.length === 0 && (
            <div className="compact-empty">
              <strong>No files registered</strong>
              <p>Start with the evidence type required for the next review.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

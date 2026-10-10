"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type ExportRow = {
  id: string;
  kind: string;
  version: number;
  checksumSha256: string;
  createdAt: string;
  downloadUrl: string;
};
type ExportData = {
  exports: ExportRow[];
  candidates: Array<{ id: string; kind: string; label: string }>;
};
export function WorkspaceExports({
  workspaceId,
  canCreate,
  demo = false,
}: {
  workspaceId: string;
  canCreate: boolean;
  demo?: boolean;
}) {
  const [data, setData] = useState<ExportData>({ exports: [], candidates: [] });
  const [loading, setLoading] = useState(!demo);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState("control");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/workspaces/${workspaceId}/exports`, {
      cache: "no-store",
    });
    const body = await response.json();
    if (!response.ok)
      throw new Error(body.error?.message ?? "Exports unavailable");
    setData(body.data);
  }, [workspaceId]);
  useEffect(() => {
    if (!demo)
      void load()
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false));
  }, [demo, load]);
  async function generate() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const candidate = data.candidates.find((item) => item.id === choice);
      const response = await fetch(
        `/api/v1/workspaces/${workspaceId}/exports`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            kind: candidate?.kind ?? "control",
            ...(candidate ? { sourceId: candidate.id } : {}),
          }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          [body.error?.message, body.error?.recovery_action]
            .filter(Boolean)
            .join(". "),
        );
      await load();
      setMessage("A reviewed version has been saved. It is ready to download.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export could not be created");
    } finally {
      setBusy(false);
    }
  }
  async function downloadSample() {
    const body = JSON.stringify(
      {
        type: "synthetic-export-example",
        version: 1,
        demonstrationOnly: true,
        reviewer: "Demo workspace lead",
        sources: [
          { evidenceId: "EV-201", source: "Synthetic bank CSV", row: 42 },
        ],
        note: "This sample is not an approved client output.",
      },
      null,
      2,
    );
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(body),
    );
    const checksum = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const url = URL.createObjectURL(
      new Blob([body], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "synthetic-export-example.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage(`Synthetic sample downloaded. SHA-256: ${checksum}`);
  }
  return (
    <>
      <div className="page-head compact">
        <div>
          <div className="eyebrow">Export centre</div>
          <h2>Controlled, versioned outputs</h2>
          <p className="muted">
            Reviewed snapshots preserve their source references, decision
            history and integrity checksum.
          </p>
        </div>
        <span className="badge">
          {demo ? "Synthetic demonstration" : "Private workspace"}
        </span>
      </div>
      {error && (
        <div className="error-summary" role="alert">
          {error}
          <button
            className="text-button"
            onClick={() => {
              setError("");
              void load().catch((e: Error) => setError(e.message));
            }}
          >
            Retry
          </button>
        </div>
      )}
      {message && (
        <p className="info-summary export-message" role="status">
          {message}
        </p>
      )}
      <section className="card export-create">
        <div>
          <h3>
            {demo ? "Explore a sample output" : "Prepare a reviewed pack"}
          </h3>
          <p className="muted">
            {demo
              ? "Download a clearly labelled synthetic JSON example. Managed workspaces save approved versions and record each download in the audit history."
              : "Control requires a completed queue. Assessments require approval; investigations require authorised closure. Existing versions remain unchanged."}
          </p>
        </div>
        {demo ? (
          <button
            className="button button-secondary"
            onClick={() => void downloadSample()}
          >
            Download synthetic sample
          </button>
        ) : (
          <div className="export-controls">
            <label>
              Output
              <select
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option value="control">Reviewed Control CSV</option>
                {data.candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button"
              disabled={!canCreate || busy || loading}
              onClick={() => void generate()}
            >
              {busy ? "Preparing…" : "Create export version"}
            </button>
            {!canCreate && (
              <small>A workspace lead can create new versions.</small>
            )}
          </div>
        )}
      </section>
      <section className="card spaced">
        <div className="section-head">
          <div>
            <div className="eyebrow">Version history</div>
            <h3>Saved outputs</h3>
          </div>
          <span>{data.exports.length} versions</span>
        </div>
        {loading ? (
          <p role="status">Loading export history…</p>
        ) : data.exports.length === 0 ? (
          <div className="compact-empty">
            <strong>No saved exports yet</strong>
            <p>
              {demo
                ? "Synthetic examples do not create managed records."
                : "Complete the review, then create a version above."}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Output</th>
                  <th>Version</th>
                  <th>Created</th>
                  <th>SHA-256</th>
                  <th>Download</th>
                </tr>
              </thead>
              <tbody>
                {data.exports.map((row) => (
                  <tr key={row.id}>
                    <td>{row.kind}</td>
                    <td>v{row.version}</td>
                    <td>{new Date(row.createdAt).toLocaleString("en-GB")}</td>
                    <td>
                      <code className="checksum">{row.checksumSha256}</code>
                    </td>
                    <td>
                      <a
                        href={row.downloadUrl}
                        aria-label={`Download ${row.kind} version ${row.version}`}
                      >
                        Download
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!demo && (
          <p className="muted">
            Latest 100 versions per output type.{" "}
            <Link href={`/workspaces/${workspaceId}/audit`}>
              View the audit history →
            </Link>
          </p>
        )}
      </section>
    </>
  );
}

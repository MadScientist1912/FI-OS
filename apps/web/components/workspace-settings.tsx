"use client";

import { FormEvent, useState } from "react";
import { Modal } from "./modal";

export type ManagedWorkspaceRecord = {
  id: string;
  reference: string;
  clientName: string;
  owner: string;
  period: string;
  retention: string;
  status: string;
  version: number;
  workspaceRole: "lead" | "reviewer" | "auditor";
  currentUserId: string;
  sourceFileCount: number;
  openProcessingJobCount: number;
  evidenceItemCount: number;
  unreviewedEvidenceCount: number;
};

async function readResponse(response: Response) {
  const payload = (await response.json()) as {
    data?: { workspace?: { version: number; status: string } };
    error?: { message?: string; recovery_action?: string };
  };
  if (!response.ok) {
    throw new Error(
      [payload.error?.message, payload.error?.recovery_action]
        .filter(Boolean)
        .join(". ") || "The workspace could not be changed",
    );
  }
  return payload;
}

export function WorkspaceSettings({ record }: { record: ManagedWorkspaceRecord }) {
  const canEdit = record.workspaceRole === "lead";
  const [clientName, setClientName] = useState(record.clientName);
  const [period, setPeriod] = useState(record.period);
  const [version, setVersion] = useState(record.version);
  const [status, setStatus] = useState(record.status);
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const payload = await readResponse(
        await fetch(`/api/v1/workspaces/${record.id}`, {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            client_name: clientName,
            reporting_period_end: period,
            expected_version: version,
          }),
        }),
      );
      setVersion(payload.data?.workspace?.version ?? version + 1);
      setNotice("Workspace details updated and recorded in the audit trail.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Update unavailable");
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!canEdit) return;
    setBusy(true);
    setError(undefined);
    try {
      const payload = await readResponse(
        await fetch(`/api/v1/workspaces/${record.id}`, {
          method: "DELETE",
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify({ expected_version: version }),
        }),
      );
      setVersion(payload.data?.workspace?.version ?? version + 1);
      setStatus("archived");
      setConfirmArchive(false);
      setNotice("Workspace archived. Existing records remain available under retention policy.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Archive unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="columns">
      <form className="card settings-form" onSubmit={save}>
        <div className="eyebrow">Workspace settings</div>
        <h2>Engagement controls</h2>
        {error && <div className="error-summary" role="alert">{error}</div>}
        {notice && <div className="success-summary" role="status">{notice}</div>}
        <label>
          Client name
          <input value={clientName} maxLength={200} required disabled={!canEdit || busy} onChange={(event) => setClientName(event.target.value)} />
        </label>
        <label>
          Reporting period end
          <input type="date" value={period} required disabled={!canEdit || busy} onChange={(event) => setPeriod(event.target.value)} />
        </label>
        <dl className="settings-list">
          <div><dt>Client reference</dt><dd>{record.reference}</dd></div>
          <div><dt>Owner</dt><dd>{record.owner}</dd></div>
          <div><dt>Retention</dt><dd>{record.retention}</dd></div>
          <div><dt>Status</dt><dd>{status}</dd></div>
          <div><dt>Record version</dt><dd>{version}</dd></div>
        </dl>
        {!canEdit && (
          <div className="security-note">
            <strong>Read-only settings.</strong> A workspace lead must change or
            archive this engagement.
          </div>
        )}
        <button className="button" type="submit" disabled={!canEdit || busy || status === "archived"}>
          {busy ? "Saving…" : "Save workspace"}
        </button>
      </form>
      <aside className="card danger-zone">
        <div className="eyebrow">Retention-aware lifecycle</div>
        <h2>Archive workspace</h2>
        <p className="muted">
          Archiving stops new engagement activity while preserving existing files,
          jobs and audit history under the selected retention policy.
        </p>
        <button
          className="button button-secondary"
          type="button"
          disabled={!canEdit || status === "archived" || busy}
          onClick={() => setConfirmArchive(true)}
        >
          {status === "archived" ? "Workspace archived" : "Review archive action"}
        </button>
      </aside>
      {confirmArchive && (
        <Modal labelledBy="archive-workspace" onClose={() => setConfirmArchive(false)}>
          <div className="eyebrow">Controlled archive</div>
          <h2 id="archive-workspace">Archive {clientName}?</h2>
          <p>New activity will stop. Existing records remain governed by the workspace retention policy.</p>
          <div className="form-actions">
            <button className="button button-secondary" type="button" onClick={() => setConfirmArchive(false)}>Cancel</button>
            <button className="button" type="button" disabled={busy} onClick={archive}>Confirm archive</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { usePreviewRole } from "../../../../components/preview-role";
import { permissionFor } from "../../../../modules/demo-data";
import { Modal } from "../../../../components/modal";

export default function NewWorkspace() {
  const { role, mode } = usePreviewRole();
  const [confirming, setConfirming] = useState(false);
  const [created, setCreated] = useState<string>();
  const [proposal, setProposal] = useState<{
    client_name: string;
    client_reference: string;
    reporting_period_end: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (!permissionFor(role, "create"))
    return (
      <section className="card empty">
        <span className="empty-mark" aria-hidden="true">
          ◇
        </span>
        <h1>Workspace creation is unavailable</h1>
        <p>
          Your current preview role can inspect assigned records but cannot
          start a client engagement.
        </p>
        <Link href="/workspaces">Return to client workspaces</Link>
      </section>
    );

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setProposal({
      client_name: String(data.get("client_name")),
      client_reference: String(data.get("client_reference")),
      reporting_period_end: String(data.get("reporting_period_end")),
    });
    setConfirming(true);
  }

  async function complete() {
    if (!proposal) return;
    if (mode === "demo") {
      setCreated("preview");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/v1/workspaces", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          ...proposal,
          retention_policy_code: "pilot_90_days",
        }),
      });
      const payload = (await response.json()) as {
        data?: { workspace_id?: string };
        error?: { message?: string; recovery_action?: string };
      };
      if (!response.ok || !payload.data?.workspace_id) {
        throw new Error(
          [payload.error?.message, payload.error?.recovery_action]
            .filter(Boolean)
            .join(". ") || "The workspace could not be created",
        );
      }
      setCreated(payload.data.workspace_id);
      setConfirming(false);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Workspace creation failed",
      );
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  if (created)
    return (
      <section className="card empty success-state">
        <span className="empty-mark" aria-hidden="true">
          ✓
        </span>
        <div className="eyebrow">
          {created === "preview" ? "Preview complete" : "Workspace created"}
        </div>
        <h1>
          {created === "preview"
            ? "Workspace proposal prepared"
            : "Client workspace is ready"}
        </h1>
        <p>
          {created === "preview"
            ? "The form, validation and confirmation journey is complete. Preview mode does not persist workspace records."
            : "The client context, owner access and audit event were committed together. Secure evidence intake is the next action."}
        </p>
        <Link
          className="button"
          href={
            created === "preview"
              ? "/workspaces"
              : `/workspaces/${created}/evidence`
          }
        >
          {created === "preview" ? "Return to workspaces" : "Upload evidence"}
        </Link>
      </section>
    );

  return (
    <>
      <Link href="/workspaces">← Client workspaces</Link>
      <div className="page-head compact">
        <div>
          <div className="eyebrow">New engagement</div>
          <h1>Create client workspace</h1>
          <p className="muted">
            Define the client context that will govern evidence, reviews and
            retention.
          </p>
        </div>
      </div>
      <form className="card form-grid" onSubmit={prepare}>
        {error && (
          <div className="error-summary form-note" role="alert">
            {error}
          </div>
        )}
        <label>
          Client name
          <input
            name="client_name"
            required
            maxLength={160}
            placeholder="e.g. Synthetic Manufacturing Ltd"
          />
        </label>
        <label>
          Internal reference
          <input
            name="client_reference"
            required
            maxLength={64}
            pattern={"[A-Za-z0-9_\\-]+"}
            title="Use letters, numbers, underscores or hyphens."
            placeholder="e.g. DEMO-003"
          />
        </label>
        <label>
          Reporting period end
          <input name="reporting_period_end" type="date" required />
        </label>
        <label>
          Retention policy
          <select name="retention_policy_code" defaultValue="pilot" disabled>
            <option value="pilot">Controlled pilot · 90 days</option>
          </select>
        </label>
        <div className="form-note">
          <strong>Review before creation</strong>
          <p>
            {mode === "managed"
              ? "Creation establishes explicit owner access and writes an audit event in one transaction."
              : "Preview mode demonstrates validation and confirmation without writing data."}
          </p>
        </div>
        <div className="form-actions">
          <Link href="/workspaces">Cancel</Link>
          <button className="button" type="submit">
            Review workspace →
          </button>
        </div>
      </form>
      {confirming && (
        <Modal
          labelledBy="workspace-confirm"
          onClose={() => setConfirming(false)}
        >
          <div className="eyebrow">Confirmation</div>
          <h2 id="workspace-confirm">Prepare this workspace?</h2>
          <p>
            {mode === "managed"
              ? "This will create the client workspace, grant explicit access to the current owner and record the action."
              : "This demonstrates the complete creation flow with synthetic fields. It will not write a workspace or grant access."}
          </p>
          <div className="form-actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setConfirming(false)}
            >
              Back
            </button>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={complete}
            >
              {mode === "managed"
                ? busy
                  ? "Creating…"
                  : "Create workspace"
                : "Confirm preview"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

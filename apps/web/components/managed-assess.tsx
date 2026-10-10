"use client";

import { useCallback, useEffect, useState } from "react";
import type { ManagedWorkspaceRecord } from "./workspace-settings";

type Assessment = {
  id: string;
  version: number;
  status: "draft" | "needs_evidence" | "under_review" | "approved" | "rejected" | "superseded";
  templateVersion: string;
  fields: Array<{
    key: string;
    label: string;
    amountMinor: string;
    currency: string;
    evidenceItemId: string;
    sourceLocation: Record<string, unknown>;
    confidence: number | null;
    reviewState: string;
  }>;
  ratios: Array<{
    key: string;
    label: string;
    displayValue: string;
    formula: string;
    calculationVersion: string;
    inputEvidenceItemIds: string[];
  }>;
  gaps: Array<{
    id: string;
    type: string;
    question: string;
    status: string;
  }>;
};

export function ManagedAssess({ record }: { record: ManagedWorkspaceRecord }) {
  const [assessment, setAssessment] = useState<Assessment | null>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [rationale, setRationale] = useState("");
  const canApprove = record.workspaceRole === "lead";

  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/workspaces/${record.id}/assessments`);
    const payload = (await response.json()) as {
      data?: { assessment?: Assessment | null };
      error?: { message?: string };
    };
    if (!response.ok) throw new Error(payload.error?.message ?? "Assessment unavailable");
    setAssessment(payload.data?.assessment ?? null);
  }, [record.id]);

  useEffect(() => {
    void load().catch((reason: Error) => setError(reason.message));
  }, [load]);

  async function start(refresh = false) {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/v1/workspaces/${record.id}/assessments${refresh ? "?refresh=true" : ""}`, {
        method: "POST",
      });
      const payload = (await response.json()) as {
        data?: { assessment?: Assessment };
        error?: { message?: string; recovery_action?: string };
      };
      if (!response.ok || !payload.data?.assessment) {
        throw new Error(payload.error?.recovery_action ?? payload.error?.message ?? "Assessment could not be started");
      }
      setAssessment(payload.data.assessment);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Assessment could not be started");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "submit" | "approve" | "reject") {
    if (!assessment || rationale.trim().length < 10) return;
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch(
        `/api/v1/workspaces/${record.id}/assessments/${assessment.id}/action`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action, rationale }),
        },
      );
      const payload = (await response.json()) as {
        data?: { assessment?: Assessment };
        error?: { message?: string; recovery_action?: string };
      };
      if (!response.ok || !payload.data?.assessment) {
        throw new Error(payload.error?.recovery_action ?? payload.error?.message ?? "Decision could not be recorded");
      }
      setAssessment(payload.data.assessment);
      setRationale("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Decision could not be recorded");
    } finally {
      setBusy(false);
    }
  }

  if (assessment === undefined) return <section className="card" role={error ? "alert" : "status"}>{error ?? "Loading assessment…"}</section>;
  if (!assessment) {
    return (
      <section className="card empty">
        <span className="empty-mark" aria-hidden="true">◇</span>
        <div className="eyebrow">Phase 5 · controlled assessment</div>
        <h2>Start from accepted evidence</h2>
        <p>The pilot reads only the approved Revenue and Net profit fields, preserving confidence and exact source locations.</p>
        {error && <p className="error-summary" role="alert">{error}</p>}
        <button className="button" type="button" onClick={() => start()} disabled={busy || record.workspaceRole === "auditor"}>
          {busy ? "Starting…" : "Start assessment"}
        </button>
      </section>
    );
  }

  const openGaps = assessment.gaps.filter((gap) => gap.status === "open");
  return (
    <>
      <section className="approval-banner workflow-banner">
        <div>
          <div className="eyebrow">Assessment {assessment.id} · version {assessment.version}</div>
          <h2>Financial credibility review</h2>
          <p className="muted">Template {assessment.templateVersion}. Values and ratios remain traceable to accepted evidence.</p>
        </div>
        <span className={assessment.status === "approved" ? "badge badge-success" : "badge badge-warning"}>
          {assessment.status.replaceAll("_", " ")}
        </span>
      </section>
      {error && <p className="error-summary" role="alert">{error}</p>}
      <div className="columns workflow-columns">
        <section className="card">
          <div className="section-head">
            <div><div className="eyebrow">Approved pilot fields</div><h2>Source-linked facts</h2></div>
            <span>{assessment.fields.length} accepted</span>
          </div>
          {assessment.fields.length ? assessment.fields.map((field) => (
            <article className="field-row" key={field.key}>
              <span><strong>{field.label}</strong><small className="block">{field.evidenceItemId} · confidence {field.confidence ?? "not supplied"}</small></span>
              <span className="money">{formatMoney(field.amountMinor, field.currency)}</span>
              <span className="badge badge-success">{field.reviewState}</span>
            </article>
          )) : <p className="muted">No approved assessment fields were found.</p>}
          {assessment.ratios.map((ratio) => (
            <article className="ratio-card" key={ratio.key}>
              <div><span className="eyebrow">Deterministic ratio</span><h3>{ratio.label}</h3></div>
              <strong>{ratio.displayValue}</strong>
              <p>{ratio.formula}</p>
              <small>{ratio.calculationVersion} · inputs {ratio.inputEvidenceItemIds.join(" + ")}</small>
            </article>
          ))}
        </section>
        <aside className="card reviewer-panel">
          <div className="eyebrow">Approval readiness</div>
          <h2>{openGaps.length ? `${openGaps.length} evidence gap${openGaps.length === 1 ? "" : "s"}` : "Ready for human decision"}</h2>
          {openGaps.map((gap) => <p className="gap-item" key={gap.id}><strong>{gap.type}</strong>{gap.question}</p>)}
          <label>Decision rationale<textarea rows={4} value={rationale} onChange={(event) => setRationale(event.target.value)} placeholder="Record the basis for this workflow decision." /></label>
          <div className="action-row">
            {assessment.status === "needs_evidence" && (
              <button className="button button-secondary" type="button" disabled={busy} onClick={() => start(true)}>
                {busy ? "Refreshing…" : "Refresh from reviewed evidence"}
              </button>
            )}
            {["draft", "needs_evidence"].includes(assessment.status) && (
              <button className="button" type="button" disabled={busy || rationale.trim().length < 10} onClick={() => act("submit")}>Submit review</button>
            )}
            {assessment.status === "under_review" && canApprove && (
              <><button className="button" type="button" disabled={busy || rationale.trim().length < 10} onClick={() => act("approve")}>Approve assessment</button><button className="button button-secondary" type="button" disabled={busy || rationale.trim().length < 10} onClick={() => act("reject")}>Reject</button></>
            )}
            {assessment.status === "approved" && (
              <a className="button" href={`/workspaces/${record.id}/exports`}>Open approved exports</a>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}

function formatMoney(amountMinor: string, currency: string) {
  const amount = Number(amountMinor) / 100;
  return Number.isSafeInteger(Number(amountMinor))
    ? new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(amount)
    : `${currency} ${amountMinor} minor units`;
}

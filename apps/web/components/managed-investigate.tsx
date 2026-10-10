"use client";

import { useCallback, useEffect, useState } from "react";
import type { ManagedWorkspaceRecord } from "./workspace-settings";

type InvestigationCase = {
  id: string;
  title: string;
  severity: string;
  status: "open" | "triage" | "evidence_required" | "analysis" | "awaiting_approval" | "closed";
  ownerUserId: string;
  dueDate: string | null;
  originType: string;
  originExceptionId: string | null;
  evidenceItemIds: string[];
  timeline: Array<{ id: string; description: string; evidenceItemId: string; occurredAt: string }>;
  gaps: Array<{ id: string; description: string; status: "required" | "received" | "waived"; evidenceItemId?: string }>;
  narrative: null | { text: string; status: "unapproved"; method: string; sourceEvidenceItemIds: string[] };
};

export function ManagedInvestigate({ record }: { record: ManagedWorkspaceRecord }) {
  const [caseRecord, setCaseRecord] = useState<InvestigationCase | null>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [evidenceId, setEvidenceId] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/workspaces/${record.id}/cases`);
    const payload = (await response.json()) as { data?: { case?: InvestigationCase | null }; error?: { message?: string } };
    if (!response.ok) throw new Error(payload.error?.message ?? "Case unavailable");
    setCaseRecord(payload.data?.case ?? null);
  }, [record.id]);

  useEffect(() => { void load().catch((reason: Error) => setError(reason.message)); }, [load]);

  async function create() {
    if (title.trim().length < 5) return;
    setBusy(true); setError(undefined);
    try {
      const response = await fetch(`/api/v1/workspaces/${record.id}/cases`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, severity: "medium" }),
      });
      const payload = (await response.json()) as { data?: { case?: InvestigationCase }; error?: { message?: string; recovery_action?: string } };
      if (!response.ok || !payload.data?.case) throw new Error(payload.error?.recovery_action ?? payload.error?.message ?? "Case could not be created");
      setCaseRecord(payload.data.case);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Case could not be created"); }
    finally { setBusy(false); }
  }

  async function act(action: string, extra: Record<string, string> = {}) {
    if (!caseRecord) return;
    setBusy(true); setError(undefined);
    try {
      const response = await fetch(`/api/v1/workspaces/${record.id}/cases/${caseRecord.id}/action`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const payload = (await response.json()) as { data?: { case?: InvestigationCase }; error?: { message?: string; recovery_action?: string } };
      if (!response.ok || !payload.data?.case) throw new Error(payload.error?.recovery_action ?? payload.error?.message ?? "Case action failed");
      setCaseRecord(payload.data.case); setDetail(""); setEvidenceId("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Case action failed"); }
    finally { setBusy(false); }
  }

  if (caseRecord === undefined) return <section className="card" role={error ? "alert" : "status"}>{error ?? "Loading investigation…"}</section>;
  if (!caseRecord) return (
    <section className="card empty">
      <span className="empty-mark" aria-hidden="true">◇</span>
      <div className="eyebrow">Phase 6 · investigation case</div>
      <h2>Open a controlled case</h2>
      <p>Create a manual case now, or send an exception from Control to reuse its evidence references in a new case.</p>
      {error && <p className="error-summary" role="alert">{error}</p>}
      <label className="case-start-field">Case title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Describe the issue requiring investigation" /></label>
      <button className="button" type="button" onClick={create} disabled={busy || title.trim().length < 5 || record.workspaceRole === "auditor"}>{busy ? "Creating…" : "Create case"}</button>
    </section>
  );

  const openGap = caseRecord.gaps.find((gap) => gap.status === "required");
  const canApprove = record.workspaceRole === "lead";
  return (
    <>
      <section className="case-heading workflow-banner">
        <div><div className="eyebrow">Case {caseRecord.id} · {caseRecord.originType.replaceAll("_", " ")}</div><h2>{caseRecord.title}</h2><div className="context"><span>Severity: {caseRecord.severity}</span><span>Evidence references: {caseRecord.evidenceItemIds.length}</span><span>Due: {caseRecord.dueDate ?? "Not set"}</span></div></div>
        <span className={caseRecord.status === "closed" ? "badge badge-success" : "badge badge-risk"}>{caseRecord.status.replaceAll("_", " ")}</span>
      </section>
      {error && <p className="error-summary" role="alert">{error}</p>}
      <div className="columns workflow-columns">
        <section className="card">
          <div className="eyebrow">Source-linked timeline</div><h2>What the records show</h2>
          {caseRecord.timeline.length ? <div className="audit-list">{caseRecord.timeline.map((event) => <article key={event.id}><span className="audit-dot" /><div><strong>{event.description}</strong><small className="block">Evidence {event.evidenceItemId}</small></div><time>{new Date(event.occurredAt).toLocaleString("en-GB")}</time></article>)}</div> : <p className="muted">No source-linked events recorded yet.</p>}
          <div className="case-gaps"><div className="eyebrow">Evidence gaps</div>{caseRecord.gaps.length ? caseRecord.gaps.map((gap) => <article className="gap-item" key={gap.id}><strong>{gap.status}</strong><span>{gap.description}</span>{gap.evidenceItemId && <small>Source {gap.evidenceItemId}</small>}</article>) : <p className="muted">No evidence gaps recorded.</p>}</div>
        </section>
        <aside className="card reviewer-panel">
          <div className="eyebrow">Case action</div><h2>{caseRecord.status.replaceAll("_", " ")}</h2>
          {caseRecord.narrative && <div className="narrative-draft"><span className="badge badge-warning">Unapproved assisted draft</span><p>{caseRecord.narrative.text}</p><small>{caseRecord.narrative.method} · sources {caseRecord.narrative.sourceEvidenceItemIds.join(", ") || "none"}</small></div>}
          {caseRecord.status === "triage" && <label>Evidence required<textarea rows={3} value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="Describe the missing evidence" /></label>}
          {openGap && <label>Received evidence ID<input value={evidenceId} onChange={(event) => setEvidenceId(event.target.value)} placeholder="e.g. EV-204" /></label>}
          {caseRecord.status === "awaiting_approval" && canApprove && <label>Approved outcome and rationale<textarea rows={4} value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="State the outcome and the evidence-based rationale" /></label>}
          <div className="action-row case-actions">
            {caseRecord.status === "open" && <button className="button" disabled={busy} onClick={() => act("triage")}>Begin triage</button>}
            {caseRecord.status === "triage" && <><button className="button button-secondary" disabled={busy || detail.trim().length < 5} onClick={() => act("require_evidence", { description: detail })}>Add evidence gap</button><button className="button" disabled={busy} onClick={() => act("begin_analysis")}>Begin analysis</button></>}
            {openGap && <button className="button" disabled={busy || evidenceId.trim().length < 3} onClick={() => act("mark_evidence_received", { gapId: openGap.id, evidenceItemId: evidenceId })}>Mark evidence received</button>}
            {caseRecord.status === "evidence_required" && !openGap && <button className="button" disabled={busy} onClick={() => act("begin_analysis")}>Begin analysis</button>}
            {caseRecord.status === "analysis" && <><button className="button button-secondary" disabled={busy} onClick={() => act("draft_narrative")}>Generate source draft</button><button className="button" disabled={busy} onClick={() => act("request_approval")}>Request approval</button></>}
            {caseRecord.status === "awaiting_approval" && canApprove && <button className="button" disabled={busy || detail.trim().length < 10} onClick={() => act("close", { outcome: "Reviewed", rationale: detail })}>Approve and close</button>}
            {caseRecord.status === "closed" && <><a className="button" href={`/workspaces/${record.id}/exports`}>Open case exports</a>{canApprove && <button className="button button-secondary" disabled={busy} onClick={() => act("reopen")}>Reopen case</button>}</>}
          </div>
        </aside>
      </div>
    </>
  );
}

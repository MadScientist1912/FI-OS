"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ControlException, ControlSummary, MatchProposal } from "@fio/contracts/control";
import { Modal } from "./modal";
import type { ManagedWorkspaceRecord } from "./workspace-settings";

async function responseData<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as {
    data?: T;
    error?: { message?: string; recovery_action?: string };
  };
  if (!response.ok || !payload.data) {
    throw new Error([payload.error?.message, payload.error?.recovery_action]
      .filter(Boolean).join(". ") || "The control request could not be completed");
  }
  return payload.data;
}

function statusBadge(value: string) {
  if (["accepted", "completed", "resolved", "converted"].includes(value))
    return "badge badge-success";
  if (["rejected", "failed", "high", "needs_input"].includes(value))
    return "badge badge-risk";
  if (["open", "in_review", "proposed", "medium"].includes(value))
    return "badge badge-warning";
  return "badge";
}

function money(amountMinor: number, currency: string) {
  return `${currency} ${(amountMinor / 100).toLocaleString("en-GB", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })}`;
}

type ExceptionAction = "comment" | "assign" | "resolve" | "reopen" | "convert";

export function ManagedControl({ record }: { record: ManagedWorkspaceRecord }) {
  const [summary, setSummary] = useState<ControlSummary>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [match, setMatch] = useState<MatchProposal>();
  const [exception, setException] = useState<ControlException>();
  const [exceptionAction, setExceptionAction] = useState<ExceptionAction>("comment");
  const [rationale, setRationale] = useState("");
  const [decision, setDecision] = useState("corrected_at_source");
  const [dueDate, setDueDate] = useState(() => {
    const next = new Date();
    next.setUTCDate(next.getUTCDate() + 7);
    return next.toISOString().slice(0, 10);
  });
  const canReview = record.workspaceRole !== "auditor";
  const canExport = record.workspaceRole === "lead";

  const refresh = useCallback(async () => {
    const data = await responseData<ControlSummary>(
      await fetch(`/api/v1/workspaces/${record.id}/control`, {
        credentials: "same-origin", cache: "no-store",
      }),
    );
    setSummary(data);
  }, [record.id]);

  useEffect(() => {
    refresh()
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Control is unavailable"))
      .finally(() => setLoading(false));
  }, [refresh]);

  async function perform(path: string, body?: object) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const data = await responseData<Record<string, unknown>>(
        await fetch(path, {
          method: "POST", credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: body ? JSON.stringify(body) : undefined,
        }),
      );
      await refresh();
      return data;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The action could not be completed");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function processJob(jobId: string) {
    const result = await perform(
      `/api/v1/workspaces/${record.id}/processing-jobs/${jobId}/process`,
    );
    if (result) setNotice(result.status === "completed"
      ? `${result.imported} rows processed; ${result.proposals} proposals and ${result.exceptions} new exceptions.`
      : `${result.safeErrorCode}: ${result.recoveryAction}`);
  }

  async function reviewMatch(choice: "accepted" | "rejected") {
    if (!match) return;
    const result = await perform(
      `/api/v1/workspaces/${record.id}/control/matches/${match.id}/decision`,
      { decision: choice, rationale, expected_version: match.version },
    );
    if (result) {
      setMatch(undefined);
      setRationale("");
      setNotice(`Match ${choice}; the reviewer decision is recorded.`);
    }
  }

  async function actOnException() {
    if (!exception) return;
    const payload = exceptionAction === "assign"
      ? { action: "assign", owner_user_id: record.currentUserId, due_date: dueDate,
        expected_version: exception.version }
      : exceptionAction === "resolve"
        ? { action: "resolve", decision, rationale,
          expected_version: exception.version }
        : { action: exceptionAction, comment: rationale,
          expected_version: exception.version };
    const result = await perform(
      `/api/v1/workspaces/${record.id}/control/exceptions/${exception.id}/action`,
      payload,
    );
    if (result) {
      setException(undefined);
      setRationale("");
      setNotice(exceptionAction === "convert"
        ? `Exception handed to Investigate as ${result.case_handoff_id}.`
        : `Exception action ${exceptionAction} recorded.`);
    }
  }

  async function createExport() {
    const result = await perform(`/api/v1/workspaces/${record.id}/control/exports`);
    if (result) setNotice(`Control export v${result.version} created with SHA-256 ${String(result.checksum_sha256).slice(0, 16)}…`);
  }

  const jobs = summary?.jobs ?? [];
  const proposals = summary?.proposals ?? [];
  const exceptions = summary?.exceptions ?? [];
  const transactions = summary?.transactions ?? [];
  const pendingMatches = proposals.filter((item) => item.status === "proposed").length;
  const openExceptions = exceptions.filter((item) => ["open", "in_review"].includes(item.status)).length;
  const pendingJobs = jobs.filter((item) => item.status !== "completed").length;

  return (
    <div className="control-stack">
      <div className="page-head compact">
        <div>
          <div className="eyebrow">Managed Control · deterministic rules v1</div>
          <h2>Explainable matches and exceptions</h2>
          <p className="muted">Every proposal links two source rows. A human owns each match and exception decision.</p>
        </div>
        <Link className="button button-secondary" href={`/workspaces/${record.id}/evidence`}>
          Upload source file
        </Link>
      </div>
      {error && <div className="error-summary" role="alert">{error}</div>}
      {notice && <div className="success-summary" role="status">{notice}</div>}
      <section className="metrics" aria-label="Control summary">
        {[
          ["Imported rows", transactions.length],
          ["Proposals awaiting review", pendingMatches],
          ["Open exceptions", openExceptions],
          ["Jobs awaiting processing", pendingJobs],
        ].map(([label, value]) => (
          <div className="card" key={label}>
            <span className="muted">{label}</span>
            <div className="metric">{value}</div>
          </div>
        ))}
      </section>
      <section className="card">
        <div className="section-head">
          <div><div className="eyebrow">Controlled import</div><h2>Processing queue</h2></div>
          <span className="badge">{jobs.length} file{jobs.length === 1 ? "" : "s"}</span>
        </div>
        <p className="muted">
          Pilot CSV columns: bank/ledger <code>date,reference,counterparty,amount,currency</code>;
          supplier <code>supplier_id,account_number,sort_code,effective_date</code>.
          Dates use YYYY-MM-DD; amount uses decimal currency units. Maximum 2,000 data rows per file.
        </p>
        {loading ? <div className="compact-empty">Loading control data…</div>
          : jobs.length === 0 ? <div className="compact-empty">Upload a bank, ledger or supplier CSV to begin.</div>
            : <div className="control-queue">
              {jobs.map((job) => (
                <article key={job.id}>
                  <div>
                    <strong>{job.fileName}</strong>
                    <small>{job.evidenceType.replaceAll("_", " ")} · {job.stage.replaceAll("_", " ")}</small>
                    {job.safeErrorCode && <small className="control-recovery">{job.safeErrorCode} · {job.recoveryAction}</small>}
                  </div>
                  <span className={statusBadge(job.status)}>{job.status.replaceAll("_", " ")}</span>
                  {canReview && ["waiting", "needs_input", "warning", "failed"].includes(job.status) && (
                    <button className="button button-secondary" type="button" disabled={busy}
                      onClick={() => processJob(job.id)}>Process now</button>
                  )}
                </article>
              ))}
            </div>}
      </section>
      <section className="card">
        <div className="section-head">
          <div><div className="eyebrow">Rule output</div><h2>Match proposals</h2></div>
          <span className="badge">{proposals.length} proposal{proposals.length === 1 ? "" : "s"}</span>
        </div>
        {proposals.length === 0 ? <div className="compact-empty">A unique bank and ledger counterpart will create a proposal here.</div>
          : <div className="control-queue">
            {proposals.map((item) => (
              <article key={item.id}>
                <div>
                  <strong>{item.bankReference} ↔ {item.ledgerReference}</strong>
                  <small>{item.method} · score {item.score} · {item.ruleVersion}</small>
                  <small>{item.reason}</small>
                  <small>Bank {item.bankTransactionId} · Ledger {item.ledgerTransactionId}</small>
                </div>
                <span className={statusBadge(item.status)}>{item.status}</span>
                {canReview && item.status === "proposed" && (
                  <button className="button button-secondary" type="button" disabled={busy}
                    onClick={() => { setMatch(item); setRationale(""); }}>Review</button>
                )}
              </article>
            ))}
          </div>}
      </section>
      <section className="card">
        <div className="section-head">
          <div><div className="eyebrow">Risk queue</div><h2>Exceptions</h2></div>
          <span className={openExceptions ? "badge badge-warning" : "badge badge-success"}>{openExceptions} open</span>
        </div>
        {exceptions.length === 0 ? <div className="compact-empty">Duplicates, unmatched rows and supplier changes will appear here with source links.</div>
          : <div className="control-queue">
            {exceptions.map((item) => (
              <article key={item.id}>
                <div>
                  <strong>{item.type.replaceAll("_", " ")}</strong>
                  <small>{item.reason}</small>
                  <small>Evidence {item.evidenceItemId ?? "source file"} · owner {item.ownerName ?? "unassigned"}{item.dueDate ? ` · due ${item.dueDate}` : ""}</small>
                  {item.caseHandoffId && <small>Investigate handoff {item.caseHandoffId}</small>}
                </div>
                <span className={statusBadge(item.severity)}>{item.severity}</span>
                <span className={statusBadge(item.status)}>{item.status.replaceAll("_", " ")}</span>
                {canReview && item.status !== "converted" && (
                  <button className="button button-secondary" type="button" disabled={busy}
                    onClick={() => { setException(item); setRationale("");
                      setExceptionAction(item.status === "resolved" ? "reopen" : "comment"); }}>
                    Manage
                  </button>
                )}
              </article>
            ))}
          </div>}
      </section>
      <section className="card">
        <div className="section-head">
          <div><div className="eyebrow">Source-linked register</div><h2>Transactions</h2></div>
          <span className="badge">{transactions.length} row{transactions.length === 1 ? "" : "s"}</span>
        </div>
        {transactions.length === 0 ? <div className="compact-empty">Processed bank and ledger rows will appear here.</div>
          : <div className="table-wrap"><table><thead><tr>
            <th>Side</th><th>Date</th><th>Reference</th><th>Counterparty</th><th>Amount</th><th>Evidence</th>
          </tr></thead><tbody>{transactions.map((item) => (
            <tr key={item.id}><td>{item.side}</td><td>{item.date}</td>
              <td>{item.reference}</td><td>{item.counterparty}</td>
              <td className="money">{money(item.amountMinor, item.currency)}</td>
              <td>{item.evidenceItemId} · row {item.sourceRow}</td></tr>
          ))}</tbody></table></div>}
      </section>
      <section className="card control-export-card">
        <div>
          <div className="eyebrow">Controlled output</div>
          <h2>Versioned control register</h2>
          <p className="muted">A lead can export after all Control jobs, proposals and exceptions are closed. Each version includes source IDs and a SHA-256 checksum.</p>
          {summary?.latestExport && <p>
            Latest: v{summary.latestExport.version} · SHA-256 {summary.latestExport.checksumSha256.slice(0, 16)}…{" "}
            <a href={`/api/v1/workspaces/${record.id}/control/exports/${summary.latestExport.id}`}>
              Download CSV
            </a>
          </p>}
        </div>
        <button className="button" type="button" disabled={!canExport || busy ||
          pendingJobs > 0 || pendingMatches > 0 || openExceptions > 0 ||
          (transactions.length === 0 && exceptions.length === 0)}
          onClick={createExport}>Create reviewed export</button>
      </section>

      {match && <Modal labelledBy="control-match-dialog" onClose={() => setMatch(undefined)}>
        <div className="eyebrow">Human match decision</div>
        <h2 id="control-match-dialog">Review {match.bankReference}</h2>
        <p>{match.reason}. Rule {match.ruleVersion}; score {match.score}. Both source transaction IDs remain in the record.</p>
        {error && <div className="error-summary" role="alert">{error}</div>}
        <label>Reviewer rationale
          <textarea value={rationale} maxLength={1000} onChange={(event) => setRationale(event.target.value)} />
        </label>
        <div className="form-actions">
          <button className="button button-secondary" type="button" disabled={busy} onClick={() => setMatch(undefined)}>Cancel</button>
          <button className="button button-secondary" type="button" disabled={busy || rationale.trim().length < 5} onClick={() => reviewMatch("rejected")}>Reject</button>
          <button className="button" type="button" disabled={busy || rationale.trim().length < 5} onClick={() => reviewMatch("accepted")}>Accept</button>
        </div>
      </Modal>}
      {exception && <Modal labelledBy="control-exception-dialog" onClose={() => setException(undefined)}>
        <div className="eyebrow">Exception decision · {exception.id}</div>
        <h2 id="control-exception-dialog">{exception.type.replaceAll("_", " ")}</h2>
        <p>{exception.reason}</p>
        {error && <div className="error-summary" role="alert">{error}</div>}
        <label>Action
          <select value={exceptionAction} onChange={(event) => setExceptionAction(event.target.value as ExceptionAction)}>
            {exception.status === "resolved" ? <option value="reopen">Reopen</option> : <>
              <option value="comment">Add comment</option><option value="assign">Assign to me</option>
              <option value="resolve">Resolve</option><option value="convert">Send to Investigate</option>
            </>}
          </select>
        </label>
        {exceptionAction === "assign" && <label>Due date
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </label>}
        {exceptionAction === "resolve" && <label>Resolution decision
          <select value={decision} onChange={(event) => setDecision(event.target.value)}>
            <option value="corrected_at_source">Corrected at source</option>
            <option value="verified_no_issue">Verified no issue</option>
            <option value="risk_accepted">Risk accepted</option>
          </select>
        </label>}
        {exceptionAction !== "assign" && <label>{exceptionAction === "resolve" ? "Resolution rationale" : "Comment"}
          <textarea value={rationale} maxLength={1000} onChange={(event) => setRationale(event.target.value)} />
        </label>}
        <div className="form-actions">
          <button className="button button-secondary" type="button" disabled={busy} onClick={() => setException(undefined)}>Cancel</button>
          <button className="button" type="button" disabled={busy ||
            (exceptionAction !== "assign" && rationale.trim().length <
              (exceptionAction === "comment" ? 1 : 5))}
            onClick={actOnException}>Record action</button>
        </div>
      </Modal>}
    </div>
  );
}

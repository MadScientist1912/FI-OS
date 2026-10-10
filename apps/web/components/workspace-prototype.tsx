"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { permissionFor, workspace, workspaces } from "../modules/demo-data";
import { PrototypeAction } from "./prototype-action";
import { usePreviewRole } from "./preview-role";
import { Modal } from "./modal";
import { EvidenceUpload } from "./evidence-upload";
import { ManagedEvidenceReview } from "./managed-evidence-review";
import { WorkspaceAudit } from "./workspace-audit";
import { ManagedControl } from "./managed-control";
import { ManagedAssess } from "./managed-assess";
import { WorkspaceExports } from "./workspace-exports";
import { ManagedInvestigate } from "./managed-investigate";
import {
  WorkspaceSettings,
  type ManagedWorkspaceRecord,
} from "./workspace-settings";

export const workspaceTabs = [
  "overview",
  "evidence",
  "control",
  "assess",
  "investigate",
  "exports",
  "audit",
  "settings",
] as const;
export type WorkspaceTab = (typeof workspaceTabs)[number];

const tabLabels: Record<WorkspaceTab, string> = {
  overview: "Overview",
  evidence: "Evidence",
  control: "Control",
  assess: "Assess",
  investigate: "Investigate",
  exports: "Exports",
  audit: "Audit",
  settings: "Settings",
};

export function WorkspacePrototype({
  workspaceId,
  tab,
  workspaceRecord,
}: {
  workspaceId: string;
  tab: WorkspaceTab;
  workspaceRecord?: ManagedWorkspaceRecord;
}) {
  const tabsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = tabsRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active) nav.scrollLeft += active.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - active.offsetWidth) / 2;
  }, [tab]);
  const record = workspaceRecord ?? workspaces.find((item) => item.id === workspaceId);
  const { role, mode } = usePreviewRole();
  if (!record) return null;
  const isSyntheticPrimary = mode === "demo" && record.id === workspace.id;
  const canReview = workspaceRecord
    ? workspaceRecord.workspaceRole !== "auditor"
    : permissionFor(role, "review");
  const canApprove = permissionFor(role, "approve");
  const [selectedEvidence, setSelectedEvidence] = useState<
    (typeof workspace.evidence)[number] | null
  >(null);

  return (
    <>
      <Link href="/workspaces">← Client workspaces</Link>
      <div className="workspace-head">
        <div>
          <div className="eyebrow">Client workspace · {record.reference}</div>
          <h1>{record.clientName}</h1>
          <div className="context">
            <span>Owner: {record.owner}</span>
            <span>Period: {record.period}</span>
            <span>Retention: {record.retention}</span>
          </div>
        </div>
        <div className="align-right">
          <span
            className={
              ["Needs evidence", "draft"].includes(record.status)
                ? "badge badge-warning"
                : "badge"
            }
          >
            ◌ {record.status}
          </span>
          <small>
            {isSyntheticPrimary
              ? "1 open review item"
              : mode === "managed"
                ? "Persistent workspace"
                : "No evidence received"}
          </small>
        </div>
      </div>
      <nav ref={tabsRef} className="tabs" aria-label="Workspace navigation">
        {workspaceTabs.map((value) => (
          <Link
            key={value}
            href={`/workspaces/${workspaceId}/${value}`}
            aria-current={tab === value ? "page" : undefined}
          >
            {tabLabels[value]}
          </Link>
        ))}
      </nav>
      {tab === "evidence" ? (
        <Evidence
          canReview={canReview}
          onSelect={setSelectedEvidence}
          workspaceId={workspaceId}
          mode={mode}
          showEvidence={isSyntheticPrimary}
        />
      ) : tab === "settings" && mode === "managed" && workspaceRecord ? (
        <WorkspaceSettings record={workspaceRecord} />
      ) : tab === "audit" && mode === "managed" && workspaceRecord ? (
        <WorkspaceAudit workspaceId={workspaceRecord.id} />
      ) : tab === "control" && mode === "managed" && workspaceRecord ? (
        <ManagedControl record={workspaceRecord} />
      ) : tab === "assess" && mode === "managed" && workspaceRecord ? (
        <ManagedAssess record={workspaceRecord} />
      ) : tab === "investigate" && mode === "managed" && workspaceRecord ? (
        <ManagedInvestigate record={workspaceRecord} />
      ) : tab === "exports" ? (
        <WorkspaceExports workspaceId={workspaceId} canCreate={workspaceRecord ? workspaceRecord.workspaceRole === "lead" : canApprove} demo={mode === "demo"} />
      ) : !isSyntheticPrimary ? (
        tab === "overview" && mode === "managed" && workspaceRecord ? (
          <ManagedWorkspaceOverview record={workspaceRecord} />
        ) : (
          <EmptyWorkspace tab={tab} />
        )
      ) : (
        <>
          {tab === "overview" && <Overview />}
          {tab === "control" && (
            <Control canReview={canReview} onSelect={setSelectedEvidence} />
          )}
          {tab === "assess" && (
            <Assess
              canReview={canReview}
              canApprove={canApprove}
              onSelect={setSelectedEvidence}
            />
          )}
          {tab === "investigate" && (
            <Investigate
              canApprove={canApprove}
              onSelect={setSelectedEvidence}
            />
          )}
          {tab === "audit" && <Audit />}
          {tab === "settings" && <Settings />}
        </>
      )}
      {selectedEvidence && (
        <SourceDrawer
          evidence={selectedEvidence}
          onClose={() => setSelectedEvidence(null)}
        />
      )}
    </>
  );
}

function EmptyWorkspace({ tab }: { tab: WorkspaceTab }) {
  const copy: Record<WorkspaceTab, [string, string]> = {
    overview: [
      "This engagement is waiting for evidence",
      "The approved bank export is the next dependency. Workflow readiness will appear here after ingestion exists.",
    ],
    evidence: [
      "No source evidence yet",
      "Approved CSV, XLSX and supported PDF files will appear here with safe processing and source status.",
    ],
    control: [
      "No transactions to review",
      "Matching proposals and exceptions will appear after an approved transaction file is processed.",
    ],
    assess: [
      "No assessment started",
      "Source-linked fields, ratios and evidence gaps require an approved pilot statement layout.",
    ],
    investigate: [
      "No open investigations",
      "A material control exception can become a case while reusing its linked evidence.",
    ],
    exports: [
      "No approved outputs",
      "Versioned packs become available after a permitted human completes review.",
    ],
    audit: [
      "No workspace activity available",
      "Material workspace and upload actions are recorded with safe, append-only metadata.",
    ],
    settings: [
      "No configuration changes available",
      "Workspace controls require a managed identity with update authority.",
    ],
  };
  return (
    <section className="card empty">
      <span className="empty-mark" aria-hidden="true">
        ◇
      </span>
      <div className="eyebrow">{tabLabels[tab]} · empty state</div>
      <h2>{copy[tab][0]}</h2>
      <p>{copy[tab][1]}</p>
      <button
        className="button"
        type="button"
        disabled
        title="This workflow requires earlier approved records"
      >
        No action available
      </button>
    </section>
  );
}

function ManagedWorkspaceOverview({
  record,
}: {
  record: ManagedWorkspaceRecord;
}) {
  return (
    <>
      <section className="command">
        <div>
          <div className="eyebrow">Recommended next action</div>
          <h2>Upload the first source file</h2>
          <p>
            Start the controlled intake flow. The source remains private and
            processing status stays visible after you leave the page.
          </p>
        </div>
        <Link className="button" href={`/workspaces/${record.id}/evidence`}>
          Open evidence intake →
        </Link>
      </section>
      <section className="metrics">
        {[
          ["Source files", record.sourceFileCount],
          ["Open processing jobs", record.openProcessingJobCount],
          ["Evidence items", record.evidenceItemCount],
          ["Awaiting evidence review", record.unreviewedEvidenceCount],
        ].map(([label, value]) => (
          <div className="card" key={label}>
            <span className="muted">{label}</span>
            <div className="metric">{value}</div>
          </div>
        ))}
      </section>
      <section className="card">
        <div className="eyebrow">Managed workspace</div>
        <h2>Ready for evidence and Control review</h2>
        <p className="muted">
          Workspace version {record.version} is active under {record.retention}.
          Upload screened evidence, process the approved Control CSV layouts,
          and record human decisions against source-linked rows.
        </p>
        <Link className="button button-secondary" href={`/workspaces/${record.id}/control`}>
          Open Control queue →
        </Link>
      </section>
    </>
  );
}

function Overview() {
  return (
    <>
      <section className="command">
        <div>
          <div className="eyebrow">Recommended next action</div>
          <h2>{workspace.nextAction}</h2>
          <p>
            One high-risk exception is linked to its source transactions and an
            open investigation.
          </p>
        </div>
        <Link className="button" href={`/workspaces/${workspace.id}/control`}>
          Open control review →
        </Link>
      </section>
      <section className="metrics">
        {[
          ["Evidence accepted", "3 / 4"],
          ["Match proposals", 1],
          ["Open exceptions", 1],
          ["Active cases", 1],
        ].map(([label, value]) => (
          <div className="card" key={label}>
            <span className="muted">{label}</span>
            <div className="metric">{value}</div>
          </div>
        ))}
      </section>
      <section className="workflow-status" aria-label="Workflow status">
        <article>
          <span>01</span>
          <h3>Evidence</h3>
          <p>One item to review</p>
        </article>
        <article>
          <span>02</span>
          <h3>Control</h3>
          <p>Exception raised</p>
        </article>
        <article>
          <span>03</span>
          <h3>Assess</h3>
          <p>Approval pending</p>
        </article>
        <article>
          <span>04</span>
          <h3>Investigate</h3>
          <p>Gap outstanding</p>
        </article>
      </section>
      <div className="columns">
        <section className="card">
          <div className="eyebrow">Review readiness</div>
          <h2>Evidence completeness</h2>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={75}
            aria-label="Evidence completeness 75 percent"
          >
            <span style={{ width: "75%" }} />
          </div>
          <p className="muted">
            Three of four extracted facts have a recorded reviewer decision.
          </p>
        </section>
        <aside className="card">
          <div className="eyebrow">Residual risk</div>
          <h2>Independent verification missing</h2>
          <p className="muted">
            Supplier bank details changed before payment. Closure remains
            blocked in the intended workflow.
          </p>
        </aside>
      </div>
    </>
  );
}

function Evidence({
  canReview,
  onSelect,
  workspaceId,
  mode,
  showEvidence,
}: {
  canReview: boolean;
  onSelect: (item: (typeof workspace.evidence)[number]) => void;
  workspaceId: string;
  mode: "demo" | "managed";
  showEvidence: boolean;
}) {
  return (
    <>
      <EvidenceUpload
        workspaceId={workspaceId}
        canUpload={canReview}
        mode={mode}
        showDemoData={showEvidence}
      />
      {mode === "managed" && (
        <ManagedEvidenceReview
          workspaceId={workspaceId}
          canReview={canReview}
        />
      )}
      {showEvidence && (
        <div className="split-detail evidence-preview-section">
      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">Evidence register</div>
            <h2>Source-linked financial facts</h2>
          </div>
          <span className="badge badge-success">3 accepted · 1 open</span>
        </div>
        <div className="evidence-list">
          {workspace.evidence.map((item) => (
            <article className="evidence-row" key={item.id}>
              <button
                className="evidence-button"
                type="button"
                onClick={() => onSelect(item)}
              >
                <span>
                  <strong>{item.label}</strong>
                  <small>
                    {item.id} · {item.source}
                  </small>
                </span>
                <span className="money">{item.normalised}</span>
                <span
                  className={
                    item.status === "Accepted"
                      ? "badge badge-success"
                      : "badge badge-warning"
                  }
                >
                  {item.status}
                </span>
              </button>
            </article>
          ))}
        </div>
      </section>
      <aside className="card reviewer-panel">
        <div className="eyebrow">Reviewer action</div>
        <h2>
          {canReview ? "One fact needs judgement" : "Read-only evidence view"}
        </h2>
        <p className="muted">
          Every outcome should preserve the source, original value and review
          rationale.
        </p>
        <PrototypeAction
          label="Review open evidence"
          title="Accept the ledger transaction?"
          description="Confirm that the original and normalised values agree with the highlighted source location."
          enabled={canReview}
        />
      </aside>
        </div>
      )}
    </>
  );
}

function Control({
  canReview,
  onSelect,
}: {
  canReview: boolean;
  onSelect: (item: (typeof workspace.evidence)[number]) => void;
}) {
  return (
    <>
      <div className="page-head compact">
        <div>
          <div className="eyebrow">Transaction control</div>
          <h2>Explainable matches and exceptions</h2>
          <p className="muted">
            Deterministic rules surface proposals; a reviewer owns the decision.
          </p>
        </div>
        <span className="badge badge-risk">1 exception</span>
      </div>
      <section className="metrics">
        {[
          ["Bank rows", 1],
          ["Ledger rows", 1],
          ["Proposed matches", 1],
          ["Unresolved risk", 1],
        ].map(([label, value]) => (
          <div className="card" key={label}>
            <span className="muted">{label}</span>
            <div className="metric">{value}</div>
          </div>
        ))}
      </section>
      <div className="columns">
        <section className="card">
          <div className="section-head">
            <div>
              <div className="eyebrow">Match review · {workspace.match.id}</div>
              <h2>{workspace.match.method}</h2>
            </div>
            <span className="score">{workspace.match.score}</span>
          </div>
          <p>{workspace.match.reason}</p>
          <div className="rule-line">
            <strong>{workspace.match.rule}</strong>
            <span>Status: {workspace.match.status}</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Side</th>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Counterparty</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {workspace.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td>{tx.side}</td>
                    <td>{tx.date}</td>
                    <td>
                      <button
                        className="source-link"
                        type="button"
                        onClick={() =>
                          onSelect(
                            workspace.evidence.find((e) => e.id === tx.source)!,
                          )
                        }
                      >
                        {tx.reference}
                      </button>
                    </td>
                    <td>{tx.counterparty}</td>
                    <td className="money">{tx.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="action-row">
            <PrototypeAction
              label="Accept proposal"
              title="Accept this exact match?"
              description="The reviewer rationale and both evidence IDs would be recorded as an append-only decision."
              enabled={canReview}
            />
            <PrototypeAction
              label="Reject"
              title="Reject this match proposal?"
              description="The proposal would remain in history and both transactions would return to the review queue."
              enabled={canReview}
              secondary
            />
          </div>
        </section>
        <aside className="card control-exception-panel">
          <div className="eyebrow">
            High-risk exception · {workspace.exception.id}
          </div>
          <h2>{workspace.exception.title}</h2>
          <p>{workspace.exception.reason}</p>
          <dl className="settings-list">
            <div>
              <dt>Owner</dt>
              <dd>{workspace.exception.owner}</dd>
            </div>
            <div>
              <dt>Due</dt>
              <dd>{workspace.exception.due}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{workspace.exception.status}</dd>
            </div>
            <div>
              <dt>Evidence</dt>
              <dd>{workspace.exception.evidence.join(", ")}</dd>
            </div>
          </dl>
          <Link className="button button-secondary" href={`/workspaces/${workspace.id}/investigate`}>
            Open linked case →
          </Link>
        </aside>
      </div>
    </>
  );
}

function Assess({
  canReview,
  canApprove,
  onSelect,
}: {
  canReview: boolean;
  canApprove: boolean;
  onSelect: (item: (typeof workspace.evidence)[number]) => void;
}) {
  return (
    <>
      <div className="approval-banner">
        <div>
          <div className="eyebrow">
            Assessment {workspace.assessment.id} · version 1
          </div>
          <h2>Financial credibility review</h2>
          <p className="muted">
            One evidence gap remains before this assessment can be approved.
          </p>
        </div>
        <span className="badge badge-warning">
          {workspace.assessment.status}
        </span>
      </div>
      <div className="columns">
        <section className="card">
          <div className="section-head">
            <div>
              <div className="eyebrow">Approved pilot fields</div>
              <h2>Financial facts</h2>
            </div>
            <span>2 source-linked values</span>
          </div>
          {workspace.assessment.fields.map((field) => (
            <article className="field-row" key={field.label}>
              <span>
                <strong>{field.label}</strong>
                <button
                  className="source-link block"
                  type="button"
                  onClick={() =>
                    onSelect(
                      workspace.evidence.find((e) => e.id === field.source)!,
                    )
                  }
                >
                  View {field.source} source
                </button>
              </span>
              <span className="money">{field.value}</span>
              <span className="badge badge-success">{field.status}</span>
            </article>
          ))}
          <div className="ratio-card">
            <div>
              <span className="eyebrow">Deterministic ratio</span>
              <h3>{workspace.assessment.ratio.label}</h3>
            </div>
            <strong>{workspace.assessment.ratio.value}</strong>
            <p>{workspace.assessment.ratio.formula}</p>
            <small>
              {workspace.assessment.ratio.version} · inputs{" "}
              {workspace.assessment.ratio.inputs.join(" + ")}
            </small>
          </div>
        </section>
        <aside className="card reviewer-panel">
          <div className="eyebrow">Approval readiness</div>
          <h2>Evidence gap</h2>
          <p>{workspace.assessment.gap}</p>
          <PrototypeAction
            label="Resolve gap"
            title="Resolve this evidence gap?"
            description="A production decision would require linked evidence and a durable reviewer rationale."
            enabled={canReview}
            secondary
          />
          <PrototypeAction
            label="Approve assessment"
            title="Approve assessment version 1?"
            description="Approval should lock the reviewed version and permit a versioned export."
            enabled={canApprove}
          />
        </aside>
      </div>
    </>
  );
}

function Investigate({
  canApprove,
  onSelect,
}: {
  canApprove: boolean;
  onSelect: (item: (typeof workspace.evidence)[number]) => void;
}) {
  return (
    <>
      <div className="case-heading">
        <div>
          <div className="eyebrow">Case {workspace.case.id}</div>
          <h2>{workspace.case.title}</h2>
          <div className="context">
            <span>Owner: {workspace.case.owner}</span>
            <span>Due: {workspace.case.due}</span>
            <span>Severity: {workspace.case.severity}</span>
          </div>
        </div>
        <span className="badge badge-risk">{workspace.case.status}</span>
      </div>
      <div className="columns">
        <section className="card">
          <div className="eyebrow">Source-linked timeline</div>
          <h2>What the records show</h2>
          <div className="audit-list">
            {workspace.case.events.map((event) => (
              <article key={event.time}>
                <span className="audit-dot" />
                <div>
                  <strong>{event.text}</strong>
                  <button
                    className="source-link block"
                    type="button"
                    onClick={() =>
                      onSelect(
                        workspace.evidence.find((e) => e.id === event.source)!,
                      )
                    }
                  >
                    Inspect {event.source}
                  </button>
                </div>
                <time>{event.time}</time>
              </article>
            ))}
          </div>
        </section>
        <aside className="card">
          <div className="eyebrow">Assisted draft · unapproved</div>
          <h2>Case narrative</h2>
          <p>{workspace.case.narrative}</p>
          <div className="security-note">
            <strong>Human authority:</strong> this text is an illustrative
            draft. AI integration is outside the current build and cannot close
            a case.
          </div>
          <div className="action-row">
            <PrototypeAction
              label="Approve and close"
              title="Approve the case outcome?"
              description="The intended workflow blocks closure until gaps are resolved and a permitted lead records a decision."
              enabled={canApprove}
            />
          </div>
        </aside>
      </div>
    </>
  );
}

function Audit() {
  return (
    <section className="card">
      <div className="section-head">
        <div>
          <div className="eyebrow">Audit history</div>
          <h2>Safe activity metadata</h2>
        </div>
        <span className="badge">3 synthetic events</span>
      </div>
      <div className="audit-list">
        {workspace.audit.map((event) => (
          <article key={event.time}>
            <span className="audit-dot" />
            <div>
              <strong>{event.action}</strong>
              <p>
                {event.actor} · {event.subject}
              </p>
            </div>
            <time>{event.time}</time>
          </article>
        ))}
      </div>
      <p className="security-note">
        <strong>Prototype data:</strong> this timeline illustrates the final
        audit presentation. Events are fixed examples and are not an immutable
        record.
      </p>
    </section>
  );
}

function Settings() {
  return (
    <div className="columns">
      <section className="card">
        <div className="eyebrow">Workspace settings</div>
        <h2>Engagement controls</h2>
        <dl className="settings-list">
          <div>
            <dt>Client reference</dt>
            <dd>{workspace.reference}</dd>
          </div>
          <div>
            <dt>Reporting period</dt>
            <dd>{workspace.period}</dd>
          </div>
          <div>
            <dt>Owner</dt>
            <dd>{workspace.owner}</dd>
          </div>
          <div>
            <dt>Retention</dt>
            <dd>{workspace.retention}</dd>
          </div>
        </dl>
        <button
          className="button button-secondary"
          disabled
          title="Sign in to managed mode to edit persisted workspace settings"
        >
          Managed sign-in required to edit
        </button>
      </section>
      <aside className="card">
        <div className="eyebrow">Pilot allowance preview</div>
        <h2>Usage and limits</h2>
        {workspace.usage.map((item) => (
          <div className="usage" key={item.label}>
            <span>
              {item.label}
              <strong>
                {item.used} / {item.limit}
              </strong>
            </span>
            <div className="progress">
              <span
                style={{
                  width: `${Math.max(4, (item.used / item.limit) * 100)}%`,
                }}
              />
            </div>
          </div>
        ))}
      </aside>
    </div>
  );
}

function SourceDrawer({
  evidence,
  onClose,
}: {
  evidence: (typeof workspace.evidence)[number];
  onClose: () => void;
}) {
  return (
    <Modal labelledBy="source-title" onClose={onClose} drawer>
      <div className="drawer-head">
        <div>
          <div className="eyebrow">Evidence source · {evidence.id}</div>
          <h2 id="source-title">{evidence.label}</h2>
        </div>
        <button
          className="close-button"
          type="button"
          aria-label="Close source drawer"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <div className="source-preview">
        <span>Approved synthetic source preview</span>
        <div className="sheet-preview" aria-label={evidence.source}>
          <strong>#</strong>
          <strong>Source</strong>
          <strong>Field</strong>
          <strong>{evidence.source.split(" · ")[2]}</strong>
          <span>{evidence.source.split(" · ")[1]?.replace("row ", "")}</span>
          <span>{evidence.source.split(" · ")[0]}</span>
          <span>{evidence.label}</span>
          <em>{evidence.original}</em>
        </div>
      </div>
      <dl className="settings-list">
        <div>
          <dt>Original value</dt>
          <dd>{evidence.original}</dd>
        </div>
        <div>
          <dt>Normalised value</dt>
          <dd>{evidence.normalised}</dd>
        </div>
        <div>
          <dt>Source location</dt>
          <dd>{evidence.source}</dd>
        </div>
        <div>
          <dt>Extraction</dt>
          <dd>{evidence.method}</dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>{evidence.confidence}</dd>
        </div>
        <div>
          <dt>Review status</dt>
          <dd>{evidence.status}</dd>
        </div>
      </dl>
      <p className="security-note">
        <strong>Synthetic evidence:</strong> no source file is loaded or exposed
        in this development-preview drawer.
      </p>
    </Modal>
  );
}

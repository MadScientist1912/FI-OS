"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  EvidenceDecision,
  EvidenceItemSummary,
  EvidenceReviewSummary,
  SourceLocation,
} from "@fio/contracts/evidence";
import { Modal } from "./modal";

type EvidenceDetail = {
  item: EvidenceItemSummary;
  reviews: EvidenceReviewSummary[];
};

async function responseData<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as {
    data?: T;
    error?: { message?: string; recovery_action?: string };
  };
  if (!response.ok || !payload.data) {
    throw new Error(
      [payload.error?.message, payload.error?.recovery_action]
        .filter(Boolean)
        .join(". ") || "The evidence request could not be completed",
    );
  }
  return payload.data;
}

function badgeClass(status: string) {
  if (["accepted", "corrected"].includes(status))
    return "badge badge-success";
  if (["unsupported", "rejected"].includes(status))
    return "badge badge-risk";
  return "badge badge-warning";
}

function sourceLocation(location: SourceLocation) {
  const labels: Record<string, string> = {
    sheet: "Sheet",
    row: "Row",
    column: "Column",
    page: "Page",
    bounding_box: "Bounding box",
    section: "Section",
  };
  const parts = Object.entries(location).map(([key, value]) =>
    `${labels[key] ?? key}: ${Array.isArray(value) ? value.join(", ") : value}`,
  );
  return parts.length > 0 ? parts.join(" · ") : "Location not supplied";
}

function confidenceLabel(confidence: number | null) {
  return confidence === null ? "Not scored" : `${Math.round(confidence * 100)}%`;
}

export function ManagedEvidenceReview({
  workspaceId,
  canReview,
}: {
  workspaceId: string;
  canReview: boolean;
}) {
  const [items, setItems] = useState<EvidenceItemSummary[]>([]);
  const [detail, setDetail] = useState<EvidenceDetail>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [decision, setDecision] = useState<EvidenceDecision>("accepted");
  const [correctedValue, setCorrectedValue] = useState("");
  const [rationale, setRationale] = useState("");

  const refresh = useCallback(async () => {
    const data = await responseData<{ items: EvidenceItemSummary[] }>(
      await fetch(`/api/v1/workspaces/${workspaceId}/evidence`, {
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
    setItems(data.items);
  }, [workspaceId]);

  useEffect(() => {
    refresh()
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error ? reason.message : "Evidence is unavailable",
        ),
      )
      .finally(() => setLoading(false));
  }, [refresh]);

  async function openItem(item: EvidenceItemSummary) {
    setBusy(true);
    setError(undefined);
    try {
      const result = await responseData<EvidenceDetail>(
        await fetch(
          `/api/v1/workspaces/${workspaceId}/evidence/${item.id}`,
          { credentials: "same-origin", cache: "no-store" },
        ),
      );
      setDetail(result);
      setDecision("accepted");
      setCorrectedValue(result.item.normalisedValue ?? "");
      setRationale("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Evidence is unavailable",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitReview() {
    if (!detail) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const result = await responseData<EvidenceDetail>(
        await fetch(
          `/api/v1/workspaces/${workspaceId}/evidence/${detail.item.id}/review`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: {
              "content-type": "application/json",
              "idempotency-key": crypto.randomUUID(),
            },
            body: JSON.stringify({
              decision,
              corrected_value:
                decision === "corrected" ? correctedValue : null,
              rationale,
              expected_version: detail.item.version,
            }),
          },
        ),
      );
      setDetail(result);
      setItems((current) =>
        current.map((item) =>
          item.id === result.item.id ? result.item : item,
        ),
      );
      setRationale("");
      setNotice(
        `${result.item.label} recorded as ${result.item.reviewStatus.replaceAll("_", " ")}.`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The review could not be recorded",
      );
    } finally {
      setBusy(false);
    }
  }

  const unreviewed = items.filter(
    (item) => item.reviewStatus === "unreviewed",
  ).length;

  return (
    <section className="card evidence-review-card">
      <div className="section-head">
        <div>
          <div className="eyebrow">Evidence review</div>
          <h2>Source-linked facts</h2>
        </div>
        <span className={unreviewed > 0 ? "badge badge-warning" : "badge badge-success"}>
          {unreviewed} awaiting review
        </span>
      </div>
      <p className="muted">
        Open a fact to inspect its original value, exact source location,
        extraction method and append-only review history.
      </p>
      {error && !detail && <div className="error-summary" role="alert">{error}</div>}
      {notice && !detail && <div className="success-summary" role="status">{notice}</div>}
      {loading ? (
        <div className="compact-empty"><strong>Loading evidence…</strong></div>
      ) : items.length === 0 ? (
        <div className="compact-empty">
          <strong>No evidence items</strong>
          <p>
            Source-linked facts will appear here after a controlled processor
            completes an uploaded file.
          </p>
        </div>
      ) : (
        <div className="evidence-list">
          {items.map((item) => (
            <article className="evidence-row" key={item.id}>
              <button
                className="evidence-button"
                type="button"
                disabled={busy}
                onClick={() => openItem(item)}
              >
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.id} · {item.sourceFileName} · {sourceLocation(item.sourceLocation)}</small>
                </span>
                <span className="money">
                  {item.normalisedValue ?? item.originalValue}
                  {item.currency ? ` ${item.currency}` : ""}
                </span>
                <span className={badgeClass(item.reviewStatus)}>
                  {item.reviewStatus.replaceAll("_", " ")}
                </span>
              </button>
            </article>
          ))}
        </div>
      )}

      {detail && (
        <Modal
          labelledBy="managed-evidence-title"
          onClose={() => setDetail(undefined)}
          drawer
        >
          <div className="drawer-head">
            <div>
              <div className="eyebrow">Evidence item · {detail.item.id}</div>
              <h2 id="managed-evidence-title">{detail.item.label}</h2>
            </div>
            <button
              className="close-button"
              type="button"
              aria-label="Close evidence detail"
              onClick={() => setDetail(undefined)}
            >
              ×
            </button>
          </div>
          {error && <div className="error-summary" role="alert">{error}</div>}
          {notice && <div className="success-summary" role="status">{notice}</div>}
          <div className="evidence-source-card">
            <span className={badgeClass(detail.item.reviewStatus)}>
              {detail.item.reviewStatus.replaceAll("_", " ")}
            </span>
            <strong>{detail.item.sourceFileName}</strong>
            <p>{sourceLocation(detail.item.sourceLocation)}</p>
          </div>
          <dl className="settings-list">
            <div><dt>Original value</dt><dd>{detail.item.originalValue}</dd></div>
            <div><dt>Normalised value</dt><dd>{detail.item.normalisedValue ?? "Not supplied"}</dd></div>
            <div><dt>Evidence type</dt><dd>{detail.item.evidenceType.replaceAll("_", " ")}</dd></div>
            <div><dt>Confidence</dt><dd>{confidenceLabel(detail.item.confidence)}</dd></div>
            <div><dt>Method</dt><dd>{detail.item.extractionMethod.replaceAll("_", " ")} · {detail.item.methodVersion}</dd></div>
            <div><dt>Version</dt><dd>{detail.item.version}</dd></div>
          </dl>

          {canReview ? (
            <div className="evidence-decision">
              <div className="eyebrow">Record human decision</div>
              <label>
                Decision
                <select
                  value={decision}
                  disabled={busy}
                  onChange={(event) => setDecision(event.target.value as EvidenceDecision)}
                >
                  <option value="accepted">Accept</option>
                  <option value="corrected">Correct</option>
                  <option value="unsupported">Mark unsupported</option>
                  <option value="rejected">Reject</option>
                </select>
              </label>
              {decision === "corrected" && (
                <label>
                  Corrected value
                  <input
                    value={correctedValue}
                    maxLength={500}
                    disabled={busy}
                    onChange={(event) => setCorrectedValue(event.target.value)}
                  />
                </label>
              )}
              <label>
                Reviewer rationale
                <textarea
                  value={rationale}
                  maxLength={1000}
                  disabled={busy}
                  placeholder="Explain the decision against the cited source"
                  onChange={(event) => setRationale(event.target.value)}
                />
              </label>
              <button
                className="button"
                type="button"
                disabled={
                  busy ||
                  rationale.trim().length < 5 ||
                  (decision === "corrected" && !correctedValue.trim())
                }
                onClick={submitReview}
              >
                {busy ? "Recording…" : "Record review decision"}
              </button>
            </div>
          ) : (
            <div className="security-note">
              <strong>Read-only access.</strong> A reviewer or workspace lead
              must record evidence decisions.
            </div>
          )}

          <div className="review-history">
            <div className="eyebrow">Append-only review history</div>
            {detail.reviews.length === 0 ? (
              <p className="muted">No reviewer decisions have been recorded.</p>
            ) : (
              detail.reviews.map((review) => (
                <article key={review.id}>
                  <span className={badgeClass(review.decision)}>{review.decision}</span>
                  <strong>{review.actorName}</strong>
                  <p>{review.rationale}</p>
                  <small>Version {review.evidenceVersion} · {new Date(review.occurredAt).toLocaleString()}</small>
                </article>
              ))
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}

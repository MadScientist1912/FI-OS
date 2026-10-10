"use client";

import { useEffect, useState } from "react";
import type { AuditEventSummary } from "@fio/contracts/evidence";

async function responseData<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as {
    data?: T;
    error?: { message?: string; recovery_action?: string };
  };
  if (!response.ok || !payload.data) {
    throw new Error(
      [payload.error?.message, payload.error?.recovery_action]
        .filter(Boolean)
        .join(". ") || "Workspace activity is unavailable",
    );
  }
  return payload.data;
}

export function WorkspaceAudit({ workspaceId }: { workspaceId: string }) {
  const [events, setEvents] = useState<AuditEventSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  useEffect(() => {
    fetch(`/api/v1/workspaces/${workspaceId}/audit-events`, {
        credentials: "same-origin",
        cache: "no-store",
      })
      .then(responseData<{ events: AuditEventSummary[]; nextCursor: string | null }>)
      .then((result) => { setEvents(result.events); setCursor(result.nextCursor); })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "Workspace activity is unavailable",
        ),
      )
      .finally(() => setLoading(false));
  }, [workspaceId]);

  async function loadMore() {
    setLoading(true); setError(undefined);
    try {
      const result = await responseData<{ events: AuditEventSummary[]; nextCursor: string | null }>(await fetch(`/api/v1/workspaces/${workspaceId}/audit-events?after=${encodeURIComponent(cursor ?? "")}`));
      setEvents((old) => [...old, ...result.events]); setCursor(result.nextCursor);
    } catch (reason) { setError((reason as Error).message); } finally { setLoading(false); }
  }
  return (
    <section className="card">
      <div className="section-head">
        <div>
          <div className="eyebrow">Audit history</div>
          <h2>Material workspace activity</h2>
        </div>
        <span className="badge">{events.length} event{events.length === 1 ? "" : "s"}</span>
      </div>
      <p className="muted">
        The register contains safe metadata only. Product actions append events;
        infrastructure administrators control database retention and recovery.
      </p>
      {error && <div className="error-summary" role="alert">{error}</div>}
      {loading ? (
        <div className="compact-empty"><strong>Loading activity…</strong></div>
      ) : events.length === 0 ? (
        <div className="compact-empty">
          <strong>No workspace activity recorded</strong>
          <p>Workspace, upload and evidence-review actions will appear here.</p>
        </div>
      ) : (
        <div className="audit-list">
          {events.map((event) => (
            <article key={event.id}>
              <span className="audit-dot" />
              <div>
                <strong>{event.action.replaceAll(".", " · ")}</strong>
                <p>{event.actorName} · {event.subjectType.replaceAll("_", " ")} {event.subjectId}</p>
              </div>
              <time>{new Date(event.occurredAt).toLocaleString()}</time>
            </article>
          ))}
        </div>
      )}
      {cursor && <button className="button button-secondary spaced" disabled={loading} onClick={() => void loadMore()}>Load earlier activity</button>}
    </section>
  );
}

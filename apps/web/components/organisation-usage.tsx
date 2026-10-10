"use client";
import { useEffect, useState } from "react";
type Amounts = {
  workspaces: number;
  uploadBytes: number;
  processingJobs: number;
  exports: number;
};
type Summary = {
  organisationName: string;
  limits: Amounts;
  used: Amounts;
  events: Array<{
    id: string;
    operation: string;
    occurredAt: string;
    amounts: Partial<Amounts>;
  }>;
};
const labels: Record<keyof Amounts, string> = {
  workspaces: "Workspaces",
  uploadBytes: "Upload bytes",
  processingJobs: "Processing jobs",
  exports: "Export versions",
};
const sample: Summary = {
  organisationName: "Synthetic pilot",
  used: { workspaces: 2, uploadBytes: 124000, processingJobs: 8, exports: 3 },
  limits: {
    workspaces: 25,
    uploadBytes: 524288000,
    processingJobs: 250,
    exports: 500,
  },
  events: [],
};
export function OrganisationUsage({
  demo,
  canManage,
}: {
  demo: boolean;
  canManage: boolean;
}) {
  const [data, setData] = useState<Summary | null>(demo ? sample : null);
  const [limits, setLimits] = useState<Amounts>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!demo) {
      const controller = new AbortController();
      void fetch("/api/v1/organisations/current/usage", {
        signal: controller.signal,
      })
        .then(async (r) => {
          const body = await r.json();
          if (!r.ok)
            throw new Error(body.error?.message ?? "Usage unavailable");
          setData(body.data);
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setError(e.message);
        });
      return () => controller.abort();
    }
  }, [demo]);
  async function save() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/organisations/current/usage", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(limits),
      });
      const body = await r.json();
      if (!r.ok)
        throw new Error(body.error?.message ?? "Limits could not be saved");
      setData((old) => (old ? { ...old, limits: body.data.limits } : old));
      setLimits(undefined);
      setMessage(
        "Pilot allowances updated and recorded in the organisation audit history.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card spaced">
      <div className="section-head">
        <div>
          <div className="eyebrow">
            {demo
              ? "Synthetic example"
              : (data?.organisationName ?? "Organisation")}
          </div>
          <h2>Pilot usage and allowances</h2>
        </div>
        <span className="badge">Pilot lifetime</span>
      </div>
      <p className="muted">
        Cumulative allowances cover created workspaces, reserved upload bytes,
        initial processing jobs and saved exports. Retries do not consume
        another allowance. These are operational limits; no payment is
        collected.
      </p>
      {error && (
        <p className="error-summary" role="alert">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!data ? (
        <p role="status">
          {error ? "Usage could not be loaded." : "Loading usage…"}
        </p>
      ) : (
        <>
          <div className="usage-grid">
            {(Object.keys(labels) as Array<keyof Amounts>).map((key) => (
              <article key={key}>
                <h3>{labels[key]}</h3>
                <strong>
                  {data.used[key].toLocaleString("en-GB")}{" "}
                  <span className="muted">
                    / {data.limits[key].toLocaleString("en-GB")}
                  </span>
                </strong>
                <meter
                  aria-label={`${labels[key]} used`}
                  min={0}
                  max={Math.max(1, data.limits[key])}
                  value={data.used[key]}
                />
                <small>
                  {Math.max(
                    0,
                    data.limits[key] - data.used[key],
                  ).toLocaleString("en-GB")}{" "}
                  remaining
                </small>
              </article>
            ))}
          </div>
          {canManage &&
            !demo &&
            (limits ? (
              <form
                className="usage-edit"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                {(Object.keys(labels) as Array<keyof Amounts>).map((key) => (
                  <label key={key}>
                    {labels[key]} allowance
                    <input
                      type="number"
                      min={data.used[key]}
                      max={1_000_000_000_000}
                      step="1"
                      required
                      value={limits[key]}
                      onChange={(e) =>
                        setLimits({ ...limits, [key]: Number(e.target.value) })
                      }
                    />
                  </label>
                ))}
                <div className="action-row">
                  <button className="button" disabled={busy}>
                    Save allowances
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setLimits(undefined)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                className="button button-secondary"
                onClick={() => setLimits(data.limits)}
              >
                Edit pilot allowances
              </button>
            ))}
          {data.events.length > 0 && (
            <details className="spaced">
              <summary>Recent usage entries</summary>
              <ul>
                {data.events.map((event) => (
                  <li key={event.id}>
                    {event.operation} ·{" "}
                    {new Date(event.occurredAt).toLocaleString("en-GB")} ·{" "}
                    {Object.entries(event.amounts)
                      .map(
                        ([key, value]) =>
                          `${labels[key as keyof Amounts]} +${value}`,
                      )
                      .join(", ")}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

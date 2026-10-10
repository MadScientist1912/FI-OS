"use client";

export default function ProductError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="card empty">
      <span className="empty-mark" aria-hidden="true">
        !
      </span>
      <div className="eyebrow">Safe error state</div>
      <h1>We could not load this view</h1>
      <p>
        No financial content has been exposed. Try the request again or return
        to the portfolio.
      </p>
      <div className="action-row">
        <button className="button" type="button" onClick={reset}>
          Try again
        </button>
        <a className="button button-secondary" href="/dashboard">
          Return to portfolio
        </a>
      </div>
    </section>
  );
}

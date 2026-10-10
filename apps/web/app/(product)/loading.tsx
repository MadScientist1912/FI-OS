export default function Loading() {
  return (
    <div className="skeleton-page" aria-label="Loading page">
      <div className="skeleton wide" />
      <div className="skeleton medium" />
      <div className="metrics">
        {[1, 2, 3, 4].map((item) => (
          <div className="card skeleton-card" key={item} />
        ))}
      </div>
      <div className="card skeleton-panel" />
    </div>
  );
}

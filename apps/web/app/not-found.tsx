import Link from "next/link";
export default function NotFound() {
  return (
    <section className="card">
      <h1>Resource unavailable</h1>
      <p>The requested page is unavailable.</p>
      <Link href="/dashboard">Return to portfolio</Link>
    </section>
  );
}

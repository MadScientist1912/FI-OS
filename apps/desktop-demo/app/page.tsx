import Link from "next/link";
export default function SampleHome() {
  return <main id="main" className="entry"><section className="auth-card"><div className="wordmark">FI<span>/OS</span></div><h1>Your sample workspace is ready</h1><p>Explore synthetic financial records, evidence review, Control, Assess and Investigate. No internet connection or subscription is needed.</p><Link className="button" href="/dashboard">Open sample portfolio →</Link></section></main>;
}

import Link from "next/link";
import { isDemoAuthAllowed } from "../modules/auth/firebase-config";

export const dynamic = "force-dynamic";

export default function EntryPage() {
  const demo = isDemoAuthAllowed();
  return (
    <main id="main" className="landing">
      <nav className="landing-nav">
        <span className="wordmark">
          FI<span>/OS</span>
        </span>
        <Link className="button button-quiet" href="/login">
          {demo ? "Open secure demo" : "Sign in"}
        </Link>
      </nav>
      <section className="hero">
        <div>
          <div className="eyebrow">
            Financial integrity review and evidence workflow
          </div>
          <h1>Move from scattered records to defensible decisions.</h1>
          <p>
            FI/OS connects financial assessment, transaction
            controls and investigation in one source-linked client workspace for
            UK accounting and advisory practices.
          </p>
          <div className="hero-actions">
            <Link className="button" href="/login">
              {demo ? "Enter synthetic pilot →" : "Sign in to your practice →"}
            </Link>
            <Link className="button button-quiet" href="/downloads">FI/OS Desktop</Link>
            <a className="text-link" href="#operating-model">
              See the operating model ↓
            </a>
          </div>
        </div>
        <aside className="hero-proof">
          <span className="eyebrow">A controlled review</span>
          <dl>
            <div>
              <dt>Evidence lineage</dt>
              <dd>Source cell to approved output</dd>
            </div>
            <div>
              <dt>Financial logic</dt>
              <dd>Deterministic and versioned</dd>
            </div>
            <div>
              <dt>Human authority</dt>
              <dd>Required for every final decision</dd>
            </div>
          </dl>
        </aside>
      </section>
      <section id="operating-model" className="landing-section">
        <div className="section-intro">
          <div className="eyebrow">One operating system</div>
          <h2>Three connected moments of judgement.</h2>
          <p>
            Upload evidence once. Reuse it through every review without breaking
            the audit trail.
          </p>
        </div>
        <div className="workflow-cards">
          <article>
            <span>01</span>
            <h3>Control</h3>
            <p>
              Reconcile records, explain exceptions and focus reviewers on what
              needs judgement.
            </p>
          </article>
          <article>
            <span>02</span>
            <h3>Assess</h3>
            <p>
              Review source-linked financial facts, ratios, inconsistencies and
              evidence gaps.
            </p>
          </article>
          <article>
            <span>03</span>
            <h3>Investigate</h3>
            <p>
              Carry a material exception into a timeline, evidence checklist and
              approved case pack.
            </p>
          </article>
        </div>
      </section>
      <section className="trust-strip">
        <strong>Built for controlled pilots.</strong>
        <span>Private evidence</span>
        <span>Tenant isolation</span>
        <span>Append-only decisions</span>
        <span>Capped usage</span>
        <span>AI drafts remain unapproved</span>
      </section>
    </main>
  );
}

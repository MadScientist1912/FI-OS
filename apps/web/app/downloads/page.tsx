import Link from "next/link";
import { requireCurrentIdentity } from "../../modules/auth/access";
import { isManagedAuthEnabled } from "../../modules/auth/firebase-config";
import { SubscriberActions } from "../../components/subscriber-actions";

export const dynamic = "force-dynamic";

export default async function DownloadsPage() {
  let identity;
  if (isManagedAuthEnabled()) {
    try { identity = await requireCurrentIdentity(); } catch { /* Public information remains readable before sign-in. */ }
  }
  const configured = Boolean(process.env.FIOS_COMMERCE_MODE === "test" &&
    process.env.FIOS_STRIPE_SECRET_KEY?.startsWith("sk_test_") && process.env.FIOS_STRIPE_PRICE_ID &&
    process.env.FIOS_LICENSE_PRIVATE_KEY_PATH && process.env.FIOS_STRIPE_WEBHOOK_SECRET && process.env.FIOS_PORTAL_ORIGIN);
  return (
    <main id="main" className="landing subscriber-page">
      <nav className="landing-nav"><Link className="wordmark" href="/">FI<span>/OS</span></Link><Link className="button button-quiet" href="/login">{identity ? "Your account" : "Sign in"}</Link></nav>
      <section className="subscriber-header">
        <p className="eyebrow">FI/OS DESKTOP</p><h1>A connected workspace.{" "}<br />A desktop for every colleague.</h1>
        <p>Subscribe through your firm, download FI/OS for Windows and activate each computer. Your team shares evidence, reviews and the audit trail through the secure online service.</p>
      </section>
      <section className="subscriber-grid" aria-label="Subscription and desktop download">
        <article className="subscriber-card"><p className="eyebrow">01 · SUBSCRIBE</p><h2>Your firm’s subscription</h2><p>One place for Control, Assess, Investigate and approved exports.</p><ul><li>Microsoft sign-in with two-factor authentication</li><li>Shared client workspaces and review permissions</li><li>Source-linked decisions and export history</li></ul><p className="subscriber-price">Pricing to be confirmed</p><p className="muted">Stripe test mode. Test checkout does not charge real money.</p><SubscriberActions configured={configured} signedIn={Boolean(identity)} admin={identity?.organisationRole === "admin"} /></article>
        <article className="subscriber-card"><p className="eyebrow">02 · DOWNLOAD & ACTIVATE</p><h2>FI/OS for Windows</h2><p>The Windows app runs on each user’s computer. An internet connection and your firm’s Microsoft account are required.</p><ol><li>Download after your subscription is confirmed.</li><li>Open FI/OS and copy the installation ID.</li><li>Generate a licence here and import it into the app.</li><li>Sign in to your firm with Microsoft and 2FA.</li></ol><div className="subscriber-notice"><strong>{configured ? "Subscription confirmation required" : "Desktop preview prepared"}</strong><p>{configured ? "Payment is checked on the server before each download and activation." : "The Windows preview is packaged for review. Customer downloads open after the payment account, secure service and signed release are configured."}</p></div></article>
      </section>
      <p className="subscriber-footnote">Licence renewal does not delete client records. Firm permissions still control access. The desktop app requires the online service; it is not an offline financial database.</p>
    </main>
  );
}

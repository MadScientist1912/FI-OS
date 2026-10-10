import Link from "next/link";
import { RolePreviewLogin } from "../../components/role-preview-login";
import { MicrosoftTwoFactorLogin } from "../../components/microsoft-two-factor-login";
import { SignOutButton } from "../../components/sign-out-button";
import {
  isDemoAuthAllowed,
  isManagedAuthEnabled,
} from "../../modules/auth/firebase-config";
import { requireCurrentPrincipal } from "../../modules/auth/access";

export const dynamic = "force-dynamic";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; returnTo?: string }>;
}) {
  const { reason, returnTo } = await searchParams;
  const managed = isManagedAuthEnabled();
  const principal = managed
    ? await requireCurrentPrincipal().catch(() => null)
    : null;
  const safeReturnTo =
    returnTo?.startsWith("/") &&
    !returnTo.startsWith("//") &&
    !returnTo.includes("\\")
      ? returnTo
      : "/dashboard";

  return (
    <main id="main" className="entry">
      <Link className="wordmark" href="/">
        FI<span>/OS</span>
      </Link>
      <section className="auth-card">
        {managed ? (
          <>
            <div className="eyebrow">Managed organisation access</div>
            <h1>
              {principal ? "Identity verified" : "Sign in to your practice"}
            </h1>
            <p className="muted">
              Microsoft verifies your identity, Microsoft Authenticator supplies
              the required second factor, and FI/OS checks your
              live Firestore membership on every request.
            </p>
            {reason === "access" && (
              <p className="error-summary" role="alert">
                Your identity does not have an active organisation membership.
                Ask an administrator to restore access.
              </p>
            )}
            {principal ? (
              <div className="form-stack">
                <span className="security-note">
                  Signed in as{" "}
                  {principal.email || principal.displayName}
                </span>
                <Link className="button" href="/dashboard">
                  Continue to portfolio →
                </Link>
                <SignOutButton />
              </div>
            ) : (
              <MicrosoftTwoFactorLogin returnTo={safeReturnTo} />
            )}
            <p className="security-note spaced">
              The browser never receives Firestore credentials. A valid
              Microsoft account still cannot open the product unless the
              second factor, local user and organisation membership are active.
            </p>
          </>
        ) : isDemoAuthAllowed() ? (
          <RolePreviewLogin />
        ) : (
          <>
            <div className="eyebrow">Configuration required</div>
            <h1>Managed access is not configured</h1>
            <p className="error-summary" role="alert">
              Set the Firebase project, Admin credentials and public web-app
              environment variables before this environment can accept sign-ins.
            </p>
          </>
        )}
      </section>
    </main>
  );
}

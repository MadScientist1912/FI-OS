import { AppShell } from "../../components/app-shell";
import { isManagedAuthEnabled } from "../../modules/auth/firebase-config";
import { requireCurrentPrincipal } from "../../modules/auth/access";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isManagedAuthEnabled()) return <AppShell>{children}</AppShell>;

  let principal;
  try {
    principal = await requireCurrentPrincipal();
  } catch {
    redirect("/login?reason=access");
  }
  return (
    <AppShell
      identity={{
        displayName: principal.displayName,
        organisationName: principal.organisationName,
        role: principal.organisationRole,
      }}
    >
      {children}
    </AppShell>
  );
}

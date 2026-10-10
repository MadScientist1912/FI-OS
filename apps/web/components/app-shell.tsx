"use client";
import Link from "next/link";
import { roles } from "../modules/demo-data";
import { PreviewRoleProvider, usePreviewRole } from "./preview-role";
import { SignOutButton } from "./sign-out-button";
export type ManagedShellIdentity = {
  displayName: string;
  organisationName: string;
  role: (typeof roles)[number]["value"];
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function Shell({
  children,
  identity,
}: {
  children: React.ReactNode;
  identity?: ManagedShellIdentity;
}) {
  const { role, setRole, mode } = usePreviewRole(),
    profile = roles.find((item) => item.value === role)!;
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard">
          FI<span>/OS</span>
          <small>EVIDENCE TO DECISION</small>
        </Link>
        <nav aria-label="Global navigation">
          <Link href="/dashboard">Portfolio</Link>
          <Link href="/workspaces">Clients</Link>
          <Link href={identity ? "/workspaces" : "/workspaces/wsp_demo_001/exports"}>Reports</Link>
          <Link href={identity ? "/workspaces" : "/workspaces/wsp_demo_001/audit"}>Activity</Link>
          <Link href="/administration">Administration</Link>
        </nav>
        <div className="sidebar-user">
          <span className="avatar" aria-hidden="true">
            {identity
              ? initials(identity.displayName)
              : role === "lead"
                ? "DS"
                : role === "admin"
                  ? "AH"
                  : role === "reviewer"
                    ? "ME"
                    : "OR"}
          </span>
          <span>
            <strong>{identity?.displayName ?? profile.label}</strong>
            <small>{identity ? profile.label : "Role preview"}</small>
          </span>
          {identity ? <SignOutButton compact /> : <Link href="/login">Change view</Link>}
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <span>
            <strong>
              {identity?.organisationName ?? "Example Advisory LLP"}
            </strong>{" "}
            <span className="muted">
              / {identity ? "Managed identity" : "Synthetic practice"}
            </span>
          </span>
          {mode === "demo" ? (
            <label className="role-select">
              View as{" "}
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as typeof role)}
              >
                {roles.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="badge badge-success">● {profile.label}</span>
          )}
        </header>
        <main id="main" className="content">
          {children}
          <footer>
            {identity
              ? "Microsoft 2FA · Firebase tenant records · Server-controlled evidence access"
              : "Development preview · Synthetic data · Files remain in this browser"}
          </footer>
        </main>
      </div>
    </div>
  );
}
export function AppShell({
  children,
  identity,
}: {
  children: React.ReactNode;
  identity?: ManagedShellIdentity;
}) {
  return (
    <PreviewRoleProvider
      initialRole={identity?.role}
      mode={identity ? "managed" : "demo"}
    >
      <Shell identity={identity}>{children}</Shell>
    </PreviewRoleProvider>
  );
}

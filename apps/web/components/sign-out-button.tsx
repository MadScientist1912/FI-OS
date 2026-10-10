"use client";

export function SignOutButton({ compact = false }: { compact?: boolean }) {
  async function signOut() {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    window.location.assign("/login");
  }
  return (
    <button
      className={compact ? "sidebar-signout" : "button button-secondary"}
      type="button"
      onClick={signOut}
    >
      Sign out
    </button>
  );
}

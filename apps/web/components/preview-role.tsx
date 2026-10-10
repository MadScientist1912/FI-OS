"use client";
import { createContext, useContext, useEffect, useState } from "react";
import type { PreviewRole } from "../modules/demo-data";
const RoleContext = createContext<{
  role: PreviewRole;
  setRole: (role: PreviewRole) => void;
  mode: "demo" | "managed";
}>({ role: "lead", setRole: () => undefined, mode: "demo" });
export function PreviewRoleProvider({
  children,
  initialRole = "lead",
  mode = "demo",
}: {
  children: React.ReactNode;
  initialRole?: PreviewRole;
  mode?: "demo" | "managed";
}) {
  const [role, setRole] = useState<PreviewRole>(initialRole);
  useEffect(() => {
    if (mode === "managed") return;
    const stored = window.sessionStorage.getItem("fio-preview-role");
    if (stored && ["admin", "lead", "reviewer", "auditor"].includes(stored))
      setRole(stored as PreviewRole);
  }, [mode]);
  function update(next: PreviewRole) {
    if (mode === "managed") return;
    setRole(next);
    window.sessionStorage.setItem("fio-preview-role", next);
  }
  return (
    <RoleContext.Provider value={{ role, setRole: update, mode }}>
      {children}
    </RoleContext.Provider>
  );
}
export function usePreviewRole() {
  return useContext(RoleContext);
}

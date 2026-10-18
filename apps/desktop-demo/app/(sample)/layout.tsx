import type { ReactNode } from "react";
import { AppShell } from "../../../web/components/app-shell";
export default function SampleLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

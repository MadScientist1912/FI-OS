import type { ReactNode } from "react";
import "../../web/app/globals.css";
import "./demo.css";

export const metadata = { title: "FI/OS — Offline sample workspace" };
export default function DemoLayout({ children }: { children: ReactNode }) {
  return <html lang="en-GB" data-scroll-behavior="smooth"><body>
    <div className="offline-demo-banner" role="status"><strong>OFFLINE SAMPLE WORKSPACE</strong><span>Synthetic records · No sign-in or subscription · Changes reset when you close the app</span></div>
    <a className="skip" href="#main">Skip to content</a>{children}
  </body></html>;
}

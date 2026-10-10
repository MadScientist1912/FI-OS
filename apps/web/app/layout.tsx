import type { Metadata } from "next";
import { PRODUCT_NAME } from "../modules/product";
import "./globals.css";
export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description:
    "Evidence, controls and human-approved financial decisions in one workspace.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" data-scroll-behavior="smooth">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}

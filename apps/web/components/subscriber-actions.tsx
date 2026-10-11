"use client";
import { useState } from "react";

export function SubscriberActions({ configured, signedIn, admin }: { configured: boolean; signedIn: boolean; admin: boolean }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [installationId, setInstallationId] = useState("");
  async function action(name: "checkout" | "billing" | "download" | "activate") {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/commerce/${name}`, { method: name === "download" ? "GET" : "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        ...(name === "activate" ? { body: JSON.stringify({ installationId: installationId.trim() }) } : {}) });
      if (!response.ok) throw new Error("Check your subscription and sign-in, then try again. The service or release may still be pending.");
      if (name === "checkout" || name === "billing") {
        const result = await response.json();
        const url = new URL(result.data.url);
        if (url.protocol !== "https:" || !["checkout.stripe.com", "billing.stripe.com"].includes(url.hostname)) throw new Error("Checkout could not be opened.");
        window.location.assign(url.href);
      } else {
        const blob = await response.blob(), url = URL.createObjectURL(blob), anchor = document.createElement("a");
        anchor.href = url; anchor.download = name === "activate" ? "FIOS.fios-license" : "FIOS-Windows.zip";
        anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage(name === "activate" ? "Licence downloaded. Import it in your FI/OS desktop app." : "Download started. Extract the archive and open FIOS.exe.");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  const available = configured && signedIn && !busy;
  return <div className="subscriber-actions">
    <button className="button" disabled={!available || !admin} onClick={() => action("checkout")}>Subscribe in test mode</button>
    <button className="button button-quiet" disabled={!available || !admin} onClick={() => action("billing")}>Manage subscription</button>
    <button className="button button-quiet" disabled={!available} onClick={() => action("download")}>Download FI/OS for Windows</button>
    <label htmlFor="desktop-installation">Desktop installation ID</label><input id="desktop-installation" value={installationId} onChange={(event) => setInstallationId(event.target.value)} placeholder="Copy from your desktop app" disabled={!available} />
    <button className="button button-quiet" disabled={!available || !/^[a-f0-9-]{36}$/.test(installationId.trim())} onClick={() => action("activate")}>Generate activation licence</button>
    <p role="status">{message || (!configured ? "Subscription sales are not enabled yet." : !signedIn ? "Sign in with Microsoft to manage your firm’s subscription." : !admin ? "Your administrator manages payment. Subscribed colleagues can download and activate." : "A confirmed subscription is required for download and activation.")}</p>
  </div>;
}

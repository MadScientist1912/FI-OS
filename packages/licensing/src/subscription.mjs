import { createHmac, timingSafeEqual } from "node:crypto";

export class SubscriptionError extends Error {
  constructor(code, status = 403) {
    super("FI/OS subscription access is unavailable");
    this.code = code;
    this.status = status;
  }
}

export function verifyStripeWebhook(rawBody, signatureHeader, secret, now = Math.floor(Date.now() / 1000)) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length > 1024 * 1024 || typeof signatureHeader !== "string" || signatureHeader.length > 4096 || !secret?.startsWith("whsec_")) throw new SubscriptionError("WEBHOOK_INVALID", 400);
  const entries = signatureHeader.split(",").map((part) => part.trim().split("="));
  const timestamps = entries.filter(([name]) => name === "t");
  if (timestamps.length !== 1 || !/^\d{10}$/.test(timestamps[0][1] ?? "")) throw new SubscriptionError("WEBHOOK_INVALID", 400);
  const timestamp = Number(timestamps[0][1]);
  if (Math.abs(now - timestamp) > 300) throw new SubscriptionError("WEBHOOK_EXPIRED", 400);
  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest();
  const matches = entries.filter(([name, value]) => name === "v1" && /^[a-f0-9]{64}$/.test(value ?? ""))
    .some(([, value]) => timingSafeEqual(expected, Buffer.from(value, "hex")));
  if (!matches) throw new SubscriptionError("WEBHOOK_INVALID", 400);
  try {
    const event = JSON.parse(rawBody.toString("utf8"));
    if (!/^evt_[A-Za-z0-9]+$/.test(event.id ?? "") || event.livemode !== false || typeof event.type !== "string" || !event.data?.object) throw new Error("Invalid event");
    return event;
  } catch { throw new SubscriptionError("WEBHOOK_INVALID", 400); }
}

// Always evaluate a freshly retrieved Stripe subscription, not a success URL or
// webhook payload. This makes duplicate/out-of-order notifications harmless.
export function paidEntitlement(subscription, { organisationId, customerId, priceId, now = Math.floor(Date.now() / 1000) }) {
  const invoice = subscription?.latest_invoice;
  const items = subscription?.items?.data;
  if (subscription?.livemode !== false || subscription.status !== "active" || subscription.pause_collection ||
      subscription.metadata?.fios_organisation_id !== organisationId || subscription.customer !== customerId ||
      !/^sub_[A-Za-z0-9]+$/.test(subscription.id ?? "") || !/^price_[A-Za-z0-9]+$/.test(priceId ?? "") ||
      !Array.isArray(items) || items.length !== 1 || items[0].price?.id !== priceId || items[0].quantity !== 1 ||
      invoice?.status !== "paid" || invoice.paid !== true || invoice.customer !== customerId || invoice.livemode !== false) throw new SubscriptionError("SUBSCRIPTION_REQUIRED");
  const paidUntil = items[0].current_period_end ?? subscription.current_period_end;
  if (!Number.isSafeInteger(paidUntil) || paidUntil <= now) throw new SubscriptionError("SUBSCRIPTION_EXPIRED");
  return { organisationId, subscriptionId: subscription.id, paidUntil };
}

export function checkoutIdentity(principal) {
  if (!principal || principal.organisationRole !== "admin" || !/^[A-Za-z0-9_-]{3,128}$/.test(principal.organisationId ?? "")) throw new SubscriptionError("ADMINISTRATOR_REQUIRED");
  return principal.organisationId;
}

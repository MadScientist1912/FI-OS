import { createHash } from "node:crypto";
import { SubscriptionError } from "../../packages/licensing/src/subscription.mjs";

export function createStripeProvider({ secretKey, priceId, portalOrigin, fetcher = fetch }) {
  if (!/^sk_test_[A-Za-z0-9]+$/.test(secretKey ?? "") || !/^price_[A-Za-z0-9]+$/.test(priceId ?? "") || !/^https:\/\/[a-z0-9.-]+$/.test(portalOrigin ?? "")) throw new SubscriptionError("BILLING_NOT_CONFIGURED", 503);
  async function request(method, endpoint, params = {}, idempotencyKey) {
    const url = new URL(`https://api.stripe.com/v1/${endpoint}`);
    const form = new URLSearchParams(params);
    if (method === "GET") url.search = form.toString();
    const response = await fetcher(url.href, { method, redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { authorization: `Bearer ${secretKey}`, ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}) },
      ...(method === "POST" ? { body: form.toString() } : {}) });
    if (!response.ok) throw new SubscriptionError("PAYMENT_PROVIDER_UNAVAILABLE", 502);
    return response.json();
  }
  function providerId(value, prefix) {
    const pattern = prefix === "cs" ? /^cs_(?:test_|live_)?[A-Za-z0-9]+$/ : new RegExp(`^${prefix}_[A-Za-z0-9]+$`);
    if (!pattern.test(value ?? "")) throw new SubscriptionError("BILLING_REFERENCE_INVALID");
    return value;
  }
  return {
    createCustomer: (organisationId, email) => request("POST", "customers", { email, "metadata[fios_organisation_id]": organisationId }, `fios-customer-${createHash("sha256").update(organisationId).digest("hex")}`),
    subscription: (id) => request("GET", `subscriptions/${providerId(id, "sub")}`, { "expand[]": "latest_invoice" }),
    checkoutSession: (id) => request("GET", `checkout/sessions/${providerId(id, "cs")}`),
    createCheckout: (organisationId, customerId, requestId) => request("POST", "checkout/sessions", {
      mode: "subscription", customer: providerId(customerId, "cus"), client_reference_id: organisationId,
      "line_items[0][price]": priceId, "line_items[0][quantity]": "1",
      "subscription_data[metadata][fios_organisation_id]": organisationId,
      success_url: `${portalOrigin}/downloads?checkout=returned`, cancel_url: `${portalOrigin}/downloads?checkout=cancelled`,
    }, `fios-checkout-${createHash("sha256").update(`${organisationId}:${requestId}`).digest("hex")}`),
    billingPortal: (customerId) => request("POST", "billing_portal/sessions", { customer: providerId(customerId, "cus"), return_url: `${portalOrigin}/downloads` }),
  };
}

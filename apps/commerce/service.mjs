import { randomUUID } from "node:crypto";
import { issueLicense, MAX_LEASE_SECONDS } from "../../packages/licensing/src/license.mjs";
import { checkoutIdentity, paidEntitlement, SubscriptionError, verifyStripeWebhook } from "../../packages/licensing/src/subscription.mjs";

// Dependency injection is used for generated-data tests. The runnable server
// supplies Firebase identity/storage and Stripe; it has no demo identity path.
export function createCommerceService({ provider, store, signingKey, keyId, priceId, webhookSecret, now = () => Math.floor(Date.now() / 1000) }) {
  async function entitlement(principal) {
    const account = await store.account(principal.organisationId);
    if (!account?.customerId || !account.subscriptionId) throw new SubscriptionError("SUBSCRIPTION_REQUIRED");
    const subscription = await provider.subscription(account.subscriptionId);
    return paidEntitlement(subscription, { organisationId: principal.organisationId, customerId: account.customerId, priceId, now: now() });
  }
  return {
    entitlement,
    async checkout(principal, requestId) {
      const organisationId = checkoutIdentity(principal);
      if (!/^[A-Za-z0-9_-]{16,100}$/.test(requestId ?? "")) throw new SubscriptionError("IDEMPOTENCY_KEY_REQUIRED", 400);
      await store.beginCheckout(organisationId, requestId);
      try {
      let account = await store.account(organisationId);
      if (account?.subscriptionId) {
        const existing = await provider.subscription(account.subscriptionId);
        if (!["canceled", "incomplete_expired"].includes(existing.status)) throw new SubscriptionError("SUBSCRIPTION_EXISTS", 409);
      }
      if (account?.checkoutSessionId) {
        const previous = await provider.checkoutSession(account.checkoutSessionId);
        if (previous.livemode !== false || previous.customer !== account.customerId || previous.client_reference_id !== organisationId) throw new SubscriptionError("CHECKOUT_INVALID", 409);
        if (previous.status === "open") {
          if (!/^https:\/\/checkout\.stripe\.com\//.test(previous.url ?? "")) throw new SubscriptionError("CHECKOUT_INVALID", 409);
          return { url: previous.url, mode: "test" };
        }
        if (previous.status === "complete" && previous.subscription && previous.subscription !== account.subscriptionId) throw new SubscriptionError("SUBSCRIPTION_CONFIRMATION_PENDING", 409);
      }
      if (!account?.customerId) {
        const customer = await provider.createCustomer(organisationId, principal.email);
        if (customer.livemode !== false) throw new SubscriptionError("TEST_MODE_REQUIRED", 503);
        await store.bindCustomer(organisationId, customer.id);
        account = await store.account(organisationId);
      }
      const session = await provider.createCheckout(organisationId, account.customerId, requestId);
      if (session.livemode !== false || !/^https:\/\/checkout\.stripe\.com\//.test(session.url ?? "")) throw new SubscriptionError("TEST_MODE_REQUIRED", 503);
      await store.expectCheckout(organisationId, session.id);
      return { url: session.url, mode: "test" };
      } finally { await store.endCheckout(organisationId, requestId); }
    },
    async activate(principal, installationId) {
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(installationId ?? "")) throw new SubscriptionError("INSTALLATION_INVALID", 400);
      const paid = await entitlement(principal);
      const issuedAt = now();
      const claims = { version: 1, audience: "fios-installation", product: "FI/OS", licenseId: `lic_${randomUUID()}`,
        organisationId: principal.organisationId, installationId, issuedAt, expiresAt: Math.min(paid.paidUntil, issuedAt + MAX_LEASE_SECONDS) };
      const token = issueLicense(claims, { keyId, privateKey: signingKey, now: issuedAt });
      await store.activation(principal, claims);
      return { token, expiresAt: claims.expiresAt };
    },
    async billingPortal(principal) {
      checkoutIdentity(principal);
      const account = await store.account(principal.organisationId);
      if (!account?.customerId) throw new SubscriptionError("SUBSCRIPTION_REQUIRED");
      const portal = await provider.billingPortal(account.customerId);
      if (!/^https:\/\/billing\.stripe\.com\//.test(portal.url ?? "")) throw new SubscriptionError("PAYMENT_PROVIDER_UNAVAILABLE", 502);
      return { url: portal.url };
    },
    async webhook(rawBody, signature) {
      const event = verifyStripeWebhook(rawBody, signature, webhookSecret, now());
      // Binding comes only from the expected server-created Checkout Session.
      // Subscription notifications never overwrite that binding with older IDs.
      if (event.type === "checkout.session.completed") {
        const session = await provider.checkoutSession(event.data.object.id);
        const org = session.client_reference_id;
        if (!/^[A-Za-z0-9_-]{3,128}$/.test(org ?? "") || session.livemode !== false || session.mode !== "subscription") throw new SubscriptionError("CHECKOUT_INVALID", 400);
        const subscription = await provider.subscription(session.subscription);
        if (subscription.metadata?.fios_organisation_id !== org || subscription.customer !== session.customer || subscription.livemode !== false) throw new SubscriptionError("CHECKOUT_INVALID", 400);
        await store.bindSubscription(org, session.id, session.customer, subscription.id);
      }
      // Subsequent entitlement decisions re-fetch Stripe, including invoice
      // failures, cancellation, pause, renewal and notifications arriving late.
      await store.recordEvent(event.id, event.type);
      return { received: true, mode: "test" };
    },
  };
}

import assert from "node:assert/strict";
import test from "node:test";
import { createHmac, generateKeyPairSync } from "node:crypto";
import { issueLicense, verifyLicense, MAX_LEASE_SECONDS } from "../../packages/licensing/src/license.mjs";
import { paidEntitlement, verifyStripeWebhook } from "../../packages/licensing/src/subscription.mjs";
import { createCommerceService } from "../../apps/commerce/service.mjs";
import { createStripeProvider } from "../../apps/commerce/stripe-provider.mjs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { trustedNavigation, leaseHeaders, validateConfig } = require("../../apps/desktop/policy.cjs");
const now = 1780000000;
const keyPair = generateKeyPairSync("ed25519");
const privateKey = keyPair.privateKey.export({ type: "pkcs8", format: "pem" });
const publicKey = keyPair.publicKey.export({ type: "spki", format: "pem" });
const claims = { version: 1, audience: "fios-installation", product: "FI/OS", licenseId: "lic_test", organisationId: "org_test",
  installationId: "11111111-2222-3333-4444-555555555555", issuedAt: now, expiresAt: now + 86400 };
const signing = { keyId: "test-key", privateKey, now };
const verification = { publicKeys: { "test-key": publicKey }, organisationId: "org_test", installationId: claims.installationId, now };
const token = issueLicense(claims, signing);

test("signed licence activates only its organisation and installation", () => {
  assert.deepEqual(verifyLicense(token, verification), claims);
  for (const changes of [{ organisationId: "org_other" }, { installationId: "99999999-2222-3333-4444-555555555555" }]) {
    assert.throws(() => verifyLicense(token, { ...verification, ...changes }), { code: "LICENSE_SCOPE_MISMATCH" });
  }
});
test("expiry is enforced at the exact boundary", () => {
  assert.throws(() => verifyLicense(token, { ...verification, now: claims.expiresAt }), { code: "LICENSE_EXPIRED" });
  assert.equal(verifyLicense(token, { ...verification, now: claims.expiresAt - 1 }).expiresAt, claims.expiresAt);
});
test("tampering with expiry or signature cannot activate", () => {
  const parts = token.split(".");
  parts[2] = Buffer.from(JSON.stringify({ ...claims, expiresAt: now + MAX_LEASE_SECONDS })).toString("base64url");
  assert.throws(() => verifyLicense(parts.join("."), verification), { code: "LICENSE_INVALID" });
  assert.throws(() => verifyLicense(`${token.slice(0, -4)}abcd`, verification), { code: "LICENSE_INVALID" });
});
test("unknown key, wrong algorithm, excessive lease and future issue are rejected", () => {
  assert.throws(() => verifyLicense(token, { ...verification, publicKeys: {} }), { code: "LICENSE_INVALID" });
  for (const changes of [{ expiresAt: now + MAX_LEASE_SECONDS + 1 }, { issuedAt: now + 121 }, { audience: "download" }, { version: 2 }, { extra: true }]) {
    assert.throws(() => issueLicense({ ...claims, ...changes }, signing), { code: "LICENSE_INVALID" });
  }
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
  assert.throws(() => issueLicense(claims, { ...signing, privateKey: rsa }), { code: "LICENSE_INVALID" });
});
test("oversized and malformed tokens fail with safe errors", () => {
  for (const candidate of ["x".repeat(9000), "", "fios1.test-key.@@@@.x", "secret-do-not-reflect"]) {
    assert.throws(() => verifyLicense(candidate, verification), (error) => error.code === "LICENSE_INVALID" && (!candidate || !error.message.includes(candidate)));
  }
});

function activeSubscription(changes = {}) {
  return { id: "sub_fixture", livemode: false, status: "active", customer: "cus_fixture", metadata: { fios_organisation_id: "org_test" },
    latest_invoice: { id: "in_fixture", status: "paid", paid: true, customer: "cus_fixture", livemode: false },
    items: { data: [{ quantity: 1, price: { id: "price_fixture" }, current_period_end: now + 30 * 86400 }] }, ...changes };
}
const entitlementOptions = { organisationId: "org_test", customerId: "cus_fixture", priceId: "price_fixture", now };
test("confirmed current paid subscription grants access; scheduled cancellation retains the paid period", () => {
  assert.equal(paidEntitlement(activeSubscription(), entitlementOptions).paidUntil, now + 30 * 86400);
  assert.equal(paidEntitlement(activeSubscription({ cancel_at_period_end: true }), entitlementOptions).subscriptionId, "sub_fixture");
});
for (const status of ["incomplete", "incomplete_expired", "past_due", "unpaid", "canceled", "paused", "trialing"]) {
  test(`${status} cannot grant a paid download`, () => assert.throws(() => paidEntitlement(activeSubscription({ status }), entitlementOptions)));
}
test("unpaid invoice, other customer/firm/price, live mode, paused collection and elapsed period fail closed", () => {
  for (const changes of [
    { latest_invoice: { status: "open", paid: false } }, { latest_invoice: "in_not_expanded" }, { customer: "cus_other" },
    { metadata: { fios_organisation_id: "org_other" } }, { livemode: true }, { pause_collection: { behavior: "void" } },
    { items: { data: [{ quantity: 1, price: { id: "price_other" }, current_period_end: now + 1 }] } },
    { items: { data: [{ quantity: 1, price: { id: "price_fixture" }, current_period_end: now }] } },
    { items: { data: [{ quantity: 2, price: { id: "price_fixture" }, current_period_end: now + 1 }] } },
  ]) assert.throws(() => paidEntitlement(activeSubscription(changes), entitlementOptions));
});

const secret = "whsec_generated_fixture_only";
function signedEvent(object, timestamp = now) {
  const body = Buffer.from(JSON.stringify(object));
  const signature = createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest("hex");
  return { body, header: `t=${timestamp},v1=${signature}` };
}
const event = { id: "evt_fixture", livemode: false, type: "invoice.paid", data: { object: { id: "in_fixture" } } };
test("raw Stripe webhook is authenticated before JSON processing", () => {
  const signed = signedEvent(event);
  assert.deepEqual(verifyStripeWebhook(signed.body, signed.header, secret, now), event);
  assert.throws(() => verifyStripeWebhook(Buffer.from(`${signed.body} `), signed.header, secret, now), { code: "WEBHOOK_INVALID" });
  assert.throws(() => verifyStripeWebhook(signed.body, signed.header, "whsec_other", now), { code: "WEBHOOK_INVALID" });
});
test("stale/future replay, duplicate timestamps, huge body and live events are rejected", () => {
  for (const offset of [-301, 301]) {
    const signed = signedEvent(event, now + offset);
    assert.throws(() => verifyStripeWebhook(signed.body, signed.header, secret, now), { code: "WEBHOOK_EXPIRED" });
  }
  const signed = signedEvent(event);
  assert.throws(() => verifyStripeWebhook(signed.body, `${signed.header},t=${now}`, secret, now));
  assert.throws(() => verifyStripeWebhook(Buffer.alloc(1024 * 1024 + 1), signed.header, secret, now));
  const live = signedEvent({ ...event, livemode: true });
  assert.throws(() => verifyStripeWebhook(live.body, live.header, secret, now));
});
function serviceFixture() {
  let current = activeSubscription();
  const events = new Set(), accounts = new Map([["org_test", { customerId: "cus_fixture", subscriptionId: "sub_fixture", checkoutSessionId: "cs_expected" }]]);
  let activations = 0;
  const locks = new Set();
  const provider = { subscription: async () => current,
    checkoutSession: async (id) => ({ id, client_reference_id: "org_test", customer: "cus_fixture", subscription: "sub_fixture", status: "expired", mode: "subscription", livemode: false }),
    createCheckout: async () => ({ id: "cs_created", url: "https://checkout.stripe.com/c/test", livemode: false }),
    createCustomer: async () => ({ id: "cus_fixture", livemode: false }) };
  const store = { account: async (org) => accounts.get(org),
    beginCheckout: async (org) => { if (locks.has(org)) throw Object.assign(new Error("Checkout pending"), { code: "CHECKOUT_IN_PROGRESS" }); locks.add(org); },
    endCheckout: async (org) => { locks.delete(org); },
    bindCustomer: async (org, customerId) => accounts.set(org, { customerId }),
    expectCheckout: async (org, id) => { accounts.get(org).checkoutSessionId = id; },
    bindSubscription: async (org, sessionId, customer, subscriptionId) => {
      const account = accounts.get(org);
      if (account?.checkoutSessionId === sessionId && account.customerId === customer) account.subscriptionId = subscriptionId;
    }, recordEvent: async (id) => events.add(id), activation: async () => { activations++; } };
  const service = createCommerceService({ provider, store, signingKey: privateKey, keyId: "test-key", priceId: "price_fixture", webhookSecret: secret, now: () => now });
  return { service, provider, accounts, events, setCurrent: (value) => { current = value; }, activations: () => activations };
}
const admin = { userId: "usr_admin", organisationId: "org_test", organisationRole: "admin", email: "generated@example.invalid" };
test("paid activation issues a bounded device lease and records a safe activation", async () => {
  const fixture = serviceFixture();
  const result = await fixture.service.activate(admin, claims.installationId);
  assert.equal(verifyLicense(result.token, verification).expiresAt, now + MAX_LEASE_SECONDS);
  assert.equal(fixture.activations(), 1);
  fixture.setCurrent(activeSubscription({ items: { data: [{ quantity: 1, price: { id: "price_fixture" }, current_period_end: now + 60 }] } }));
  assert.equal((await fixture.service.activate(admin, claims.installationId)).expiresAt, now + 60);
});
test("an unpaid or other-firm activation is denied and no lease is recorded", async () => {
  const fixture = serviceFixture(); fixture.setCurrent(activeSubscription({ status: "past_due" }));
  await assert.rejects(fixture.service.activate(admin, claims.installationId));
  await assert.rejects(fixture.service.activate({ ...admin, organisationId: "org_other" }, claims.installationId));
  assert.equal(fixture.activations(), 0);
});
test("billing checkout is administrator-only and prevents duplicate active subscriptions", async () => {
  const fixture = serviceFixture();
  await assert.rejects(fixture.service.checkout({ ...admin, organisationRole: "reviewer" }, "generated-idempotency-key"), { code: "ADMINISTRATOR_REQUIRED" });
  await assert.rejects(fixture.service.checkout(admin, "generated-idempotency-key"), { code: "SUBSCRIPTION_EXISTS" });
  fixture.setCurrent(activeSubscription({ status: "canceled" }));
  assert.equal((await fixture.service.checkout(admin, "generated-idempotency-key")).mode, "test");
});
test("concurrent checkout requests create one provider session and reuse an open checkout", async () => {
  const fixture = serviceFixture(); fixture.setCurrent(activeSubscription({ status: "canceled" }));
  let created = 0;
  fixture.provider.createCheckout = async () => { created++; return { id: "cs_created", url: "https://checkout.stripe.com/c/test", livemode: false }; };
  const results = await Promise.allSettled([
    fixture.service.checkout(admin, "generated-idempotency-one"), fixture.service.checkout(admin, "generated-idempotency-two"),
  ]);
  assert.equal(results.filter((value) => value.status === "fulfilled").length, 1); assert.equal(created, 1);
  fixture.provider.checkoutSession = async (id) => ({ id, client_reference_id: "org_test", customer: "cus_fixture", status: "open", livemode: false, url: "https://checkout.stripe.com/c/test" });
  assert.equal((await fixture.service.checkout(admin, "generated-idempotency-three")).url, "https://checkout.stripe.com/c/test");
  assert.equal(created, 1);
});
test("failed-payment subscriptions must be recovered instead of starting a second recurring charge", async () => {
  const fixture = serviceFixture();
  for (const status of ["past_due", "unpaid", "paused", "incomplete", "trialing"]) {
    fixture.setCurrent(activeSubscription({ status }));
    await assert.rejects(fixture.service.checkout(admin, "generated-idempotency-key"), { code: "SUBSCRIPTION_EXISTS" });
  }
});
test("duplicate and out-of-order payment notifications never grant access from the event itself", async () => {
  const fixture = serviceFixture();
  const paid = signedEvent(event); await fixture.service.webhook(paid.body, paid.header); await fixture.service.webhook(paid.body, paid.header);
  assert.equal(fixture.events.size, 1);
  fixture.setCurrent(activeSubscription({ status: "canceled" }));
  await fixture.service.webhook(paid.body, paid.header);
  await assert.rejects(fixture.service.entitlement(admin));
  assert.equal(fixture.activations(), 0);
});
test("old checkout completion cannot replace the expected subscription binding", async () => {
  const fixture = serviceFixture();
  const old = signedEvent({ ...event, type: "checkout.session.completed", data: { object: { id: "cs_old" } } });
  fixture.accounts.get("org_test").subscriptionId = "sub_new";
  await fixture.service.webhook(old.body, old.header);
  assert.equal(fixture.accounts.get("org_test").subscriptionId, "sub_new");
});
test("Stripe adapter rejects live credentials and injects server-owned price and firm identifiers", async () => {
  assert.throws(() => createStripeProvider({ secretKey: "sk_live_fixture", priceId: "price_fixture", portalOrigin: "https://fios.example" }));
  let captured;
  const provider = createStripeProvider({ secretKey: "sk_test_fixture", priceId: "price_fixture", portalOrigin: "https://fios.example",
    fetcher: async (url, init) => { captured = { url, init }; return Response.json({ id: "cs_fixture" }); } });
  await provider.createCheckout("org_test", "cus_fixture", "generated-idempotency-key");
  const form = new URLSearchParams(captured.init.body);
  assert.equal(form.get("mode"), "subscription"); assert.equal(form.get("line_items[0][price]"), "price_fixture");
  assert.equal(form.get("client_reference_id"), "org_test");
  assert.ok(!form.get("success_url").includes("paid=true"));
  await provider.checkoutSession("cs_test_generated123");
  assert.equal(captured.url, "https://api.stripe.com/v1/checkout/sessions/cs_test_generated123");
  assert.throws(() => provider.checkoutSession("cs_test_../../private"));
});
test("desktop navigation and licence headers stay on approved HTTPS origins", () => {
  const config = { product: "FI/OS", appUrl: "https://app.fios.example", portalUrl: "https://portal.fios.example", firebaseAuthOrigin: "https://fios.firebaseapp.com", licensePublicKeys: { "test-key": publicKey } };
  assert.equal(validateConfig(config), true);
  assert.equal(trustedNavigation("https://app.fios.example/dashboard", config), true);
  for (const url of ["https://app.fios.example.evil.com", "http://app.fios.example", "file:///C:/Windows", "javascript:alert(1)", "https://login.microsoftonline.com", "https://portal.fios.example"]) {
    assert.deepEqual(leaseHeaders(url, config, token, claims.installationId), {});
    assert.equal(trustedNavigation(url, config), false);
  }
  assert.equal(trustedNavigation("https://login.microsoftonline.com/tenant/oauth2", config, true), true);
  assert.equal(leaseHeaders("https://app.fios.example/api/v1/workspaces", config, token, claims.installationId)["x-fios-license"], token);
  assert.equal(validateConfig({ ...config, appUrl: "http://127.0.0.1:3108" }), false);
});

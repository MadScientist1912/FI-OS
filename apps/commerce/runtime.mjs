import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { readFile } from "node:fs/promises";
import { createStripeProvider } from "./stripe-provider.mjs";
import { createCommerceService } from "./service.mjs";
import { SubscriptionError } from "../../packages/licensing/src/subscription.mjs";

let runtime;
export async function commerceRuntime() {
  if (runtime) return runtime;
  if (process.env.FIOS_COMMERCE_MODE !== "test" || !process.env.FIREBASE_PROJECT_ID ||
      !process.env.FIOS_LICENSE_PRIVATE_KEY_PATH || !process.env.FIOS_LICENSE_KEY_ID ||
      !process.env.FIOS_STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")) throw new SubscriptionError("BILLING_NOT_CONFIGURED", 503);
  const origin = new URL(process.env.FIOS_PORTAL_ORIGIN);
  if (origin.protocol !== "https:" || origin.pathname !== "/" || origin.username || origin.password || origin.search || origin.hash) throw new SubscriptionError("BILLING_NOT_CONFIGURED", 503);
  const provider = createStripeProvider({ secretKey: process.env.FIOS_STRIPE_SECRET_KEY, priceId: process.env.FIOS_STRIPE_PRICE_ID, portalOrigin: origin.origin });
  const credential = process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
    ? cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n") }) : applicationDefault();
  const firebaseApp = getApps().find((item) => item.name === "fios-commerce") ?? initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID, credential }, "fios-commerce");
  const db = getFirestore(firebaseApp);
  const accountRef = (org) => db.collection("purchaseAccounts").doc(org);
  const store = {
    async account(org) { return (await accountRef(org).get()).data(); },
    async beginCheckout(org, requestId) {
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(accountRef(org));
        if ((snapshot.data()?.checkoutPendingUntil ?? 0) > Date.now()) throw new SubscriptionError("CHECKOUT_IN_PROGRESS", 409);
        transaction.set(accountRef(org), { checkoutRequestId: requestId, checkoutPendingUntil: Date.now() + 60000 }, { merge: true });
      });
    },
    async endCheckout(org, requestId) {
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(accountRef(org));
        if (snapshot.data()?.checkoutRequestId === requestId) transaction.update(accountRef(org), { checkoutPendingUntil: 0 });
      });
    },
    async bindCustomer(org, customerId) {
      if (!/^cus_[A-Za-z0-9]+$/.test(customerId ?? "")) throw new SubscriptionError("BILLING_REFERENCE_INVALID");
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(accountRef(org));
        if (snapshot.data()?.customerId && snapshot.data().customerId !== customerId) throw new SubscriptionError("BILLING_BINDING_CONFLICT", 409);
        transaction.set(accountRef(org), { organisationId: org, customerId }, { merge: true });
      });
    },
    async expectCheckout(org, checkoutSessionId) { await accountRef(org).set({ checkoutSessionId }, { merge: true }); },
    async bindSubscription(org, sessionId, customerId, subscriptionId) {
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(accountRef(org));
        const account = snapshot.data();
        if (account?.checkoutSessionId !== sessionId || account.customerId !== customerId) return;
        transaction.update(accountRef(org), { subscriptionId });
      });
    },
    async activation(principal, claims) {
      await db.collection("licenseActivations").doc(claims.licenseId).create({ organisationId: principal.organisationId,
        actorUserId: principal.userId, installationId: claims.installationId, issuedAt: claims.issuedAt, expiresAt: claims.expiresAt });
    },
    async recordEvent(eventId, type) {
      await db.collection("billingEvents").doc(eventId).create({ type, mode: "test", receivedAt: new Date().toISOString() })
        .catch((error) => { if (error.code !== 6 && error.code !== "already-exists") throw error; });
    },
  };
  const signingKey = await readFile(/* turbopackIgnore: true */ process.env.FIOS_LICENSE_PRIVATE_KEY_PATH, "utf8");
  const service = createCommerceService({ provider, store, signingKey, keyId: process.env.FIOS_LICENSE_KEY_ID,
    priceId: process.env.FIOS_STRIPE_PRICE_ID, webhookSecret: process.env.FIOS_STRIPE_WEBHOOK_SECRET });
  async function authenticate(request) {
    const cookie = request.headers.get("cookie")?.split(";").map((value) => value.trim()).find((value) => value.startsWith("fio_session="))?.slice("fio_session=".length);
    if (!cookie || cookie.length > 20000) throw new SubscriptionError("AUTHENTICATION_REQUIRED", 401);
    let token;
    try { token = await getAuth(firebaseApp).verifySessionCookie(cookie, true); }
    catch { throw new SubscriptionError("AUTHENTICATION_REQUIRED", 401); }
    if (token.firebase.sign_in_provider !== "microsoft.com" || token.firebase.sign_in_second_factor !== "totp") throw new SubscriptionError("AUTHENTICATION_REQUIRED", 401);
    const user = (await db.collection("users").doc(token.uid).get()).data();
    const org = user?.primaryOrganisationId;
    if (user?.status !== "active" || !/^[A-Za-z0-9_-]{3,128}$/.test(org ?? "")) throw new SubscriptionError("MEMBERSHIP_REQUIRED");
    const [memberSnapshot, orgSnapshot] = await Promise.all([
      db.collection("memberships").doc(`${org}_${token.uid}`).get(), db.collection("organisations").doc(org).get(),
    ]);
    const member = memberSnapshot.data();
    if (member?.status !== "active" || member.organisationId !== org || member.userId !== token.uid ||
        !["admin", "lead", "reviewer", "auditor"].includes(member.role) || orgSnapshot.data()?.status !== "active") throw new SubscriptionError("MEMBERSHIP_REQUIRED");
    return { userId: token.uid, email: token.email, organisationId: org, organisationRole: member.role };
  }
  runtime = { service, authenticate, releaseManifestPath: process.env.FIOS_RELEASE_MANIFEST_PATH };
  return runtime;
}

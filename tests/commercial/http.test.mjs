import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { handleCommerceRequest } from "../../apps/commerce/http.mjs";
import { SubscriptionError } from "../../packages/licensing/src/subscription.mjs";

function fixture(changes = {}) {
  let entitlementChecks = 0;
  return { runtime: { authenticate: async (request) => {
    if (request.headers.get("cookie") !== "fixture=verified") throw new SubscriptionError("AUTHENTICATION_REQUIRED", 401);
    return { userId: "usr_generated", organisationId: "org_generated", organisationRole: "admin" };
  }, service: { entitlement: async () => { entitlementChecks++; return { paidUntil: 9999999999 }; },
    activate: async () => ({ token: "generated-license-fixture" }), checkout: async () => ({ url: "https://checkout.stripe.com/fixture" }) }, ...changes }, checks: () => entitlementChecks };
}
function request(action, { method = "GET", headers = {}, body } = {}) {
  return new Request(`https://fios.example/api/commerce/${action}`, { method, headers: { cookie: "fixture=verified", origin: "https://fios.example", ...headers }, ...(body !== undefined ? { body } : {}) });
}
test("anonymous download and activation require verified identity", async () => {
  const { runtime } = fixture();
  for (const [action, method] of [["download", "GET"], ["activate", "POST"]]) {
    const response = await handleCommerceRequest(request(action, { method, headers: { cookie: "" }, body: method === "POST" ? '{}' : undefined }), action, async () => runtime);
    assert.equal(response.status, 401);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
});
test("CSRF, method mismatch and unknown routes are denied before provider access", async () => {
  const unreachable = () => { throw new Error("Provider must not be called"); };
  assert.equal((await handleCommerceRequest(request("checkout", { method: "POST", headers: { origin: "https://evil.example" } }), "checkout", unreachable)).status, 403);
  assert.equal((await handleCommerceRequest(request("checkout"), "checkout", unreachable)).status, 405);
  assert.equal((await handleCommerceRequest(request("private-key"), "private-key", unreachable)).status, 404);
});
test("checkout return parameters and client-supplied paid status do not unlock download", async () => {
  const { runtime } = fixture({ service: { entitlement: async () => { throw new SubscriptionError("SUBSCRIPTION_REQUIRED"); } } });
  const response = await handleCommerceRequest(new Request("https://fios.example/api/commerce/download?paid=true&session_id=cs_fake", { headers: { cookie: "fixture=verified" } }), "download", async () => runtime);
  assert.equal(response.status, 403);
});
test("activation rejects oversized body, invalid JSON and extra paid fields", async () => {
  const { runtime } = fixture();
  for (const [body, status] of [["x".repeat(9000), 413], ["{", 400], ["null", 400], ['{"installationId":"test","paid":true}', 400]]) {
    assert.equal((await handleCommerceRequest(request("activate", { method: "POST", body }), "activate", async () => runtime)).status, status);
  }
});
test("licence download is private with a fixed safe filename", async () => {
  const { runtime } = fixture();
  const response = await handleCommerceRequest(request("activate", { method: "POST", body: '{"installationId":"11111111-2222-3333-4444-555555555555"}' }), "activate", async () => runtime);
  assert.equal(response.status, 200); assert.equal(await response.text(), "generated-license-fixture");
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="FIOS.fios-license"');
});
test("payment-provider failures expose no secret or credential details", async () => {
  const response = await handleCommerceRequest(request("download"), "download", async () => { throw new Error("sk_test_secret_fixture_do_not_reflect"); });
  assert.equal(response.status, 503); assert.ok(!(await response.text()).includes("sk_test_"));
});
test("only a paid request can stream the private verified customer artifact", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "fios-commercial-"));
  const bytes = Buffer.from("generated-download-fixture-not-real-client-data");
  const manifestPath = path.join(folder, "release.json");
  const manifest = { product: "FI/OS", channel: "stable", windowsSigningVerified: true, file: "FIOS-fixture.zip", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  await writeFile(path.join(folder, manifest.file), bytes); await writeFile(manifestPath, JSON.stringify(manifest));
  const value = fixture({ releaseManifestPath: manifestPath });
  const response = await handleCommerceRequest(request("download"), "download", async () => value.runtime);
  assert.equal(response.status, 200); assert.equal(value.checks(), 1); assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  await writeFile(manifestPath, JSON.stringify({ ...manifest, channel: "preview", windowsSigningVerified: false }));
  assert.equal((await handleCommerceRequest(request("download"), "download", async () => value.runtime)).status, 503);
  await writeFile(manifestPath, JSON.stringify({ ...manifest, file: "../FIOS-fixture.zip" }));
  assert.equal((await handleCommerceRequest(request("download"), "download", async () => value.runtime)).status, 503);
  await writeFile(manifestPath, JSON.stringify({ ...manifest, sha256: "0".repeat(64) }));
  assert.equal((await handleCommerceRequest(request("download"), "download", async () => value.runtime)).status, 503);
});

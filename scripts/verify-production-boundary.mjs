import assert from "node:assert/strict";

// Local compiled-server check only. This does not establish hosted readiness.
const base = new URL(
  process.env.FIO_PRODUCTION_SMOKE_URL ?? "http://127.0.0.1:3109",
);
assert.equal(
  base.hostname,
  "127.0.0.1",
  "Use an explicit loopback production server",
);
const health = await fetch(new URL("/api/v1/health", base));
assert.equal(health.status, 200);
assert.equal(health.headers.get("x-content-type-options"), "nosniff");
assert.equal(health.headers.get("x-frame-options"), "DENY");
const state = (await health.json()).data;
assert.equal(state.readiness, "not_configured");
assert.equal(state.product, "FI/OS");
assert.equal(state.managed_journey_smoke_test, "required");
const live = await fetch(new URL("/api/v1/health/live", base));
assert.equal(live.status, 200);
assert.equal((await live.json()).data.check, "process_liveness");
const denied = await fetch(
  new URL("/api/v1/workspaces/wsp_demo_001/exports", base),
);
assert.equal(denied.status, 401);
assert.match(denied.headers.get("cache-control"), /private.*no-store/);
const crossSite = await fetch(new URL("/api/v1/auth/session", base), {
  method: "POST",
  headers: {
    Origin: "https://foreign.example.invalid",
    "Content-Type": "application/json",
  },
  body: "{}",
});
assert.equal(crossSite.status, 403);
const login = await fetch(new URL("/login", base));
assert.equal(login.status, 200);
assert.ok(
  (await login.text()).includes("Managed access is not configured"),
  "Unconfigured managed login must remain blocked",
);
const landing = await fetch(base);
const landingHtml = await landing.text();
assert.ok(landingHtml.includes("Sign in to your practice"));
assert.ok(!landingHtml.includes("Enter synthetic pilot"));
const protectedPage = await fetch(new URL("/dashboard", base), { redirect: "manual" });
assert.ok([307, 308].includes(protectedPage.status));
assert.ok(protectedPage.headers.get("location")?.includes("/login"));
const blockedDownload = await fetch(new URL("/api/commerce/download?paid=true", base));
assert.equal(blockedDownload.status, 503);
assert.equal((await blockedDownload.json()).error.code, "BILLING_NOT_CONFIGURED");
assert.match(blockedDownload.headers.get("cache-control"), /private.*no-store/);
const subscribers = await fetch(new URL("/downloads", base));
assert.equal(subscribers.status, 200);
assert.ok((await subscribers.text()).includes("Subscription sales are not enabled yet"));
console.log(
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      productionServer: true,
      managedAccessConfigured: false,
      passed: [
        "health 200 and unconfigured readiness",
        "nosniff and frame-denial headers",
        "export 401 with private no-store",
        "foreign-origin session 403",
        "unconfigured login page 200",
        "FI/OS branding and process liveness",
        "production landing hides synthetic entry",
        "protected dashboard redirects to managed login",
        "unconfigured commercial download stays blocked despite paid query",
        "subscriber page reports sales are disabled",
      ],
      hostedCredentialedJourney: "not tested",
    },
    null,
    2,
  ),
);

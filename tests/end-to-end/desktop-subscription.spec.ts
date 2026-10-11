import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("desktop download centre explains the journey and keeps unconfigured sales disabled", async ({ page }) => {
  await page.goto("/downloads");
  await expect(page.getByRole("heading", { name: "FI/OS for Windows" })).toBeVisible();
  await expect(page.getByText("Pricing to be confirmed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Subscribe in test mode" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Download FI/OS for Windows" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Generate activation licence" })).toBeDisabled();
  await expect(page.getByText(/not an offline financial database/)).toBeVisible();
  const issues = await new AxeBuilder({ page }).analyze();
  expect(issues.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});
test("unconfigured commercial API rejects requests without pretending a payment succeeded", async ({ request }) => {
  const entitlement = await request.get("/api/commerce/entitlement");
  expect(entitlement.status()).toBe(503);
  expect((await entitlement.json()).error.code).toBe("BILLING_NOT_CONFIGURED");
  const download = await request.get("/api/commerce/download?paid=true");
  expect(download.status()).toBe(503);
  expect(download.headers()["cache-control"]).toContain("no-store");
  const crossSite = await request.post("/api/commerce/checkout", { headers: { origin: "https://untrusted.example" } });
  expect(crossSite.status()).toBe(403);
});

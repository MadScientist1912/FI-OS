import { expect, test } from "@playwright/test";

test("Phase 4 Control resources authenticate before looking up identifiers", async ({ request }) => {
  const paths = [
    "/api/v1/workspaces/wsp_guessed/control",
    "/api/v1/workspaces/wsp_guessed/control/exports/cexp_guessed",
  ];
  for (const path of paths) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(401);
    expect((await response.json()).error.code).toBe("AUTHENTICATION_REQUIRED");
  }
  for (const path of [
    "/api/v1/workspaces/wsp_guessed/processing-jobs/job_guessed/process",
    "/api/v1/workspaces/wsp_guessed/control/matches/mat_guessed/decision",
    "/api/v1/workspaces/wsp_guessed/control/exceptions/exc_guessed/action",
    "/api/v1/workspaces/wsp_guessed/control/exports",
  ]) {
    const response = await request.post(path, {
      headers: { "idempotency-key": "phase4_control_test_01" },
      data: {},
    });
    expect(response.status(), path).toBe(401);
    const payload = await response.json();
    expect(payload.error.code).toBe("AUTHENTICATION_REQUIRED");
    expect(JSON.stringify(payload)).not.toMatch(/stack|sql|DATABASE_URL|storage_key/i);
  }
});

test("Phase 4 mutations reject a foreign browser origin", async ({ request }) => {
  const response = await request.post(
    "/api/v1/workspaces/wsp_guessed/control/exports",
    { headers: { Origin: "https://attacker.example" }, data: {} },
  );
  expect(response.status()).toBe(403);
  expect((await response.json()).error.code).toBe("ACCESS_DENIED");
});

test("Control remains reachable in the synthetic preview", async ({ page }) => {
  await page.goto("/workspaces/wsp_demo_001/control");
  await expect(page.getByRole("heading", { name: "Explainable matches and exceptions" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Application error");
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow).toBe(false);
});

test("the exception panel keeps its content inset and details grouped", async ({ page }, testInfo) => {
  await page.goto("/workspaces/wsp_demo_001/control");
  const panel = page.locator(".control-exception-panel");
  const heading = panel.getByRole("heading", { name: "Supplier bank-detail change" });
  await expect(heading).toBeVisible();
  const panelBox = await panel.boundingBox();
  const headingBox = await heading.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(headingBox).not.toBeNull();
  expect(headingBox!.x - panelBox!.x).toBeGreaterThanOrEqual(16);
  await expect(panel.locator(".settings-list > div")).toHaveCount(4);
  await expect(panel.getByRole("link", { name: "Open linked case" })).toBeVisible();
  await panel.screenshot({ path: testInfo.outputPath("exception-panel.png") });
});

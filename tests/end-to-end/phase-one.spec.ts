import { expect, test } from "@playwright/test";

test("landing communicates the integrated operating model", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Move from scattered records to defensible decisions.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Control" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assess" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Investigate" }),
  ).toBeVisible();
});

test("role choice changes the product shell", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("radio", { name: /Read-only Auditor/ }).check();
  await page.getByRole("button", { name: /Enter product preview/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByLabel("View as")).toHaveValue("auditor");
  await expect(
    page.getByRole("link", { name: "Create client workspace" }),
  ).toHaveCount(0);
  await expect(page.getByText("View approved records only")).toBeVisible();
});

test("workspace exposes all navigation and source lineage", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_001/evidence");
  for (const name of [
    "Overview",
    "Evidence",
    "Control",
    "Assess",
    "Investigate",
    "Exports",
    "Audit",
    "Settings",
  ]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: /Bank transaction/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Bank transaction" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("dialog", { name: "Bank transaction" })
      .getByText("Bank · row 42 · Amount", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close source drawer" }).click();
  await expect(
    page.getByRole("dialog", { name: "Bank transaction" }),
  ).toBeHidden();
});

test("review action uses a confirmation dialog without claiming persistence", async ({
  page,
}) => {
  await page.addInitScript(() =>
    window.sessionStorage.setItem("fio-preview-role", "lead"),
  );
  await page.goto("/workspaces/wsp_demo_001/control");
  await page.getByRole("button", { name: "Accept proposal" }).click();
  const dialog = page.getByRole("dialog", { name: "Accept this exact match?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/No record is written/)).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm preview action" }).click();
  await expect(
    page.getByRole("button", { name: /Recorded in preview/ }).first(),
  ).toBeVisible();
});

test("empty workspace offers safe Phase 3 intake without invented files", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_002/evidence");
  await expect(
    page.getByRole("heading", { name: "Upload source evidence" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Validate selected file" }),
  ).toBeDisabled();
  await expect(page.getByText("No files registered")).toBeVisible();
});

test("mobile workspace does not overflow the viewport", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
  await page.goto("/workspaces/wsp_demo_001/overview");
  const sizes = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.client + 1);
  await expect(
    page.getByRole("heading", { name: "Synthetic Trading Ltd" }),
  ).toBeVisible();
});

test("liveness response carries baseline browser protections", async ({
  request,
}) => {
  const response = await request.get("/api/v1/health");
  expect(response.ok()).toBeTruthy();
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["x-frame-options"]).toBe("DENY");
});

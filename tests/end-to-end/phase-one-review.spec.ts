import { expect, test } from "@playwright/test";

const routes = [
  "/",
  "/login",
  "/dashboard",
  "/workspaces",
  "/workspaces/new",
  "/administration",
  ...[
    "overview",
    "evidence",
    "control",
    "assess",
    "investigate",
    "exports",
    "audit",
    "settings",
  ].map((tab) => `/workspaces/wsp_demo_001/${tab}`),
];

test("every Phase 1 page renders without browser errors or viewport overflow", async ({
  page,
}, testInfo) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const route of routes) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("#main")).toHaveCount(1);
    const size = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(size.scroll, `Overflow at ${route}`).toBeLessThanOrEqual(
      size.width + 1,
    );
    await page.screenshot({
      path: testInfo.outputPath(
        `${route === "/" ? "landing" : route.replaceAll("/", "-")}.png`,
      ),
      fullPage: true,
    });
  }
  expect(errors).toEqual([]);
});

test("each workspace tab navigates to its own content", async ({ page }) => {
  await page.goto("/workspaces/wsp_demo_001/overview");
  for (const [name, heading] of [
    ["Evidence", "Source-linked financial facts"],
    ["Control", "Explainable matches and exceptions"],
    ["Assess", "Financial credibility review"],
    ["Investigate", "Supplier bank details changed before payment"],
    ["Exports", "Controlled, versioned outputs"],
    ["Audit", "Safe activity metadata"],
    ["Settings", "Engagement controls"],
  ]) {
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/${name!.toLowerCase()}$`));
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
  }
});

test("workspace form validates, allows cancellation, and confirms only a preview", async ({
  page,
}) => {
  await page.goto("/workspaces/new");
  await page.getByRole("button", { name: "Review workspace" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Client name").fill("Synthetic QA Ltd");
  await page.getByLabel("Internal reference").fill("QA 003");
  await page.getByLabel("Reporting period end").fill("2026-03-31");
  await page.getByRole("button", { name: "Review workspace" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Internal reference").fill("QA-003");
  await page.getByRole("button", { name: "Review workspace" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Client name")).toHaveValue("Synthetic QA Ltd");
  await page.getByRole("button", { name: "Review workspace" }).click();
  await page
    .getByRole("button", { name: "Confirm preview", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Workspace proposal prepared" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Client name")).toHaveValue("");
});

test("reviewer and admin controls follow the selected role across reloads", async ({
  page,
}) => {
  await page.goto("/administration");
  await page.getByLabel("View as").selectOption("admin");
  await expect(
    page.getByRole("button", { name: "Review access" }).first(),
  ).toBeEnabled();
  await page.getByLabel("View as").selectOption("reviewer");
  await expect(
    page.getByRole("button", { name: "Review access" }).first(),
  ).toBeDisabled();
  await page.reload();
  await expect(page.getByLabel("View as")).toHaveValue("reviewer");
  await page.goto("/workspaces/new");
  await expect(
    page.getByRole("heading", { name: "Workspace creation is unavailable" }),
  ).toBeVisible();
  await page.goto("/workspaces/wsp_demo_001/control");
  await expect(
    page.getByRole("button", { name: "Accept proposal" }),
  ).toBeEnabled();
  await page.getByLabel("View as").selectOption("auditor");
  await expect(
    page.getByRole("button", { name: "Accept proposal" }),
  ).toBeDisabled();
});

test("review modal receives keyboard focus, contains focus and restores it on Escape", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_001/control");
  const trigger = page.getByRole("button", { name: "Accept proposal" });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox")).toBeFocused();
  await dialog.getByRole("button", { name: "Confirm preview action" }).focus();
  await page.keyboard.press("Tab");
  expect(
    await dialog.evaluate((element) =>
      element.contains(document.activeElement),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("source drawer supports keyboard close and uses the selected source row", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_001/evidence");
  for (const [label, row] of [
    ["Ledger transaction", "88"],
    ["Revenue", "12"],
    ["Net profit", "28"],
  ]) {
    const trigger = page.getByRole("button", { name: new RegExp(`^${label}`) });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: label });
    await expect(
      dialog.locator(".sheet-preview").getByText(row!, { exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});

test("unknown workspace and tab have the same safe recovery page", async ({
  page,
}) => {
  for (const route of [
    "/workspaces/missing/overview",
    "/workspaces/wsp_demo_001/missing",
  ]) {
    await page.goto(route);
    await expect(
      page.getByRole("heading", { name: "Resource unavailable" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Return to portfolio" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
});

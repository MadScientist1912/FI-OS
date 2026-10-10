import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("export centre downloads a labelled synthetic sample and contains long checksums", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_001/exports");
  await expect(
    page.getByRole("heading", { name: "Controlled, versioned outputs" }),
  ).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download synthetic sample" }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe("synthetic-export-example.json");
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const body = JSON.parse(Buffer.concat(chunks).toString());
  expect(body.demonstrationOnly).toBe(true);
  expect(body.sources[0].evidenceId).toBe("EV-201");
  await expect(
    page.getByRole("status").filter({ hasText: "SHA-256" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
});

test("administration displays clearly identified pilot quotas without offering demo plan mutations", async ({
  page,
}) => {
  await page.goto("/administration");
  await expect(
    page.getByRole("heading", { name: "Pilot usage and allowances" }),
  ).toBeVisible();
  await expect(
    page.getByText("Synthetic example", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("meter")).toHaveCount(4);
  await expect(
    page.getByRole("button", { name: "Edit pilot allowances" }),
  ).toHaveCount(0);
});

for (const path of [
  "exports",
  "audit",
  "assess",
  "investigate",
  "control",
  "evidence",
  "settings",
  "overview",
]) {
  test(`WCAG A/AA automated checks and layout: ${path}`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/workspaces/wsp_demo_001/${path}`);
    await expect(
      page.getByRole("heading", { name: "Synthetic Trading Ltd" }),
    ).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    ).toEqual([]);
    expect(errors).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth + 1,
      ),
    ).toBe(true);
    if (["exports", "assess", "investigate"].includes(path))
      await page.screenshot({
        path: `.local/screenshots/final-${path}-${testInfo.project.name}.png`,
        fullPage: true,
      });
  });
}

test("final phase endpoints deny unauthenticated access and cross-site mutation", async ({
  request,
}) => {
  for (const url of [
    "/api/v1/organisations/current/usage",
    "/api/v1/workspaces/guessed/exports",
    "/api/v1/workspaces/guessed/exports/guessed",
    "/api/v1/workspaces/guessed/audit-events?after=guessed",
  ]) {
    const response = await request.get(url);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
  }
  const forbidden = await request.post("/api/v1/workspaces/guessed/exports", {
    headers: { origin: "https://untrusted.invalid" },
    data: { kind: "control" },
  });
  expect(forbidden.status()).toBe(403);
});

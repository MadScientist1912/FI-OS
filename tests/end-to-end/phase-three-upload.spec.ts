import { expect, test } from "@playwright/test";

test("evidence intake validates a synthetic CSV without transmitting preview bytes", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_001/evidence");
  await expect(
    page.getByRole("heading", { name: "Upload source evidence" }),
  ).toBeVisible();
  await expect(page.getByText(/file bytes are not transmitted or persisted/i)).toBeVisible();
  await page.getByLabel("Source file").setInputFiles({
    name: "synthetic-control.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("date,amount,reference\n2026-03-01,100.00,SYN-1\n"),
  });
  await expect(page.getByText("synthetic-control.csv", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Validate selected file" }).click();
  await expect(page.getByText(/Local validation complete/)).toBeVisible();
  await expect(page.getByText("awaiting upload", { exact: true })).toBeVisible();
});

test("evidence intake gives a safe recovery message for unsupported files", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_001/evidence");
  await page.getByLabel("Source file").setInputFiles({
    name: "unsafe.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("synthetic executable marker"),
  });
  await page.getByRole("button", { name: "Validate selected file" }).click();
  await expect(page.locator(".error-summary[role='alert']")).toContainText(
    "Choose a CSV, XLSX or PDF",
  );
});

test("needs-input jobs expose recovery and can return to the preview queue", async ({
  page,
}) => {
  await page.goto("/workspaces/wsp_demo_001/evidence");
  await expect(page.getByText("REQUIRED_COLUMN_UNMAPPED")).toBeVisible();
  await expect(page.getByText("Map transaction reference and resubmit")).toBeVisible();
  await page.getByRole("button", { name: "Return to queue" }).click();
  await expect(page.getByText("Preview job returned to the waiting queue.")).toBeVisible();
  await expect(page.getByText("waiting", { exact: true })).toBeVisible();
});

test("auditors can inspect upload history but cannot submit files", async ({ page }) => {
  await page.goto("/workspaces/wsp_demo_001/evidence");
  await page.getByLabel("View as").selectOption("auditor");
  await expect(page.getByLabel("Source file")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Validate selected file" })).toBeDisabled();
  await expect(page.getByText("synthetic_bank_march.csv").first()).toBeVisible();
});

test("Phase 3 resource APIs authenticate before resolving guessed identifiers", async ({
  request,
}) => {
  for (const [method, path, options] of [
    ["get", "/api/v1/workspaces/wsp_guessed", {}],
    ["get", "/api/v1/workspaces/wsp_guessed/files", {}],
    ["get", "/api/v1/workspaces/wsp_guessed/evidence", {}],
    ["get", "/api/v1/workspaces/wsp_guessed/evidence/evi_guessed", {}],
    ["get", "/api/v1/workspaces/wsp_guessed/audit-events", {}],
    [
      "post",
      "/api/v1/workspaces/wsp_guessed/files/upload-request",
      {
        headers: { "idempotency-key": "phase3_upload_0001" },
        data: {
          evidence_type: "bank_transactions",
          file_name: "synthetic.csv",
          mime_type: "text/csv",
          size_bytes: 10,
          checksum_sha256: "a".repeat(64),
        },
      },
    ],
    [
      "put",
      "/api/v1/uploads/fil_guessed",
      {
        headers: {
          "content-type": "text/csv",
          "x-upload-token": "a".repeat(48),
        },
        data: "synthetic",
      },
    ],
    [
      "post",
      "/api/v1/workspaces/wsp_guessed/files/fil_guessed/complete",
      { headers: { "idempotency-key": "phase3_complete_01" } },
    ],
    [
      "get",
      "/api/v1/workspaces/wsp_guessed/processing-jobs/job_guessed",
      {},
    ],
    [
      "post",
      "/api/v1/workspaces/wsp_guessed/evidence/evi_guessed/review",
      {
        headers: { "idempotency-key": "phase3_review_0001" },
        data: {
          decision: "accepted",
          rationale: "Synthetic reviewer rationale",
          expected_version: 1,
        },
      },
    ],
  ] as const) {
    const response = await request[method](path, options);
    expect(response.status(), `${method.toUpperCase()} ${path}`).toBe(401);
    const payload = (await response.json()) as { error: { code: string } };
    expect(payload.error.code).toBe("AUTHENTICATION_REQUIRED");
    expect(JSON.stringify(payload)).not.toMatch(/storage_key|stack|sql|DATABASE_URL/i);
  }
});

test("Phase 3 mutations reject a foreign browser origin", async ({ request }) => {
  const response = await request.post(
    "/api/v1/workspaces/wsp_guessed/files/upload-request",
    {
      headers: {
        Origin: "https://attacker.example",
        "idempotency-key": "phase3_upload_0002",
      },
      data: {},
    },
  );
  expect(response.status()).toBe(403);
  const payload = (await response.json()) as { error: { code: string } };
  expect(payload.error.code).toBe("ACCESS_DENIED");
});

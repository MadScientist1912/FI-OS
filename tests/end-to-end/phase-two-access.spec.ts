import { expect, test } from "@playwright/test";

test("protected Phase 2 APIs reject development preview state", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  await page.getByRole("radio", { name: /^Reviewer/ }).check();
  await page.getByRole("button", { name: /Enter product preview/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  for (const path of [
    "/api/v1/me/permissions",
    "/api/v1/organisations/current/users",
    "/api/v1/workspaces",
  ]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
    expect(response.headers()["x-correlation-id"]).toMatch(/^cor_/);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const payload = (await response.json()) as {
      error: { code: string; message: string };
      correlation_id: string;
    };
    expect(payload.error).toEqual(
      expect.objectContaining({
        code: "AUTHENTICATION_REQUIRED",
        message: "Sign in is required",
      }),
    );
    expect(JSON.stringify(payload)).not.toMatch(/stack|sql|DATABASE_URL/i);
  }
});

test("membership mutation authenticates before revealing a target user", async ({
  request,
}) => {
  const response = await request.patch(
    "/api/v1/organisations/current/users/usr_guessed",
    {
      headers: {
        "Idempotency-Key": "e2e_membership_0001",
      },
      data: { role: "admin" },
    },
  );
  expect(response.status()).toBe(401);
  const payload = (await response.json()) as { error: { code: string } };
  expect(payload.error.code).toBe("AUTHENTICATION_REQUIRED");
});

test("membership mutation rejects a foreign browser origin", async ({
  request,
}) => {
  const response = await request.patch(
    "/api/v1/organisations/current/users/usr_guessed",
    {
      headers: {
        "Idempotency-Key": "e2e_membership_0002",
        Origin: "https://attacker.example",
      },
      data: { role: "admin" },
    },
  );
  expect(response.status()).toBe(403);
  const payload = (await response.json()) as { error: { code: string } };
  expect(payload.error.code).toBe("ACCESS_DENIED");
});

import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/end-to-end",
  fullyParallel: true,
  workers: 2,
  use: { baseURL: "http://127.0.0.1:3107", trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command: "node ../../node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3107",
    cwd: "apps/web",
    env: { FIO_NEXT_DIST_DIR: ".next-e2e" },
    url: "http://127.0.0.1:3107",
    reuseExistingServer: false,
    timeout: 120000,
  },
});

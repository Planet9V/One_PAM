import { defineConfig, devices } from "@playwright/test";

const externalServer = process.env.E2E_EXTERNAL_SERVER === "1";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:4600",
    headless: true,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: externalServer
    ? undefined
    : [
        {
          command: "uv run uvicorn app:app --host 127.0.0.1 --port 8600",
          cwd: "../api",
          url: "http://127.0.0.1:8600/api/v1/meta",
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
          env: {
            ...process.env,
            AIRLOCK_AUTH_ENFORCED: "false",
          },
        },
        {
          command: "npm run start -- -H 127.0.0.1 -p 4600",
          url: "http://127.0.0.1:4600",
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
          env: {
            ...process.env,
            AIRLOCK_API_INTERNAL_URL: "http://127.0.0.1:8600",
          },
        },
      ],
});

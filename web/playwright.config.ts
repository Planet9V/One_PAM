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
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:4610",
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
          command: "uv run uvicorn app:app --host 127.0.0.1 --port 8610",
          cwd: "../api",
          url: "http://127.0.0.1:8610/api/v1/meta",
          reuseExistingServer: false,
          timeout: 60_000,
          env: {
            ...process.env,
            AIRLOCK_AUTH_ENFORCED: "false",
          },
        },
        {
          command: "npm run start",
          url: "http://127.0.0.1:4610",
          reuseExistingServer: false,
          timeout: 60_000,
          env: {
            ...process.env,
            HOSTNAME: "127.0.0.1",
            PORT: "4610",
            AIRLOCK_API_INTERNAL_URL: "http://127.0.0.1:8610",
          },
        },
      ],
});

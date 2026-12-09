import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45000,
  reporter: [
    ["list"],
    ["json", { outputFile: "test-results/e2e-results.json" }],
  ],
  use: {
    baseURL: "http://127.0.0.1:31761",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 1000 },
  },
  webServer: [
    {
      command: "node scripts/e2e-api.mjs",
      url: "http://127.0.0.1:18761/api/v1/health",
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: "npm run dev --workspace apps/web -- --port 31761 --webpack",
      url: "http://127.0.0.1:31761",
      reuseExistingServer: false,
      timeout: 60000,
      env: {
        SIMBLY_API_URL: "http://127.0.0.1:18761",
        SIMBLY_NEXT_DIR: ".next-e2e",
      },
    },
  ],
});

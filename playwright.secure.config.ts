import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/secure-e2e",
  outputDir: ".runtime/secure-playwright",
  workers: 1,
  retries: 0,
  timeout: 90000,
  reporter: [
    ["list"],
    ["json", { outputFile: "docs/testing/phase7/secure-e2e-results.json" }],
  ],
  use: {
    baseURL: "http://127.0.0.1:32761",
    headless: true,
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 1000 },
  },
  webServer: [
    {
      command: "node scripts/secure-e2e-api.mjs",
      url: "http://127.0.0.1:19762/api/v1/health/ready",
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command:
        "npm run build --workspace apps/web && node scripts/start-standalone.mjs",
      url: "http://127.0.0.1:32761",
      timeout: 120000,
      reuseExistingServer: false,
      env: {
        SIMBLY_API_URL: "http://127.0.0.1:19762",
        SIMBLY_NEXT_DIR: ".next-secure",
        PORT: "32761",
      },
    },
  ],
});

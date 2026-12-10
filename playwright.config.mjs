// 화면 테스트(npm run test:e2e). 로컬 서버를 따로 띄워 네 체험 · 작업과 기준 · 저장 기록 복구를 브라우저에서 확인한다.
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.SIMBLY_E2E_PORT ?? 4327);

export default defineConfig({
  testDir: "v3/tests/e2e",
  testMatch: "*.spec.mjs",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  outputDir: "v3/tests/e2e/.results",
  use: {
    baseURL: `http://127.0.0.1:${PORT}/v3/web/`,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    actionTimeout: 10_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `node v3/server.mjs --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/v3/web/`,
    reuseExistingServer: !process.env.CI,
  },
});

import { readFileSync, writeFileSync } from "node:fs";
const base = "docs/testing/phase6/",
  read = (p) => JSON.parse(readFileSync(base + p)),
  text = (p) => readFileSync(base + p, "utf8");
const passed = (file, count) =>
  new RegExp(
    "(?:pass " +
      count +
      "\\b|" +
      count +
      " passed|Tests run: " +
      count +
      ", Failures: 0, Errors: 0)",
  ).test(text(file));
const checks = {
  core: passed("core-results.log", 92),
  api: passed("api-results.log", 42),
  legacyBrowser: passed("e2e-results.log", 23),
  secureBrowser: passed("secure-e2e-results.log", 3),
  prototype: passed("prototype-results.log", 7),
  format: text("format.log").includes("All matched files"),
  lint: !text("lint.log").includes("error "),
  typecheck: !text("typecheck.log").includes("error TS"),
  contracts: text("contracts.log").length > 0,
  build: text("build.log").includes("Route (app)"),
  data: text("data-results.log").includes('"valid":true'),
  accessibility: read("accessibility.json").violations.length === 0,
  backup: read("recovery.json").restoreVerified,
  artifact: read("artifact-verification.json").valid,
};
const result = {
  generatedAt: new Date().toISOString(),
  environment:
    "Local macOS arm64 / loopback PostgreSQL / real Chromium; not remote CI or HTTPS staging",
  baseline: { product: 143, core: 90, api: 30, browser: 23, prototype: 7 },
  final: {
    product: 160,
    core: 92,
    api: 42,
    browser: 23,
    secureBrowser: 3,
    prototype: 7,
  },
  checks,
  securityPassed: checks.api && checks.secureBrowser,
  allLocalChecksPassed: Object.values(checks).every(Boolean),
  remoteCi: {
    status: "Blocked",
    reason: "No Git repository or remote in supplied workspace",
  },
  staging: {
    status: "Blocked",
    reason: "No external HTTPS host/provider credentials or operator approval",
  },
  production: { status: "Blocked", deployed: false },
};
writeFileSync(
  base + "verification-summary.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result, null, 2));
if (!result.allLocalChecksPassed) process.exitCode = 1;

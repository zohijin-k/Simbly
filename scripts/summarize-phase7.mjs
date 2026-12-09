/** Summarize executed local reporters. Missing/failed evidence cannot become success. */
import {
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  cpSync,
  mkdirSync,
} from "node:fs";
const root = "docs/testing/phase7";
const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p)) : null);
const log = (name) =>
  existsSync(`${root}/${name}.log`)
    ? readFileSync(`${root}/${name}.log`, "utf8")
    : "";
const checks = Object.fromEntries(
  (read(`${root}/local-checks.json`) ?? []).map((r) => [r.name, r.passed]),
);
const e2e = read("test-results/e2e-results.json"),
  secure = read(`${root}/secure-e2e-results.json`);
const passedBrowser = (r) =>
  r?.stats?.expected > 0 &&
  r.stats.unexpected === 0 &&
  r.stats.flaky === 0 &&
  r.stats.skipped === 0;
const junit = readdirSync("apps/api/target/surefire-reports").filter((n) =>
  /^TEST-.*\.xml$/.test(n),
);
const api = { tests: 0, failures: 0, errors: 0, skipped: 0 };
mkdirSync(`${root}/junit`, { recursive: true });
for (const name of junit) {
  const xml = readFileSync("apps/api/target/surefire-reports/" + name, "utf8");
  const tag = xml.match(/<testsuite\s[^>]+>/)?.[0] ?? "";
  for (const key of Object.keys(api))
    api[key] += Number(tag.match(new RegExp(`\\b${key}="(\\d+)"`))?.[1] ?? 0);
  cpSync("apps/api/target/surefire-reports/" + name, `${root}/junit/${name}`);
}
checks.api =
  /BUILD SUCCESS/.test(log("api")) &&
  api.tests > 0 &&
  api.failures + api.errors + api.skipped === 0;
checks.build = /Route \(app\)/.test(log("build"));
checks.legacyBrowser = passedBrowser(e2e);
checks.secureBrowser = passedBrowser(secure);
checks.dependencyAudit =
  read(`${root}/npm-audit.json`)?.metadata?.vulnerabilities?.total === 0 &&
  read(`${root}/maven-vulnerability-audit.json`)?.assessment?.unreviewed
    ?.length === 0;
const core = Number(log("core").match(/ℹ pass (\d+)/)?.[1] ?? 0);
const prototype = Number(
  log("prototype").match(/# pass (\d+)/)?.[1] ??
    log("prototype").match(/ℹ pass (\d+)/)?.[1] ??
    0,
);
const result = {
  generatedAt: new Date().toISOString(),
  environment: process.env.GITHUB_ACTIONS
    ? "GitHub Actions local integration processes; not HTTPS staging"
    : "Local macOS arm64 / actual Chromium / Spring / PostgreSQL; not remote CI or HTTPS staging",
  baseline: { core: 92, api: 42, priorProductReport: 160, prototype: 7 },
  final: {
    core,
    api: api.tests,
    browser: e2e?.stats?.expected ?? 0,
    secureBrowser: secure?.stats?.expected ?? 0,
    product:
      core +
      api.tests +
      (e2e?.stats?.expected ?? 0) +
      (secure?.stats?.expected ?? 0),
    prototype,
  },
  checks,
  allLocalChecksPassed: Object.values(checks).every(Boolean),
  securityPassed: checks.api && checks.secureBrowser,
  remoteCi:
    process.env.GITHUB_ACTIONS === "true"
      ? {
          status: "In Progress",
          runUrl: `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`,
          commit: process.env.GITHUB_SHA ?? null,
          reason:
            "Workflow is still executing; final remote success must be recorded after completion",
        }
      : {
          status: "Blocked",
          runUrl: null,
          commit: null,
          reason: "No Git repository/authorized remote in supplied workspace",
        },
  staging: {
    status: "Blocked",
    url: null,
    reason: "No HTTPS host/issuer/domain/cost/deployment authorization",
  },
  production: { deployed: false, status: "Blocked", publicUrl: null },
};
if (process.argv.includes("--bind-artifact")) {
  const a = read(`${root}/artifact-verification.json`);
  result.artifactSha256 = a?.archiveSha256 ?? null;
  result.sourceSha256 = a?.sourceSha256 ?? null;
}
writeFileSync(
  `${root}/verification-summary.json`,
  JSON.stringify(result, null, 2) + "\n",
);
if (e2e) cpSync("test-results/e2e-results.json", `${root}/e2e-results.json`);
console.log(JSON.stringify(result, null, 2));
if (!result.allLocalChecksPassed) process.exitCode = 1;

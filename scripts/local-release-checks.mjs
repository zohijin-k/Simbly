/** Local quality checks with exit-status evidence, shared by workstation and CI. */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const root = JSON.parse(
  (await import("node:fs")).readFileSync("release.config.json"),
).evidenceDirectory;
mkdirSync(root, { recursive: true });
const checks = {
  format: ["npm", ["run", "format:check"]],
  lint: ["npm", ["run", "lint"]],
  typecheck: ["npm", ["run", "typecheck"]],
  contracts: ["npm", ["run", "contracts"]],
  core: ["npm", ["test"]],
  data: ["npm", ["run", "data:verify"]],
  prototype: ["node", ["--test", "scripts/verify_wireframe.cjs"]],
  documentLinks: ["python3", ["scripts/validate_phase0.py"]],
};
const results = [];
for (const [name, [command, args]] of Object.entries(checks)) {
  const at = new Date().toISOString(),
    started = performance.now();
  const r = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  writeFileSync(`${root}/${name}.log`, (r.stdout ?? "") + (r.stderr ?? ""));
  results.push({
    name,
    command: [command, ...args],
    at,
    durationMs: performance.now() - started,
    exitCode: r.status,
    signal: r.signal,
    passed: r.status === 0,
  });
  console.log(JSON.stringify(results.at(-1)));
}
writeFileSync(
  `${root}/local-checks.json`,
  JSON.stringify(results, null, 2) + "\n",
);
if (results.some((r) => !r.passed)) process.exitCode = 1;

// The two normal Node test groups are disjoint and exhaustive, with external
// hardware/original-file checks explicitly isolated. No test-name skipping.
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const testFiles = dir => readdirSync(resolve(ROOT, dir))
  .filter(name => name.endsWith(".test.mjs"))
  .sort().map(name => dir + "/" + name);
const legacyResearchEngine = new Set([
  "tests/engine/chip-work.test.mjs",
  "tests/engine/decision-review.test.mjs",
  "tests/engine/option-impact.test.mjs",
  "tests/engine/purchase-guidance.test.mjs",
  "tests/engine/work-scene.test.mjs",
  "tests/engine/goal-picks.test.mjs",
  "tests/engine/review-store.test.mjs",
  "tests/engine/validation-status.test.mjs",
]);
export function testGroups() {
  const engine = testFiles("tests/engine");
  const research = [
    ...testFiles("tests/research"),
    ...testFiles("research/lab/tests"),
    ...testFiles("research/lab/xplat/tests"),
  ];
  const external = research.filter(path =>
    path.endsWith("/external.test.mjs") || path.endsWith(".external.test.mjs"));
  return {
    service: engine.filter(path => !legacyResearchEngine.has(path)),
    research: [...engine.filter(path => legacyResearchEngine.has(path)),
      ...research.filter(path => !external.includes(path))],
    external,
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const group = testGroups()[process.argv[2]];
  if (!group) {
    console.error("검증 그룹은 service, research, external 중 하나입니다.");
    process.exitCode = 2;
  } else {
    const flags = process.argv[2] === "external" ? ["--test", "--test-concurrency=1"] : ["--test"];
    const result = spawnSync(process.execPath, [...flags, ...group], { cwd: ROOT, stdio: "inherit" });
    process.exitCode = result.status ?? 1;
  }
}

// v3 Windows workload kit: protocol, job equivalence with the Mac harness, kit build (temp dir), a short smoke run of the
// runner on THIS Mac (kit self-test, not evidence, temp dir only), and the built dist. No Windows result exists.
// CPU-heavier tests skip themselves while a registered measurement is running (v3/results/.measuring).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ROOT, readJson } from "./helpers.mjs";

const WK = join(ROOT, "v3/workload-kit");
const measuring = () => existsSync(join(ROOT, "v3/results/.measuring")) && "registered measurement running (v3/results/.measuring)";
// The kit bundles the TypeScript compiler from the research workspace; without it the build cannot run.
const noTypescript = () => !existsSync(join(ROOT, "node_modules/typescript")) && "TypeScript not installed (research kit build only)";
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-wk-test-"));

test("WK-1 draft is preserved; the final protocol is registered before any R2 result and keeps the draft's jobs", () => {
  const draft = readJson("v3/workload-kit/protocol/WK-1.protocol.draft.json");
  assert.equal(draft.status, "draft", "the Phase 4 draft stays a draft");
  const p = readJson("v3/workload-kit/protocol/WK-1.protocol.json");
  assert.equal(p.status, "final");
  const reg = readJson("v3/workload-kit/protocol/WK-1.REGISTRATION.json");
  assert.equal(reg.sha256, sha(join(WK, "protocol/WK-1.protocol.json")), "registered file unchanged since registration");
  assert.ok(Date.parse(reg.registeredAt) <= Date.now());
  assert.ok(!existsSync(join(ROOT, "v3/data/measurements/r2-wk1")), "no R2 result imported yet");
  for (const id of ["tsc", "tiles"]) assert.deepEqual(p.workloads.find((w) => w.id === id), draft.workloads.find((w) => w.id === id), `${id} job unchanged from the draft`);
  assert.equal(p.workloads.find((w) => w.id === "blender").blender.version, "4.5.17");
  assert.equal(p.criteria.W6.pass, "PSNR >= 40 dB AND meanAbsDiff <= 1.0 (8-bit levels) for the preset");
  assert.match(p.deviceUnderTest.declared.topology, /10 physical cores \/ 12 logical/);
  const byId = Object.fromEntries(p.workloads.map((w) => [w.id, w]));
  assert.deepEqual(Object.keys(byId), ["tsc", "tiles", "blender"]);
  assert.equal(byId.tsc.fixtureSha256, readJson("v3/workloads/dev-tsc/manifest.json").fixtureSha256);
  assert.equal(byId.tsc.profile, "default");
  assert.ok(byId.tsc.notComparable["ecore-clamp"]);
  assert.deepEqual(byId.tsc.background, [0, 4]);
  const evp = readJson("v3/validation/EVP-2.protocol.json").measurement;
  assert.equal(byId.tiles.units.tile.iterations, evp.units.tile.iterations);
  assert.equal(byId.tiles.expectedChecksums.tile, evp.expectedTileChecksum);
  for (const sc of byId.tiles.scenarios) {
    const ref = evp.scenarios.find((s) => s.id === sc.id);
    assert.deepEqual({ pool: sc.pool, background: sc.background ?? [] }, { pool: ref.pool, background: ref.background ?? [] }, sc.id);
  }
  assert.equal(byId.blender.optional, true);
  assert.equal(byId.blender.sceneSha256, readJson("v3/workloads/blender-scene/manifest.json").sceneSha256);
  assert.equal(p.runtime.node, "v26.13.1");
  const smoke = readJson("v3/workload-kit/protocol/WK-smoke.json");
  assert.equal(smoke.evidence, false);
});

test("kit TypeScript harness defines the same job as v3/measure/dev-harness.mjs", async () => {
  const kit = await import(pathToFileURL(join(WK, "kit/node/tsc-harness.mjs")).href);
  const mac = await import("../measure/dev-harness.mjs");
  assert.deepEqual(kit.DEV_SCENARIOS, mac.DEV_SCENARIOS);
  for (const s of Object.values(mac.DEV_SCENARIOS)) {
    const a = kit.tsconfigFor(s, "X"),
      b = mac.tsconfigFor(s);
    b.compilerOptions.typeRoots = ["X"];
    assert.deepEqual(a, b);
  }
  const text = "Files:  200\nProgram time:  0.18s\nBind time:  0.08s\nCheck time:  0.17s\nEmit time:  0.05s\nTotal time:  0.48s\n";
  assert.deepEqual(kit.parseDiagnostics(text), mac.parseDiagnostics(text));
  assert.deepEqual(kit.phasesFrom(kit.parseDiagnostics(text), 0.6, 0.59), mac.phasesFrom(mac.parseDiagnostics(text), 0.6, 0.59));
  assert.equal(kit.COMMAND, "node node_modules/typescript/bin/tsc -p tsconfig.json --extendedDiagnostics --pretty false");
});

test("kit build (temp dir): byte-identical copies, consistent manifest, refuses overwrite; smoke run skips absent Blender", { skip: measuring() || noTypescript(), timeout: 120000 }, async () => {
  const { buildKit, KIT_VERSION } = await import(pathToFileURL(join(WK, "build-kit.mjs")).href);
  const d = tmp();
  try {
    const r = buildKit({ distDir: d, zip: false, log: () => {} });
    const km = JSON.parse(readFileSync(join(r.out, "KIT_MANIFEST.json"), "utf8"));
    assert.equal(km.kitVersion, KIT_VERSION);
    assert.equal(km.status, "prepared on the Mac; not run on Windows");
    for (const f of km.files) assert.equal(sha(join(r.out, f.path)), f.sha256, f.path);
    const sums = readFileSync(join(r.out, "SHA256SUMS"), "utf8").trim().split("\n");
    assert.equal(sums.length, km.files.length + 1);
    for (const [k, src] of [["node/worker.mjs", "lab/v2/measure/worker.mjs"], ["node/kernels.mjs", "lab/v2/measure/kernels.mjs"], ["node/harness-lib.mjs", "lab/v2/measure/harness-lib.mjs"], ["blender/adapter.mjs", "v3/measure/blender/adapter.mjs"], ["tools/node_modules/typescript/lib/_tsc.js", "node_modules/typescript/lib/_tsc.js"]])
      assert.equal(sha(join(r.out, k)), sha(join(ROOT, src)), k);
    for (const lic of ["tools/node_modules/typescript/LICENSE.txt", "tools/node_modules/typescript/ThirdPartyNoticeText.txt", "tools/node_modules/@types/node/LICENSE", "tools/node_modules/undici-types/LICENSE", "THIRD_PARTY_NOTICES.txt"]) assert.ok(existsSync(join(r.out, lic)), lic);
    assert.throws(() => buildKit({ distDir: d, zip: false, log: () => {} }), /refusing to overwrite/);
    const kitTsc = await import(pathToFileURL(join(r.out, "node/tsc-harness.mjs")).href);
    assert.equal(kitTsc.fixtureSha256(), km.workloads.tsc.fixtureSha256);

    // Smoke run of the packaged runner on this Mac (kit self-test, NOT evidence; temp dir only).
    const out = join(d, "smoke-test");
    const run = spawnSync(process.execPath, ["node/wk-run.mjs", "run", "--protocol", "protocol/WK-smoke.json", "--out", out, "--blender", "--allow-battery"], { cwd: r.out, encoding: "utf8", timeout: 90000, env: { ...process.env, SIMBLY_BLENDER: "", HOME: d } }); // HOME → temp: the installed ~/Applications Blender stays out of the smoke
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const { validateResultDir } = await import(pathToFileURL(join(r.out, "node/validate-result.mjs")).href);
    const rep = validateResultDir(out, { protocolPath: join(r.out, "protocol/WK-smoke.json") });
    assert.ok(rep.ok, rep.errors.join("\n"));
    const st = Object.fromEntries(rep.summary.workloads.map((w) => [w.workload, w.status]));
    assert.equal(st.tsc, "complete");
    assert.equal(st.tiles, "complete");
    assert.equal(st.blender, "not-installed", "Blender absent → skipped, never a failure");
    const tscRec = JSON.parse(readFileSync(join(out, "workload-tsc.json"), "utf8"));
    assert.equal(tscRec.evidence, false);
    assert.equal(tscRec.runs[0].exitCode, 0);
    assert.equal(tscRec.runs[0].diagnostics.Files, 200, "same program input as R1");
    const env = JSON.parse(readFileSync(join(out, "environment.json"), "utf8"));
    assert.ok(env.needsInstall.every((n) => n.what.startsWith("Blender") || n.what.startsWith("portable Node")));
    const all = readdirSync(out).filter((f) => /\.(json|txt)$/.test(f)).map((f) => readFileSync(join(out, f), "utf8")).join("\n");
    assert.ok(!all.includes(process.env.HOME), "home path must not appear in results");
    const again = spawnSync(process.execPath, ["node/wk-run.mjs", "run", "--protocol", "protocol/WK-smoke.json", "--out", out], { cwd: r.out, encoding: "utf8" });
    assert.equal(again.status, 2, "attempt folders are never overwritten");
    const { blenderStepStatus } = await import(pathToFileURL(join(r.out, "node/wk-run.mjs")).href);
    assert.equal(blenderStepStatus({ requested: true, detection: { found: false } }).status, "not-installed");
    assert.equal(blenderStepStatus({ requested: false, detection: { found: true, usable: true } }).status, "not-requested");
    assert.equal(blenderStepStatus({ requested: true, detection: { found: true, usable: true } }).run, true);
    assert.equal(blenderStepStatus({ requested: true, detection: { found: true, usable: true, version: "4.2.3" }, requiredVersion: "4.5.17" }).status, "version-mismatch");
    assert.equal(blenderStepStatus({ requested: true, detection: { found: true, usable: true, version: "4.5.17" }, requiredVersion: "4.5.17" }).run, true);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("built dist (if present): zip matches its .sha256 and the extracted kit matches KIT_MANIFEST.json", { skip: measuring() }, async () => {
  const { KIT_VERSION } = await import(pathToFileURL(join(WK, "build-kit.mjs")).href);
  const dist = join(WK, "dist", KIT_VERSION);
  if (!existsSync(dist + ".zip")) return;
  const want = readFileSync(dist + ".zip.sha256", "utf8").split(/\s+/)[0];
  assert.equal(sha(dist + ".zip"), want);
  const km = JSON.parse(readFileSync(join(dist, "KIT_MANIFEST.json"), "utf8"));
  for (const f of km.files) assert.equal(sha(join(dist, f.path)), f.sha256, f.path);
  assert.ok(statSync(dist + ".zip").size > 1e6);
});

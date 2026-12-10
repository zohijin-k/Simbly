// Mac-side import and comparability tools of the v3 workload kit.
// All Windows results here are SYNTHETIC TEST FIXTURES written to temp dirs (never to research/data); they exist only to test
// verification, refusal and comparison logic. No Windows measurement exists.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ROOT, readJson } from "../helpers.mjs";

const WK = join(ROOT, "research/workload-kit");
const PROTOCOL = join(WK, "protocol/WK-1.protocol.json");
const imp = await import(pathToFileURL(join(WK, "tools/import-result.mjs")).href);
const ev = await import(pathToFileURL(join(WK, "tools/evaluate-comparability.mjs")).href);
const { workloadPlan } = await import(pathToFileURL(join(WK, "kit/node/common.mjs")).href);
const kitTsc = await import(pathToFileURL(join(WK, "kit/node/tsc-harness.mjs")).href);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const shaFile = (p) => sha(readFileSync(p));
const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-wk-imp-"));
const FIXTURE_NOTE = "SYNTHETIC TEST FIXTURE — not a measurement";

/** Write a synthetic, validator-passing result folder for WK-1 (labeled as a test fixture throughout). */
function writeSynthetic(dir, { label = "win-synthetic-test", mutate = null, protocolPath = PROTOCOL } = {}) {
  mkdirSync(dir, { recursive: true });
  const protocol = JSON.parse(readFileSync(protocolPath, "utf8"));
  const protoSha = shaFile(protocolPath);
  copyFileSync(protocolPath, join(dir, "protocol.json"));
  const F = (value) => ({ value, source: "synthetic", status: value == null ? "Unknown" : "Measured" });
  writeFileSync(join(dir, "metadata.json"), JSON.stringify({ schema: "simbly-xplat-hardware-metadata-1", platform: "win32", note: FIXTURE_NOTE, fields: { cpuModel: F("SYNTHETIC CPU (test fixture)"), cpuArchitecture: F("x64"), runtimeArch: F("x64"), logicalProcessors: F(12), physicalCores: F(10), osName: F("Synthetic Windows"), osVersion: F("0"), runtime: F("v26.13.1"), powerSource: F("AC"), memoryCapacityBytes: F(16e9) } }));
  writeFileSync(join(dir, "environment.json"), JSON.stringify({ note: FIXTURE_NOTE }));
  writeFileSync(join(dir, "run-log.txt"), FIXTURE_NOTE + "\n");
  const dev = readJson("research/data/measurements/r1-dev1-a2.json");
  const macOut = (sc) => dev.runs.find((r) => r.scenario === sc && r.profile === "default").output;
  const base = { schema: "simbly-v3-wk-workload-1", kitVersion: "test", kitIntegrity: { status: "verified", note: FIXTURE_NOTE }, protocol: protocol.id, protocolSha256: protoSha, evidence: protocol.evidence !== false, platform: "win32", startedAt: "2000-01-01T00:00:00Z", finishedAt: "2000-01-01T00:10:00Z", status: "complete", abortReason: null, powerEvidence: "Measured", deviations: [], dataClass: FIXTURE_NOTE, warmup: [], telemetry: [] };
  for (const w of protocol.workloads) {
    let rec;
    if (w.id === "blender") rec = { ...base, workload: "blender", status: "not-installed", runs: [], detection: { found: false } };
    else {
      const runs = workloadPlan(w).map((p, i) =>
        w.id === "tsc"
          ? { key: p.key, scenario: p.scenario, background: p.background, rep: p.rep, order: i, wallSeconds: 1 + i * 0.001, exitCode: 0, output: macOut(p.scenario), diagnostics: { Files: 200 } }
          : { key: p.key, scenario: p.scenario, rep: p.rep, order: i, tasks: [], pool: { tiles: w.scenarios.find((x) => x.id === p.scenario).pool.tiles, jobSeconds: 2 }, makespan: 2, backgroundRounds: [] },
      );
      const job =
        w.id === "tsc"
          ? { fixtureSha256: w.fixtureSha256, tools: { node: "v26.13.1", typescript: "5.9.3", typesNode: "26.0.0" }, command: kitTsc.COMMAND, profile: "default", scenarios: Object.fromEntries(w.scenarios.map((s) => [s, { ...kitTsc.DEV_SCENARIOS[s], tsconfig: kitTsc.storedTsconfig(s) }])) }
          : { units: w.units, expectedChecksums: w.expectedChecksums, scenarios: w.scenarios, workloadFiles: Object.fromEntries(["kernels.mjs", "worker.mjs", "harness-lib.mjs"].map((f) => [f, shaFile(join(ROOT, "research/lab/measure", f))])) };
      rec = { ...base, workload: w.id, orderSeed: w.orderSeed, repetitions: w.repetitions, job, runs };
    }
    if (mutate) rec = mutate(rec) ?? rec;
    writeFileSync(join(dir, `workload-${w.id}.json`), JSON.stringify(rec));
  }
  return seal(dir, label, protoSha, protocol);
}

function seal(dir, label, protoSha, protocol) {
  const names = readdirSync(dir).filter((f) => !["SHA256SUMS", "manifest.json", "validator-report.json"].includes(f)).sort();
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ schema: "simbly-v3-wk-result-manifest-1", label, createdAt: "2030-01-01T00:00:00.000Z", note: FIXTURE_NOTE, protocol: { id: protocol.id, sha256: protoSha, file: "protocol.json", evidence: protocol.evidence !== false }, files: names.map((f) => ({ path: f, sha256: shaFile(join(dir, f)) })) }));
  writeFileSync(join(dir, "SHA256SUMS"), [...names, "manifest.json"].sort().map((f) => `${shaFile(join(dir, f))}  ${f}`).join("\n") + "\n");
  return dir;
}

function zipDir(dir, zip) {
  execFileSync("zip", ["-q", "-j", zip, ...readdirSync(dir).map((f) => join(dir, f))]);
  writeFileSync(zip + ".sha256", `${shaFile(zip)}  pkg.zip\n`);
  return zip;
}

test("importer: verifies sidecar + SHA256SUMS + schema; refuses unregistered by default; stores only on --import; never duplicates", () => {
  const d = tmp();
  try {
    const zip = zipDir(writeSynthetic(join(d, "res")), join(d, "pkg.zip"));
    const noReg = join(d, "no-registration.json");
    const dest = join(d, "dest");
    assert.throws(() => imp.importResult(zip, { destRoot: dest, registrationPath: noReg }), /not registered/);
    const verifyOnly = imp.importResult(zip, { destRoot: dest, registrationPath: noReg, allowUnregistered: true });
    assert.equal(verifyOnly.verified, true);
    assert.equal(verifyOnly.imported, false);
    assert.ok(!existsSync(dest), "verify-only stores nothing");
    const r = imp.importResult(zip, { destRoot: dest, registrationPath: noReg, allowUnregistered: true, commit: true, rawRoot: join(d, "raw") });
    assert.equal(r.imported, true);
    assert.equal(r.record.judgeable, false);
    assert.match(r.record.dataClass, /Exploratory/);
    assert.ok(existsSync(join(dest, "win-synthetic-test", "import-record.json")));
    assert.throws(() => imp.importResult(zip, { destRoot: dest, registrationPath: noReg, allowUnregistered: true, commit: true, rawRoot: join(d, "raw") }), /never overwrite/);
    // registered: registration pins the protocol SHA and predates the result
    const reg = join(d, "reg.json");
    writeFileSync(reg, JSON.stringify({ sha256: shaFile(PROTOCOL), registeredAt: "2029-12-31T00:00:00Z" }));
    const r2 = imp.importResult(zip, { destRoot: join(d, "dest2"), registrationPath: reg });
    assert.equal(r2.record.registration.registered, true);
    writeFileSync(reg, JSON.stringify({ sha256: shaFile(PROTOCOL), registeredAt: "2031-01-01T00:00:00Z" }));
    assert.throws(() => imp.importResult(zip, { destRoot: join(d, "dest3"), registrationPath: reg }), /predates/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("importer refuses tampered zips, wrong sidecars, unexpected files and smoke results", () => {
  const d = tmp();
  const opts = (x) => ({ destRoot: join(d, "dest-" + x), registrationPath: join(d, "none.json"), allowUnregistered: true, commit: true, rawRoot: join(d, "raw") });
  try {
    // edited value without resealing
    const t1 = writeSynthetic(join(d, "t1"));
    writeFileSync(join(t1, "workload-tiles.json"), readFileSync(join(t1, "workload-tiles.json"), "utf8").replace('"makespan":2', '"makespan":1.5'));
    const r1 = imp.importResult(zipDir(t1, join(d, "t1.zip")), opts(1));
    assert.equal(r1.imported, false);
    assert.ok(r1.report.errors.some((e) => /SHA256 mismatch/.test(e)));
    assert.ok(!existsSync(join(d, "dest-1")));
    // resealed but plan order broken
    const t2 = writeSynthetic(join(d, "t2"), { mutate: (rec) => (rec.workload === "tsc" ? { ...rec, runs: [rec.runs[1], rec.runs[0], ...rec.runs.slice(2)] } : rec) });
    assert.equal(imp.importResult(zipDir(t2, join(d, "t2.zip")), opts(2)).imported, false);
    // tsc exit code != 0
    const t3 = writeSynthetic(join(d, "t3"), { mutate: (rec) => (rec.workload === "tsc" ? { ...rec, runs: rec.runs.map((x, i) => (i === 3 ? { ...x, exitCode: 1 } : x)) } : rec) });
    assert.equal(imp.importResult(zipDir(t3, join(d, "t3.zip")), opts(3)).imported, false);
    // zip altered after the sidecar was written
    const z4 = zipDir(writeSynthetic(join(d, "t4")), join(d, "t4.zip"));
    writeFileSync(z4 + ".sha256", `${"0".repeat(64)}  pkg.zip\n`);
    assert.throws(() => imp.importResult(z4, opts(4)), /does not match/);
    // missing sidecar
    const z5 = zipDir(writeSynthetic(join(d, "t5")), join(d, "t5.zip"));
    rmSync(z5 + ".sha256");
    assert.throws(() => imp.importResult(z5, opts(5)), /missing/);
    // unexpected file inside the zip
    const t6 = writeSynthetic(join(d, "t6"));
    writeFileSync(join(t6, "evil.sh"), "echo no");
    assert.throws(() => imp.importResult(zipDir(t6, join(d, "t6.zip")), opts(6)), /unexpected file/);
    // personal path
    const t7 = join(d, "t7");
    writeSynthetic(t7);
    writeFileSync(join(t7, "run-log.txt"), "error at C:\\Users\\someone\\kit\n");
    seal(t7, "win-synthetic-test", shaFile(PROTOCOL), readJson("research/workload-kit/protocol/WK-1.protocol.json"));
    assert.equal(imp.importResult(zipDir(t7, join(d, "t7.zip")), opts(7)).imported, false);
    // smoke result (not evidence) is never imported
    const smokeProto = join(WK, "protocol/WK-smoke.json");
    const t8 = writeSynthetic(join(d, "t8"), { protocolPath: smokeProto, label: "smoke-synthetic-test" });
    assert.throws(() => imp.importResult(zipDir(t8, join(d, "t8.zip")), { ...opts(8), protocolPath: smokeProto }), /not evidence/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("comparability (synthetic fixture vs real R1 references): verdict per workload, environment listed separately", () => {
  const d = tmp();
  try {
    const zip = zipDir(writeSynthetic(join(d, "res")), join(d, "pkg.zip"));
    const r = imp.importResult(zip, { destRoot: join(d, "dest"), registrationPath: join(d, "none.json"), allowUnregistered: true, commit: true, rawRoot: join(d, "raw") });
    const rep = ev.evaluateComparability(r.dest);
    assert.equal(rep.windowsResult.imported, true);
    assert.equal(rep.windowsResult.judgeable, false);
    assert.equal(rep.workloads.tsc.verdict, "comparable-with-caveats", JSON.stringify(rep.workloads.tsc.mismatches));
    assert.ok(rep.workloads.tsc.matches.some((m) => /fixture SHA256 equal/.test(m)));
    assert.ok(rep.workloads.tsc.notComparableProfiles["ecore-clamp"]);
    assert.equal(rep.workloads.tiles.verdict, "comparable-with-caveats", JSON.stringify(rep.workloads.tiles.mismatches));
    assert.equal(rep.workloads.blender.verdict, "not-comparable");
    assert.equal(rep.measuredOnWindows.blender, false);
    const kinds = rep.environmentDifferences.map((x) => x.kind);
    for (const k of ["os", "cpu-architecture", "cpu"]) assert.ok(kinds.includes(k), k);

    // job differences → not-comparable (pure function on hand-written variants)
    const win = ev.loadImportedResult(r.dest);
    const mac = ev.loadMacReferences(ROOT);
    const variant = (fn) => {
      const w = structuredClone(win);
      fn(w);
      return ev.compareWorkloads(w, mac).workloads;
    };
    assert.equal(variant((w) => (w.workloads.tsc.job.fixtureSha256 = "f".repeat(64))).tsc.verdict, "not-comparable");
    assert.equal(variant((w) => (w.workloads.tsc.job.tools.typescript = "6.0.0")).tsc.verdict, "not-comparable");
    assert.equal(variant((w) => (w.workloads.tsc.job.scenarios.full.tsconfig.compilerOptions.strict = false)).tsc.verdict, "not-comparable");
    assert.equal(variant((w) => w.workloads.tsc.runs.forEach((x) => (x.diagnostics.Files = 199))).tsc.verdict, "not-comparable");
    assert.equal(variant((w) => (w.workloads.tsc.status = "aborted")).tsc.verdict, "not-comparable");
    assert.equal(variant((w) => (w.workloads.tiles.job.units.tile.iterations = 1)).tiles.verdict, "not-comparable");
    assert.equal(variant((w) => (w.workloads.tiles.job.workloadFiles["kernels.mjs"] = "0")).tiles.verdict, "not-comparable");
    // same platform as R1 and identical job → comparable (hand-written labeled fixture)
    const macLike = variant((w) => {
      w.metadata.platform = "darwin";
      w.metadata.fields.runtimeArch.value = "arm64";
    });
    assert.equal(macLike.tsc.verdict, mac.tsc.conforming ? "comparable" : "comparable-with-caveats");
    // Blender: both sides present (hand-written fixture references, not measurements)
    const fakeMac = { ...mac, blender: { source: "<test>", conforming: true, version: "4.2.3", sceneSha256: "s", presets: ["res360-s32"], outputs: { "res360-s32": ["p"] } } };
    const wB = structuredClone(win);
    wB.workloads.blender = { status: "complete", detection: { version: "4.2.3" }, job: { sceneSha256: "s", presets: ["res360-s32"] }, runs: [{ preset: "res360-s32", output: { pixelSha256: "p" } }] };
    assert.notEqual(ev.compareWorkloads(wB, fakeMac).workloads.blender.verdict, "not-comparable");
    wB.workloads.blender.detection.version = "4.1.0";
    assert.equal(ev.compareWorkloads(wB, fakeMac).workloads.blender.verdict, "not-comparable");
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("evaluator refuses to call anything measured on Windows without a genuine imported result", () => {
  const d = tmp();
  try {
    const res = writeSynthetic(join(d, "res"));
    assert.throws(() => ev.evaluateComparability(res), /not an imported Windows result/);
    const zip = zipDir(res, join(d, "pkg.zip"));
    const r = imp.importResult(zip, { destRoot: join(d, "dest"), registrationPath: join(d, "none.json"), allowUnregistered: true, commit: true, rawRoot: join(d, "raw") });
    writeFileSync(join(r.dest, "manifest.json"), readFileSync(join(r.dest, "manifest.json"), "utf8") + " ");
    assert.throws(() => ev.evaluateComparability(r.dest), /does not match manifest/);
    const empty = join(d, "none");
    assert.deepEqual(ev.windowsStatus(empty).measuredOnWindows, false);
    assert.match(ev.windowsStatus(empty).message, /측정된 값이 없습니다/);
    assert.ok(!existsSync(join(ROOT, "research/data/measurements/r2-wk1")), "nothing imported into the repository");
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("import keeps the raw package byte-for-byte apart from the normalized copy", () => {
  const d = tmp();
  try {
    const t = join(d, "res");
    writeSynthetic(t, { label: "win-synthetic-raw" });
    const zip = zipDir(t, join(d, "raw-test.zip"));
    const r = imp.importResult(zip, { destRoot: join(d, "dest"), rawRoot: join(d, "raw"), registrationPath: join(d, "none.json"), allowUnregistered: true, commit: true });
    assert.equal(r.imported, true);
    assert.equal(shaFile(join(d, "raw", "raw-test.zip")), shaFile(zip));
    assert.ok(existsSync(join(d, "raw", "raw-test.zip.sha256")));
    assert.equal(r.record.raw.sha256, shaFile(zip));
    assert.match(r.record.scope, /Not transferable/);
    assert.equal(r.record.blender.status, "not-run", "Blender not installed → not admitted, other workloads unaffected");
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("Blender admission: CPU only, pinned 4.5.17, BLD-1 registered before the result; otherwise exploratory", () => {
  const d = tmp();
  try {
    const protocol = readJson("research/workload-kit/protocol/WK-1.protocol.json");
    const reg = join(d, "bld1-reg.json");
    writeFileSync(reg, JSON.stringify({ registeredAt: "2026-12-01T00:00:00Z", windowsExecutableSha256: "aa" }));
    const w = (o) => writeFileSync(join(d, "workload-blender.json"), JSON.stringify({ status: "complete", job: { device: "CPU" }, detection: { version: "4.5.17", binarySha256: "aa" }, ...o }));
    const adm = (createdAt = "2026-12-02T00:00:00Z", path = reg) => imp.blenderAdmission(d, { createdAt, protocol, bld1RegistrationPath: path });
    w({});
    assert.equal(adm().status, "admitted");
    w({ job: { device: "GPU" } });
    assert.match(adm().reasons.join(), /not CPU/);
    w({ detection: { version: "4.2.3", binarySha256: "aa" } });
    assert.match(adm().reasons.join(), /differs from the pinned 4\.5\.17/);
    w({ detection: { version: "4.5.17", binarySha256: "bb" } });
    assert.match(adm().reasons.join(), /SHA256 differs/);
    w({});
    assert.match(adm("2026-11-30T00:00:00Z").reasons.join(), /predates/);
    assert.match(adm(undefined, join(d, "none.json")).reasons.join(), /BLD-1 is not registered/);
    w({ status: "version-mismatch" });
    assert.equal(adm().status, "not-run");
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

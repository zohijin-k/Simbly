// Measurement kit: real smoke run of the runner on this machine + validator/importer tamper tests.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { validateResultDir } from "../kit/node/validate-result.mjs";
import { importResult } from "../analysis/import-result.mjs";
import { evaluateDevice } from "../analysis/evaluate.mjs";
import { writeSyntheticResult, seal, REGISTERED, XPLAT } from "./helpers.mjs";
import { sha256File } from "../kit/node/common.mjs";

const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "xplat-kit-"));
const proto = JSON.parse(readFileSync(REGISTERED, "utf8"));
const resealed = (dir) => seal(dir, { label: "win-synthetic", protocol: proto, protoSha: sha256File(REGISTERED) });

test("runner smoke run on this machine produces a valid, private result package", { timeout: 120000 }, () => {
  const d = tmp();
  try {
    const out = join(d, "smoke");
    // --allow-battery: the development Mac may be unplugged; recorded as a deviation.
    const r = spawnSync(process.execPath, ["node/xrun.mjs", "run", "--protocol", "protocol/xplat-smoke.json", "--out", out, "--allow-battery"], {
      cwd: join(XPLAT, "kit"),
      encoding: "utf8",
    });
    assert.ok(r.status === 0, `exit ${r.status}\n${r.stdout}\n${r.stderr}`);
    const rep = validateResultDir(out, { protocolPath: join(XPLAT, "protocol", "xplat-smoke.json") });
    assert.ok(rep.ok, rep.errors.join("\n"));
    assert.equal(rep.summary.sessions[0].status, "complete");
    assert.equal(rep.summary.sessions[0].runs, 12);
    const md = JSON.parse(readFileSync(join(out, "metadata.json"), "utf8"));
    assert.equal(md.fields.runtime.value, process.version);
    assert.ok(md.fields.workloadVersion.value["harness-lib.mjs"]);
    const all = readdirSync(out).map((f) => readFileSync(join(out, f), "utf8")).join("\n");
    assert.ok(!all.includes(process.env.HOME), "home path must not appear");
    // Re-running into the same folder is refused (attempts are never overwritten).
    const again = spawnSync(process.execPath, ["node/xrun.mjs", "run", "--protocol", "protocol/xplat-smoke.json", "--out", out], { cwd: join(XPLAT, "kit"), encoding: "utf8" });
    assert.equal(again.status, 2);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("validator rejects tampering, reordering, wrong checksums, incomplete sessions and personal paths", () => {
  const d = tmp();
  try {
    const base = join(d, "ok");
    writeSyntheticResult(base);
    assert.ok(validateResultDir(base, { protocolPath: REGISTERED }).ok);

    const cases = {
      "edited value without resealing": (dir) => {
        const f = join(dir, "session-1.measurement.json");
        writeFileSync(f, readFileSync(f, "utf8").replace('"rep":0', '"rep":0 '));
      },
      "reordered runs": (dir) => {
        const f = join(dir, "session-1.measurement.json");
        const s = JSON.parse(readFileSync(f, "utf8"));
        [s.runs[0], s.runs[1]] = [s.runs[1], s.runs[0]];
        writeFileSync(f, JSON.stringify(s));
        resealed(dir);
      },
      "wrong checksum": (dir) => {
        const f = join(dir, "session-1.measurement.json");
        const s = JSON.parse(readFileSync(f, "utf8"));
        s.runs.find((r) => r.tasks.length).tasks[0].checksum = 1;
        writeFileSync(f, JSON.stringify(s));
        resealed(dir);
      },
      "complete but missing runs": (dir) => {
        const f = join(dir, "session-1.measurement.json");
        const s = JSON.parse(readFileSync(f, "utf8"));
        s.runs.pop();
        writeFileSync(f, JSON.stringify(s));
        resealed(dir);
      },
      "personal path": (dir) => {
        writeFileSync(join(dir, "run-log.txt"), "error at C:\\Users\\someone\\SimblyKit\\node\\xrun.mjs\n");
        resealed(dir);
      },
      "different protocol": (dir) => {
        const f = join(dir, "protocol.json");
        writeFileSync(f, readFileSync(f, "utf8").replace('"cooldownMs": 1000', '"cooldownMs": 900'));
        resealed(dir);
      },
      "unlisted file": (dir) => writeFileSync(join(dir, "extra.json"), "{}"),
    };
    for (const [name, mutate] of Object.entries(cases)) {
      const dir = join(d, name.replace(/\W+/g, "-"));
      execFileSync("cp", ["-R", base, dir]);
      mutate(dir);
      const r = validateResultDir(dir, { protocolPath: REGISTERED });
      assert.equal(r.ok, false, `${name} should fail`);
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("importer verifies a zipped package and its sidecar, copies it, and never overwrites", () => {
  const d = tmp();
  try {
    const res = join(d, "win-synthetic");
    writeSyntheticResult(res);
    execFileSync("zip", ["-q", "-j", join(d, "pkg.zip"), ...readdirSync(res).map((f) => join(res, f))]);
    writeFileSync(join(d, "pkg.zip.sha256"), `${sha256File(join(d, "pkg.zip"))}  pkg.zip\n`);
    const dest = join(d, "devices");
    const r = importResult(join(d, "pkg.zip"), { destRoot: dest });
    assert.ok(r.imported, JSON.stringify(r.report.errors));
    assert.ok(existsSync(join(dest, "win-synthetic", "import-record.json")));
    // An imported folder must be evaluable as is (import-record.json is accepted only when bound to the manifest).
    assert.deepEqual(evaluateDevice(join(dest, "win-synthetic")).status, ["EVALUABLE"]);
    const recPath = join(dest, "win-synthetic", "import-record.json");
    const rec = JSON.parse(readFileSync(recPath, "utf8"));
    writeFileSync(recPath, JSON.stringify({ ...rec, manifestSha256: "0".repeat(64) }));
    assert.throws(() => evaluateDevice(join(dest, "win-synthetic")), /import-record\.json/);
    writeFileSync(recPath, JSON.stringify(rec));
    writeFileSync(join(dest, "win-synthetic", "extra.json"), "{}");
    assert.throws(() => evaluateDevice(join(dest, "win-synthetic")), /extra\.json/);
    assert.throws(() => importResult(join(d, "pkg.zip"), { destRoot: dest }), /never overwrite/);
    writeFileSync(join(d, "pkg.zip.sha256"), `${"0".repeat(64)}  pkg.zip\n`);
    assert.throws(() => importResult(join(d, "pkg.zip"), { destRoot: join(d, "other") }), /does not match/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("smoke-run and synthetic files conform to the published JSON Schemas", { timeout: 120000 }, async () => {
  const { default: Ajv2020 } = await import("ajv/dist/2020.js");
  const { default: addFormats } = await import("ajv-formats");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const vMeta = ajv.compile(JSON.parse(readFileSync(join(XPLAT, "schemas", "hardware-metadata.schema.json"), "utf8")));
  const vMeas = ajv.compile(JSON.parse(readFileSync(join(XPLAT, "schemas", "measurement.schema.json"), "utf8")));
  const d = tmp();
  try {
    const out = join(d, "smoke");
    const r = spawnSync(process.execPath, ["node/xrun.mjs", "run", "--protocol", "protocol/xplat-smoke.json", "--out", out, "--allow-battery"], { cwd: join(XPLAT, "kit"), encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout);
    const syn = join(d, "syn");
    writeSyntheticResult(syn);
    for (const dir of [out, syn]) {
      const md = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8"));
      assert.ok(vMeta(md), JSON.stringify(vMeta.errors));
      const s = JSON.parse(readFileSync(join(dir, "session-1.measurement.json"), "utf8"));
      assert.ok(vMeas(s), JSON.stringify(vMeas.errors));
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("Windows telemetry samples are normalised (ACPI Kelvin, 64-bit counters as strings)", async () => {
  const { normaliseWindowsSample, effectivePerformancePct } = await import("../kit/node/telemetry.mjs");
  const raw = (perf, base) => ({
    type: "sample",
    id: 1,
    powerLineStatus: "Online",
    batteryLifePercent: 0.87,
    thermal: [{ Name: "\\_TZ.TZ00", HighPrecisionTemperature: "3331", Temperature: "333", PercentPassiveLimit: "100", ThrottleReasons: "0" }],
    cpu: { ProcessorFrequency: "1700", PercentofMaximumFrequency: "100", PercentProcessorPerformance: perf, PercentProcessorPerformance_Base: base, Timestamp_Sys100NS: "133000000000000000" },
  });
  const a = normaliseWindowsSample(raw("9007199254740993000", "100000000000000000"));
  const b = normaliseWindowsSample(raw("9007199254752993000", "100000000000100000"));
  assert.equal(a.powerSource, "AC");
  assert.equal(a.batteryPercent, 87);
  assert.equal(a.temperatureC, 60);
  assert.equal(a.passiveLimited, false);
  assert.equal(a.cpu.processorFrequencyMHz, 1700);
  assert.equal(effectivePerformancePct(a, b), 120); // BigInt deltas beyond 2^53 stay exact
  assert.equal(normaliseWindowsSample({ type: "ready" }), null);
});

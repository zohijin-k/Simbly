// Deterministic validator/importer and telemetry tests. Real smoke/schema checks are in kit.external.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { validateResultDir } from "../kit/node/validate-result.mjs";
import { importResult } from "../analysis/import-result.mjs";
import { evaluateDevice } from "../analysis/evaluate.mjs";
import { writeSyntheticResult, seal, REGISTERED, XPLAT } from "./helpers.mjs";
import { sha256File } from "../kit/node/common.mjs";

const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "xplat-kit-"));
const proto = JSON.parse(readFileSync(REGISTERED, "utf8"));
const resealed = (dir) => seal(dir, { label: "win-synthetic", protocol: proto, protoSha: sha256File(REGISTERED) });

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

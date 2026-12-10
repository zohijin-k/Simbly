// Test helpers: SYNTHETIC result folders generated from the simulation engine.
// They exist only to test the import/validate/evaluate pipeline. They are written to
// temporary folders and are never stored as measurements.
import { mkdirSync, writeFileSync, copyFileSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { simulate } from "../../../../engine/shared/des.mjs";
import { sha256, sha256File, sessionPlan, KIT_VERSION } from "../kit/node/common.mjs";
import { toScenario } from "../analysis/models.mjs";

export const XPLAT = new URL("..", import.meta.url).pathname;
export const REGISTERED = join(XPLAT, "protocol", "xplat-protocol-1.json");

/** Known synthetic 2P+8E hardware (NOT the i7-1355U; arbitrary values). */
export const SYNTH_HW = {
  id: "synthetic-2p8e",
  evidence: "Synthetic test fixture",
  pCores: 2,
  eCores: 8,
  pSpeed: [2.0, 1.9],
  eSpeed: 1.1,
  streamRatePerSpeed: 9e9,
  memoryBandwidth: 50e9,
};
const NOISE = [1, 1.01, 0.99, 1.005, 0.995]; // median factor exactly 1

/** Synthetic runs for one session, in the registered seeded order. */
export function syntheticRuns(protocol, seed, hw = SYNTH_HW) {
  const STREAM = protocol.units.stream.bytes * protocol.units.stream.passes;
  const work = { compute: 1, tile: protocol.units.tile.iterations / protocol.units.compute.iterations, stream: STREAM };
  const expected = protocol.expectedChecksums;
  return sessionPlan(protocol, seed).map(({ sc, rep }, order) => {
    const tr = simulate(hw, toScenario(sc, work));
    const f = NOISE[rep % NOISE.length];
    const tasks = [];
    for (const t of sc.tasks ?? []) {
      const job = tr.summary.jobs.find((j) => j.id === t.kind);
      for (let i = 0; i < t.count; i++) tasks.push({ kind: t.kind, start: 0, end: job.duration * f, duration: job.duration * f, checksum: expected[t.kind] });
    }
    const bg = (sc.background ?? []).flatMap((b) => Array(b.count).fill(10));
    const run = { scenario: sc.id, rep, order, loadBefore: 0, cpuBusyBefore: 0.02, restMsBefore: 1000, freeMemBefore: 8e9, tasks, backgroundRounds: bg };
    if (sc.pool) {
      const job = tr.summary.jobs.find((j) => j.id === "job");
      run.pool = { tiles: sc.pool.tiles, jobSeconds: job.duration * f, meanTileSeconds: 0.1 };
    }
    run.makespan = Math.max(...tasks.map((t) => t.end), run.pool?.jobSeconds ?? 0);
    run.startSkew = tasks.length ? 0 : null;
    return run;
  });
}

export function syntheticMetadata({ topology = { P: 2, E: 8 }, physical = 10, logical = 12 } = {}) {
  const F = (value, status = "Measured") => ({ value, source: "synthetic", status: value == null ? "Unknown" : status });
  const topo =
    topology === null
      ? null
      : {
          performanceCores: topology.P,
          efficiencyCores: topology.E,
          performanceLogical: topology.P * 2,
          efficiencyLogical: topology.E,
          physicalCores: topology.P + topology.E,
          logicalProcessors: topology.P * 2 + topology.E,
          smtPerformanceCores: topology.P,
          smtEfficiencyCores: 0,
          classes: [],
          hybrid: true,
          multiClass: false,
        };
  return {
    schema: "simbly-xplat-hardware-metadata-1",
    kitVersion: KIT_VERSION,
    collectedAt: "2026-11-29T00:00:00.000Z",
    platform: "win32",
    fields: {
      cpuModel: F("SYNTHETIC CPU (test fixture)"),
      cpuArchitecture: F("x64"),
      physicalCores: F(physical),
      logicalProcessors: F(logical),
      topology: F(topo),
      smt: F(topo ? true : null, "Derived"),
      memoryCapacityBytes: F(16e9),
      availableMemoryBytes: F(8e9),
      osName: F("Synthetic OS"),
      osVersion: F("0"),
      runtime: F("v26.13.1"),
      jitCompiler: F("V8 test"),
      compiler: { value: null, source: "n/a", status: "Measured" },
      powerSource: F("AC"),
      powerPlan: F({ guid: "381b4222-f694-41f0-9685-ff5bb260df2e", name: "Balanced" }),
      backgroundCpuBusy: F(0.02),
      cpuFrequency: F(null),
      temperature: F(null),
      workloadVersion: F({ "kernels.mjs": "x" }, "Derived"),
    },
    collectionErrors: [],
    privacy: { excluded: [] },
    raw: null,
  };
}

/** Write a complete synthetic result folder that passes the validator. */
export function writeSyntheticResult(dir, { label = "win-synthetic", metadata = syntheticMetadata(), sessions = [1, 2], mutateRuns = null, hw = SYNTH_HW } = {}) {
  mkdirSync(dir, { recursive: true });
  const protocol = JSON.parse(readFileSync(REGISTERED, "utf8"));
  const protoSha = sha256File(REGISTERED);
  copyFileSync(REGISTERED, join(dir, "protocol.json"));
  writeFileSync(join(dir, "metadata.json"), JSON.stringify(metadata, null, 1));
  writeFileSync(join(dir, "run-log.txt"), "synthetic\n");
  for (const idx of sessions) {
    const s = protocol.sessions.find((x) => x.index === idx);
    let runs = syntheticRuns(protocol, s.orderSeed, hw);
    if (mutateRuns) runs = mutateRuns(runs, idx);
    const rec = {
      schema: "simbly-xplat-measurement-1",
      kitVersion: KIT_VERSION,
      kitIntegrity: { status: "verified", note: "synthetic fixture" },
      protocol: protocol.id,
      protocolSha256: protoSha,
      evidence: true,
      session: s,
      platform: "win32",
      startedAt: "2026-11-29T00:00:00.000Z",
      finishedAt: "2026-11-29T00:10:00.000Z",
      status: "complete",
      abortReason: null,
      powerEvidence: "Measured",
      deviations: [],
      dataClass: "SYNTHETIC TEST FIXTURE",
      environment: { before: {}, after: {} },
      preIdle: { verdict: "ok", busyFraction: 0.02 },
      warmup: [],
      runs,
      telemetry: [{ afterOrder: 4, powerSource: "AC", temperatureC: 60, passiveLimited: false }],
    };
    writeFileSync(join(dir, `session-${idx}.measurement.json`), JSON.stringify(rec));
  }
  return seal(dir, { label, protocol, protoSha });
}

/** (Re)write manifest.json + SHA256SUMS for a folder. */
export function seal(dir, { label, protocol, protoSha }) {
  const names = readdirSync(dir).filter((f) => !["SHA256SUMS", "manifest.json", "validator-report.json"].includes(f)).sort();
  const manifest = {
    schema: "simbly-xplat-result-manifest-1",
    label,
    kitVersion: KIT_VERSION,
    protocol: { id: protocol.id, sha256: protoSha, file: "protocol.json" },
    files: names.map((f) => ({ path: f, sha256: sha256(readFileSync(join(dir, f))) })),
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
  writeFileSync(join(dir, "SHA256SUMS"), [...names, "manifest.json"].sort().map((f) => `${sha256File(join(dir, f))}  ${f}`).join("\n") + "\n");
  return dir;
}

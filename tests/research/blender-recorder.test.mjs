// BLD-1 recorder refusals and record shape. Nothing here measures Blender: the recorder is only started to prove it
// refuses (no Blender; or only a TEST STUB plus an unregistered draft protocol), and the record-shape test converts a
// TEST-ONLY in-memory recording built from stub runs. Nothing is written to research/data or research/results.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { ROOT, readJson, loadAll, clone } from "../helpers.mjs";
import { makeBlenderStub } from "./blender-stub.mjs";
import { runJob } from "../../research/measure/blender/adapter.mjs";
import { createRegistry, evaluateBlender, blenderRecordsFromRecording, blenderLifecycleAt, replayMatchesRecording, BLENDER_WORKLOAD_ID } from "../../research/engine/index.mjs";

const RECORDER = join(ROOT, "research/measure/blender/record-blender.mjs");
const MEAS = join(ROOT, "research/data/measurements");
const listMeas = () => readdirSync(MEAS).sort().join("\n");

function runRecorder(env, args = ["--attempt", "990"]) {
  return spawnSync(process.execPath, [RECORDER, ...args], { cwd: ROOT, encoding: "utf8", env, timeout: 60000 });
}

test("BLD-1 draft stays a draft; the registered protocol (Phase 5) pins 4.5.17 and its registration predates every recording", () => {
  const d = readJson("research/validation/BLD-1.protocol.draft.json");
  assert.equal(d.status, "draft");
  assert.equal(d.workload.id, BLENDER_WORKLOAD_ID);
  assert.equal(d.workload.blender.version, null, "the Phase 4 draft is unchanged");
  const reg = readJson("research/validation/BLD-1.REGISTRATION.json");
  assert.equal(reg.sha256, createHash("sha256").update(readFileSync(join(ROOT, "research/validation/BLD-1.protocol.json"))).digest("hex"), "registered file unchanged");
  const p = readJson("research/validation/BLD-1.protocol.json");
  assert.equal(p.workload.blender.version, "4.5.17");
  assert.equal(p.workload.blender.binarySha256, reg.macExecutableSha256);
  for (const f of readdirSync(MEAS).filter((x) => /^r1-bld1-a\d+\.json$/.test(x))) assert.ok(Date.parse(readJson(`research/data/measurements/${f}`).startedAt) > Date.parse(reg.registeredAt), `${f} after registration`);
  for (const k of ["B1", "B2", "B3", "B4"]) assert.ok(d.criteria[k].pass, k);
  assert.match(d.scope, /CPU only/);
  assert.match(d.scope, /not GPU/);
});

test("recorder refuses when Blender is not found and writes nothing", { timeout: 60000 }, () => {
  const empty = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-nob-"));
  const before = listMeas();
  try {
    const r = runRecorder({ PATH: empty, HOME: empty, TMPDIR: process.env.TMPDIR ?? tmpdir() });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /Blender not found/);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
  assert.equal(listMeas(), before, "no measurement file created");
});

test("recorder refuses a TEST STUB binary (not the registered Blender build)", { timeout: 60000 }, () => {
  const stub = makeBlenderStub();
  const before = listMeas();
  try {
    const r = runRecorder({ PATH: stub.dir, HOME: stub.dir, SIMBLY_BLENDER: stub.file, TMPDIR: process.env.TMPDIR ?? tmpdir() });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /not registered|differs from registered/);
    const chk = runRecorder({ PATH: stub.dir, HOME: stub.dir, SIMBLY_BLENDER: stub.file }, ["--check"]);
    assert.equal(chk.status, 2);
    assert.equal(JSON.parse(chk.stdout).ok, false);
  } finally {
    stub.cleanup();
  }
  assert.equal(listMeas(), before, "no measurement file created");
});

test("record shape: TEST-ONLY recording → evidence records → Measured only for the exact cell; replay matches", { timeout: 30000 }, async () => {
  const stub = makeBlenderStub();
  try {
    const runs = [];
    for (const [rep, mode] of [[0, "progress"], [1, "progress"], [2, "silent"]]) {
      const r = await runJob({ preset: "res360-s32" }, { blenderPath: stub.file, scenePath: join(ROOT, "research/workloads/blender-scene/scene.py"), workDir: stub.dir, env: { ...process.env, SIMBLY_STUB_MODE: mode } });
      runs.push({ preset: "res360-s32", profile: "default", background: 0, rep, order: rep, ...r });
    }
    const doc = {
      schema: "simbly-v3-blender-recording-1",
      device: "R1",
      session: "test-stub-fixture",
      protocol: "TEST-FIXTURE (not a protocol)",
      protocolSha256: "0".repeat(64),
      startedAt: "2000-01-01T00:00:00.000Z",
      conformance: { conforming: true, reasons: [] },
      blender: { version: "TEST STUB" },
      runs,
    };
    const recs = blenderRecordsFromRecording(doc, { path: "<test-fixture>", sha256: createHash("sha256").update(JSON.stringify(doc)).digest("hex") });
    assert.equal(recs.length, 1);
    const rec = recs[0];
    assert.equal(rec.class, "Measured");
    assert.equal(rec.stats.n, 3);
    assert.deepEqual(rec.condition, { preset: "res360-s32", profile: "default", background: 0, device: "CPU" });
    assert.equal(rec.output.sha256.length, 1, "stub output is byte-identical across runs");
    const { regDoc, packs } = loadAll();
    const registry = createRegistry({ ...clone(regDoc), records: [...regDoc.records, rec] });
    const pack = { ...clone(packs.find((p) => p.anchor?.device === "R1")), profiles: { [BLENDER_WORKLOAD_ID]: "default" } };
    const v = evaluateBlender(pack, { preset: "res360-s32", background: 0 }, registry);
    assert.equal(v.completion.class, "Measured");
    assert.equal(v.completion.value, rec.stats.median);
    assert.equal(evaluateBlender(pack, { preset: "res720-s32", background: 0 }, registry).completion.class, "Unknown");
    assert.equal(evaluateBlender(pack, { preset: "res360-s32", background: 4 }, registry).completion.class, "Unknown");
    assert.ok(replayMatchesRecording(v.timeline));
    if (v.timeline.mode === "measured-completion-only") assert.equal(blenderLifecycleAt(v.timeline, v.timeline.end / 2).progress, null);
    // non-conforming recording → kept for audit, never a value
    const bad = blenderRecordsFromRecording({ ...doc, session: "test-bad", conformance: { conforming: false, reasons: ["stop: test"] } }, { path: "<test-fixture>", sha256: "1".repeat(64) });
    const reg2 = createRegistry({ ...clone(regDoc), records: [...regDoc.records, ...bad] });
    assert.equal(evaluateBlender(pack, { preset: "res360-s32", background: 0 }, reg2).completion.class, "Unknown");
  } finally {
    stub.cleanup();
  }
});

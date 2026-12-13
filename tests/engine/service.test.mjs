// Service Phase 1 · Demo 1 engine tests (pure; no browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readJson, sha256 } from "../helpers.mjs";
import {
  memoryPresetSelection,
  toggleMemoryPreset,
} from "../../web/components/memory-presets.js";
import {
  loadServiceConfig,
  loadMacOptions,
  cpuComparison,
  runCpuLane,
  cpuHardware,
  lifecycleAt,
  gpuCondition,
  gpuLaneStats,
  gpuLaneLabel,
  gpuSteps,
  gpuComparison,
  createLane,
  createInputLog,
  logInput,
  replayLane,
  emptyWorkspace,
  openProgram,
  closeProgram,
  addData,
  removeData,
  setDemand,
  memoryDemand,
  memoryComparison,
  capacityUnits,
  storageUsage,
  copyJob,
  copyComparison,
  copyProgress,
  transferSeconds,
  addFile,
  removeFile,
  experienceSummary,
  macSelections,
  DES_SOURCE,
} from "../../research/engine/index.mjs";

const doc = readJson("data/service/demo1.json");
const cfg = loadServiceConfig(doc);
const mac = loadMacOptions(readJson("data/service/macbook-options.json"));
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

// ------------------------------------------------------------------ config & evidence
test("config: every Demo 1 record is Illustrative and every section cites existing records", () => {
  for (const r of cfg.registry.list()) assert.equal(r.class, "Illustrative");
  for (const sec of ["cpu", "gpu", "memory", "storage"]) for (const id of cfg[sec].evidence) assert.ok(cfg.registry.get(id), id);
  const bad = structuredClone(doc);
  bad.records[0].class = "Measured";
  assert.throws(() => loadServiceConfig(bad));
  const missing = structuredClone(doc);
  missing.cpu.evidence = ["nope"];
  assert.throws(() => loadServiceConfig(missing), /missing/);
});

test("config: default conditions match the Demo 1 scope", () => {
  assert.deepEqual(cfg.cpu.multipliers, [1, 1.5, 2]);
  assert.deepEqual(cfg.gpu.fps, [30, 45, 60]);
  assert.deepEqual(cfg.gpu.latencyMs, [0, 60, 150]);
  assert.deepEqual(cfg.memory.capacities, [16, 24, 32]);
  assert.deepEqual(cfg.storage.capacitiesGb, [512, 1000, 2000]);
  assert.deepEqual(cfg.storage.speedsMBps, [500, 1500, 3000]);
});

test("MacBook options: official source with check date, no performance values, every group states what is NOT linked", () => {
  assert.match(mac.source.url, /^https:\/\/(support|www)\.apple\.com\//);
  assert.equal(mac.source.checkedAt, "2026-11-30");
  for (const g of mac.groups) {
    assert.ok(g.notLinked.length > 10);
    for (const o of g.options) for (const k of ["speedup", "fps", "seconds", "multiplier"]) assert.ok(!(k in o), `${o.id}.${k}`);
  }
  const bad = structuredClone(mac);
  bad.groups[1].options[1].speedup = 1.2;
  assert.throws(() => loadMacOptions(bad), /performance/);
  const noDate = structuredClone(mac);
  delete noDate.source.checkedAt;
  assert.throws(() => loadMacOptions(noDate));
  // selections never carry a performance value
  for (const s of macSelections(mac, { chip: "m5-10c-10g", memory: "mem-24", storage: "ssd-1t" })) assert.equal(s.performance, null);
});

// ------------------------------------------------------------------ CPU
test("CPU: runs on the frozen v2 DES; the same job on every lane; time scales inversely with the multiplier", () => {
  assert.equal(sha256(DES_SOURCE.path), DES_SOURCE.sha256);
  const cmp = cpuComparison(cfg, { complexity: "normal" });
  assert.equal(new Set(cmp.lanes.map((l) => l.jobFingerprint)).size, 1);
  const [a, b, c] = cmp.rows.map((r) => r.seconds);
  close(a / b, 1.5, 1e-9);
  close(a / c, 2, 1e-9);
  // 32 tiles × 0.75 CU / (4 cores × 1 CU/s) = 6 s at 1.0x
  close(a, 6, 1e-9);
  for (const r of cmp.rows) assert.equal(r.class, "Illustrative");
  assert.equal(cmp.rows.find((r) => r.isFastest).multiplier, 2);
});

test("CPU: complexity changes the work, not the comparison; results are deterministic", () => {
  const s = cpuComparison(cfg, { complexity: "simple" });
  const d = cpuComparison(cfg, { complexity: "detailed" });
  assert.ok(d.rows[0].seconds > s.rows[0].seconds);
  assert.notEqual(s.jobFingerprint, d.jobFingerprint);
  assert.equal(cpuComparison(cfg, { complexity: "detailed" }).fingerprint, d.fingerprint);
});

test("CPU: lane lifecycle (waiting → running → completed) comes from the DES trace", () => {
  const lane = runCpuLane(cfg, { multiplier: 1, complexity: "normal" });
  assert.equal(lifecycleAt(lane.timeline, -0.1).jobState, "waiting");
  const mid = lifecycleAt(lane.timeline, 3);
  assert.equal(mid.jobState, "running");
  assert.ok(mid.done > 0 && mid.done < 32);
  const end = lifecycleAt(lane.timeline, lane.completion.value);
  assert.equal(end.jobState, "completed");
  assert.equal(end.done, 32);
});

test("CPU: a multiplier is a virtual processor, never a CPU model, and out-of-range values are refused", () => {
  const hw = cpuHardware(cfg, 1.5);
  assert.equal(hw.evidence, "Illustrative");
  assert.match(hw.id, /^virtual-/);
  assert.throws(() => cpuHardware(cfg, 10));
  assert.throws(() => cpuComparison(cfg, { multipliers: [1] }), /two/);
});

// ------------------------------------------------------------------ GPU
test("GPU: fps, latency and pacing are independent axes of the frame-engine condition", () => {
  const base = gpuCondition(cfg, { fps: 60, latencyMs: 0, pacing: "steady" });
  const lat = gpuCondition(cfg, { fps: 60, latencyMs: 150, pacing: "steady" });
  const fps = gpuCondition(cfg, { fps: 30, latencyMs: 0, pacing: "steady" });
  const irr = gpuCondition(cfg, { fps: 60, latencyMs: 0, pacing: "irregular" });
  assert.equal(lat.targetFps, base.targetFps);
  assert.equal(lat.jitter, base.jitter);
  assert.equal(fps.latencyMs, base.latencyMs);
  assert.equal(irr.targetFps, 60);
  assert.equal(irr.latencyMs, 0);
  assert.ok(irr.jitter > base.jitter && irr.spikeMs > 0);
  assert.throws(() => gpuCondition(cfg, { fps: 50, latencyMs: 0, pacing: "steady" }));
  assert.throws(() => gpuCondition(cfg, { fps: 60, latencyMs: 30, pacing: "steady" }));
});

test("GPU: engine numbers follow the settings (interval ≈ 1000/fps; latency adds to input→frame; irregular spreads intervals)", () => {
  const [a, b, c, d] = [
    { fps: 60, latencyMs: 0, pacing: "steady" },
    { fps: 30, latencyMs: 0, pacing: "steady" },
    { fps: 60, latencyMs: 150, pacing: "steady" },
    { fps: 45, latencyMs: 0, pacing: "irregular" },
  ].map((l) => gpuLaneStats(cfg, l));
  close(a.intervalMeanMs.value, 1000 / 60, 0.3);
  close(b.intervalMeanMs.value, 1000 / 30, 0.6);
  close(c.inputToFrameMedianMs.value - a.inputToFrameMedianMs.value, 150, 17);
  assert.ok(d.intervalSdMs.value > 5 * a.intervalSdMs.value);
  assert.ok(d.longFrames > 0 && a.longFrames === 0);
  for (const s of [a, b, c, d]) assert.equal(s.fps.class, "Illustrative");
});

test("GPU: display limits are detected (45/60 fps on a 30 Hz display are not representable)", () => {
  const s = gpuLaneStats(cfg, { fps: 60, latencyMs: 0, pacing: "steady" }, { displayHz: 30 });
  assert.equal(s.representable, false);
  assert.match(s.displayMessage, /30/);
  assert.equal(gpuLaneStats(cfg, { fps: 30, latencyMs: 0, pacing: "steady" }, { displayHz: 60 }).representable, true);
});

test("GPU: lanes share one input log; latency lane applies the same input later; replay is deterministic", () => {
  const conds = [gpuCondition(cfg, { fps: 60, latencyMs: 0, pacing: "steady" }), gpuCondition(cfg, { fps: 60, latencyMs: 150, pacing: "steady" })];
  const log = createInputLog();
  logInput(log, { kind: "axes", forward: 1, strafe: 0, turn: 0, t: 100 });
  const lanes = conds.map((c, i) => createLane({ id: `l${i}`, condition: c, seed: 11, log }));
  const at = (lane, v) => lane.present(v).state?.cam;
  const a = at(lanes[0], 200),
    b = at(lanes[1], 200);
  assert.ok(a.z > b.z, "no-latency lane has already moved");
  const r1 = replayLane({ condition: conds[0], seed: 11, log, until: 2000 });
  const r2 = replayLane({ condition: conds[0], seed: 11, log, until: 2000 });
  assert.equal(r1.fingerprint, r2.fingerprint);
  assert.throws(() => gpuComparison(cfg, [{ fps: 60, latencyMs: 0, pacing: "steady" }]));
});

// ------------------------------------------------------------------ Memory
test("Memory: total demand = system + open programs + work data; the same demand is judged per capacity", () => {
  let ws = emptyWorkspace();
  ws = openProgram(ws, "browser");
  ws = addData(cfg, ws, "clip4k"); // opens the video editor
  assert.deepEqual(ws.open, ["browser", "video"]);
  const d = memoryDemand(cfg, ws);
  close(d.total, cfg.memory.systemGb + 3 + 8 + 6);
  const cmp = memoryComparison(cfg, ws);
  assert.deepEqual(
    cmp.rows.map((r) => [r.capacityGb, r.fits, r.remainingGb.value, r.overGb.value]),
    [
      [16, false, 0, 5],
      [24, true, 3, 0],
      [32, true, 11, 0],
    ],
  );
  assert.equal(cmp.smallestFitting, 24);
  for (const r of cmp.rows) assert.equal(r.demandGb.value, cmp.totalGb); // identical demand on every capacity
});

test("Memory: no prediction beyond capacity — over-capacity behavior is Unknown", () => {
  let ws = emptyWorkspace();
  for (const p of ["video", "vm", "game"]) ws = openProgram(ws, p);
  const r16 = memoryComparison(cfg, ws).rows[0];
  assert.equal(r16.fits, false);
  assert.equal(r16.overBehavior.class, "Unknown");
  assert.equal(r16.overBehavior.value, null);
});

test("Memory: demands are user-editable inputs (validated), closing a program drops its data", () => {
  let ws = addData(cfg, emptyWorkspace(), "photos50");
  ws = addData(cfg, ws, "photos50");
  ws = setDemand(cfg, ws, "photo", 10);
  close(memoryDemand(cfg, ws).total, cfg.memory.systemGb + 10 + 6);
  ws = removeData(ws, "photos50");
  close(memoryDemand(cfg, ws).total, cfg.memory.systemGb + 10 + 3);
  assert.throws(() => setDemand(cfg, ws, "photo", -1));
  assert.throws(() => setDemand(cfg, ws, "photo", 1000));
  ws = closeProgram(cfg, ws, "photo");
  assert.deepEqual(ws, { open: [], data: [], overrides: { photo: 10 } });
});

test("Memory presets: multiple examples share apps and leave additional files when turned off", () => {
  const photo = toggleMemoryPreset(cfg, emptyWorkspace(), "photo");
  const both = toggleMemoryPreset(cfg, photo, "video");
  assert.deepEqual(memoryPresetSelection(both).ids, ["photo", "video"]);
  assert.deepEqual(both.open, ["browser", "messenger", "photo", "video"]);
  assert.deepEqual(both.data, ["photos50", "clip4k"]);
  close(memoryDemand(cfg, both).total, 28.8);

  const video = toggleMemoryPreset(cfg, both, "photo");
  assert.deepEqual(video.open, ["browser", "video"]);
  assert.deepEqual(video.data, ["clip4k"]);
  close(memoryDemand(cfg, video).total, 21);

  const withExtraPhoto = addData(cfg, both, "photos50");
  const withoutPresets = toggleMemoryPreset(cfg, toggleMemoryPreset(cfg, withExtraPhoto, "photo"), "video");
  assert.deepEqual(withoutPresets.open, ["photo"]);
  assert.deepEqual(withoutPresets.data, ["photos50"]);
  assert.deepEqual(memoryPresetSelection(withoutPresets).ids, []);
});

test("Memory presets: a legacy example stays selected until its required items change", () => {
  const legacy = addData(cfg, openProgram(emptyWorkspace(), "browser"), "clip4k");
  assert.deepEqual(memoryPresetSelection(legacy).ids, ["video"]);
  const both = toggleMemoryPreset(cfg, legacy, "photo");
  const afterClose = closeProgram(cfg, both, "photo");
  assert.deepEqual(memoryPresetSelection(afterClose).ids, ["video"]);
  assert.deepEqual(afterClose.data, ["clip4k"]);
});

// ------------------------------------------------------------------ Storage
test("Storage: units — box label is decimal; binary display and OS reserve are separate", () => {
  const u = capacityUnits(cfg, 512);
  assert.equal(u.bytes, 512e9);
  close(u.binaryGib, 476.84, 0.01);
  assert.equal(u.usableGb, 512 - cfg.storage.systemReserveGb);
  assert.equal(capacityUnits(cfg, 1000).label, "1TB");
});

test("Storage: capacity never changes transfer time", () => {
  const lib = ["apps", "photos"];
  for (const s of cfg.storage.speedsMBps) {
    const t = cfg.storage.capacitiesGb.map((c) => copyJob(cfg, { sizeGb: 45, speedMBps: s, capacityGb: c, lib }).seconds.value);
    assert.equal(new Set(t).size, 1, `speed ${s}`);
    close(t[0], transferSeconds(45, s));
  }
  close(transferSeconds(45, 500), 90);
  close(transferSeconds(45, 3000), 15);
  assert.equal(transferSeconds.length, 2); // the function has no capacity parameter
});

test("Storage: usage, refusal when full, and copy refused when free space is short", () => {
  let lib = [];
  for (let i = 0; i < 7; i++) lib = addFile(cfg, lib, "game");
  const small = storageUsage(cfg, lib, 512);
  assert.equal(small.stored.length, 6); // 6×80 = 480 ≤ 482 usable (512 − 30 reserve); the 7th is refused
  assert.equal(small.refused.length, 1);
  assert.equal(small.freeGb.value, 2);
  const big = storageUsage(cfg, lib, 1000);
  assert.equal(big.refused.length, 0);
  const cmp = copyComparison(cfg, { sizeGb: 45, capacityGb: 512, lib: removeFile(removeFile(removeFile(lib, "game"), "game"), "game") });
  assert.ok(cmp.rows.every((r) => !r.refused));
  const full = copyComparison(cfg, { sizeGb: 45, capacityGb: 512, lib });
  assert.ok(full.rows.every((r) => r.refused));
  assert.equal(copyProgress(full.jobs[0], 5).state, "refused");
});

test("Storage: copy progress is linear in virtual time", () => {
  const j = copyJob(cfg, { sizeGb: 45, speedMBps: 1500 });
  assert.equal(copyProgress(j, -1).state, "waiting");
  close(copyProgress(j, 15).fraction, 0.5);
  assert.equal(copyProgress(j, 30).state, "done");
});

// ------------------------------------------------------------------ Summary
test("Summary: re-derived from the engine (not stored numbers) and never a purchase recommendation", () => {
  const ws = addData(cfg, openProgram(emptyWorkspace(), "browser"), "clip4k");
  const s = experienceSummary(cfg, {
    cpu: { complexity: "normal", multiplier: 1.5, compared: [1, 1.5, 2] },
    gpu: { lane: { fps: 45, latencyMs: 0, pacing: "steady" }, compared: [] },
    memory: { workspace: ws, capacityGb: 24 },
    storage: { lib: ["apps", "video"], capacityGb: 512, copy: { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] } },
  });
  assert.equal(s.notPurchaseRecommendation, true);
  assert.deepEqual(
    s.items.map((x) => x.id),
    ["cpu", "gpu", "memory", "storage"],
  );
  close(s.items[0].value, 4);
  assert.match(s.items[2].text, /24GB면 3GB 남음/);
  assert.match(s.items[3].text, /30\.0초/);
  for (const x of s.items) assert.equal(x.class, "Illustrative");
});

test("Summary: 기준 문장은 쉬운 말로 쓰고, 숫자 · condition · value는 엔진 값 그대로다", () => {
  const fps = gpuSteps(cfg, "fps"), latency = gpuSteps(cfg, "latency"), pacing = gpuSteps(cfg, "pacing");
  const custom = [{ fps: 60, latencyMs: 0, pacing: "steady" }, { fps: 30, latencyMs: 150, pacing: "steady" }];
  const workspace = { open: ["browser", "messenger", "photo"], data: [], overrides: {} };
  const choices = {
    cpu: { complexity: "normal", multiplier: 1.5, compared: [1, 1.5, 2] },
    gpu: {
      fps: { lane: fps[1], compared: fps },
      latency: { lane: latency[1], compared: latency },
      pacing: { lane: pacing[1], compared: pacing },
      custom: { lane: custom[1], compared: custom },
      unknown: { lane: pacing[1] },
    },
    memory: { capacityGb: 16, workspace },
    storage: { capacityGb: 512, lib: ["apps", "photos"], copy: { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] } },
  };
  const before = structuredClone(choices);
  const { items, note } = experienceSummary(cfg, choices);
  // 읽기만 한다: 저장 형식은 그대로다.
  assert.deepEqual(choices, before);
  const item = (id, criterion) => items.find((x) => x.id === id && (criterion === undefined || x.criterion === criterion));

  // CPU: 기다린 시간으로 말하고, 배율은 작은 글씨(detail)로 뺀다. condition · value는 그대로.
  const seconds = cpuComparison(cfg, { complexity: "normal" }).rows.find((r) => r.multiplier === 1.5).seconds;
  assert.deepEqual(item("cpu"), {
    id: "cpu", class: "Illustrative", condition: "가상 처리량 1.5배", value: seconds,
    text: `사진 32장 내보내기를 ${seconds.toFixed(2)}초까지 기다릴 수 있음`,
    detail: "기준 속도보다 1.5배 빠른 가상 조건",
  });
  assert.equal(item("cpu").text, "사진 32장 내보내기를 4.00초까지 기다릴 수 있음");
  const [base] = experienceSummary(cfg, { cpu: { complexity: "normal", multiplier: 1, compared: [1, 1.5, 2] } }).items;
  assert.equal(base.text, "사진 32장 내보내기를 6.00초까지 기다릴 수 있음");
  assert.equal(base.detail, "기준 속도의 가상 조건");

  // GPU: 항목이 바꾼 설정 하나만 말한다. 프레임 간격 · 입력→프레임 ms는 문장에 없다.
  assert.equal(item("gpu", "fps").text, `화면이 1초에 ${fps[1].fps}번 바뀌어도 괜찮음`);
  assert.equal(item("gpu", "latency").text, `조작하고 ${latency[1].latencyMs / 1000}초 늦게 반응해도 괜찮음`);
  assert.equal(item("gpu", "latency").text, "조작하고 0.06초 늦게 반응해도 괜찮음");
  assert.equal(item("gpu", "pacing").text, "간격이 조금 불규칙해도 괜찮음");
  const first = experienceSummary(cfg, { gpu: {
    fps: { lane: fps[0], compared: fps }, latency: { lane: latency[0], compared: latency }, pacing: { lane: pacing[0], compared: pacing },
  } }).items;
  assert.deepEqual(first.map((x) => x.text), ["화면이 1초에 60번 바뀌어도 괜찮음", "추가 지연 없이 바로 반응해야 편함", "화면이 고른 간격으로 바뀌어야 편함"]);
  assert.equal(
    experienceSummary(cfg, { gpu: { latency: { lane: latency[2], compared: latency } } }).items[0].text,
    "조작하고 0.15초 늦게 반응해도 괜찮음",
  );
  for (const criterion of ["fps", "latency", "pacing"]) assert.doesNotMatch(item("gpu", criterion).text, /ms|프레임/);
  // 예전 기록(직접 설정 · 항목 미상)은 지금 문장 그대로다.
  for (const criterion of ["custom", "unknown"])
    assert.match(item("gpu", criterion).text, /^프레임 간격 평균 \d+\.\d ms · 입력→프레임 \d+ ms 정도의 움직임이면 충분$/);
  // condition · value는 모든 항목에서 그대로다.
  for (const x of items.filter((x) => x.id === "gpu")) {
    const lane = choices.gpu[x.criterion].lane;
    assert.equal(x.condition, gpuLaneLabel(lane));
    assert.equal(x.value, gpuLaneStats(cfg, lane).intervalMeanMs.value);
    assert.equal("detail" in x, false);
  }

  // 메모리: 필요한 양과 남는(모자란) 양.
  const fit = memoryComparison(cfg, workspace, [16]);
  assert.deepEqual(item("memory"), {
    id: "memory", class: "Illustrative", condition: "16GB", value: fit.totalGb,
    text: `고른 앱을 함께 열면 약 ${fit.totalGb}GB 필요 · 16GB면 ${fit.rows[0].remainingGb.value}GB 남음`,
  });
  assert.equal(item("memory").text, "고른 앱을 함께 열면 약 11.8GB 필요 · 16GB면 4.2GB 남음");
  const heavy = { open: ["browser", "photo", "video", "game"], data: [], overrides: {} };
  const over = memoryComparison(cfg, heavy, [16]);
  assert.equal(over.rows[0].fits, false);
  assert.equal(
    experienceSummary(cfg, { memory: { capacityGb: 16, workspace: heavy } }).items[0].text,
    `고른 앱을 함께 열면 약 ${over.totalGb}GB 필요 · 16GB면 ${over.rows[0].overGb.value}GB 모자람`,
  );

  // 저장 공간: 용량과 옮기기를 " · "로 잇는다.
  assert.deepEqual(item("storage"), {
    id: "storage", class: "Illustrative", condition: "512GB · 1500 MB/s", value: 457,
    text: "512GB에 내 파일을 넣고 457GB 남음 · 45GB 옮기기에 30.0초면 충분",
  });
  assert.equal(
    experienceSummary(cfg, { storage: { capacityGb: 1000, lib: ["apps", "photos"] } }).items[0].text,
    "1TB에 내 파일을 넣고 945GB 남음",
  );
  // 실제 제품의 성능이나 구매 추천이 아니라는 안내는 그대로다.
  assert.equal(note, "가상 조건에서 내가 충분하다고 느낀 기준입니다. 실제 제품의 성능이나 구매 추천이 아닙니다.");
});

test("Summary: copy-only criterion reports time independently of storage capacity", () => {
  const copy = { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] };
  const lib = ["game", "game", "game", "game", "game", "game"];
  const [copyOnly] = experienceSummary(cfg, { storage: { lib, copy } }).items;
  assert.deepEqual(copyOnly, {
    id: "storage", class: "Illustrative", condition: "1500 MB/s", value: 30,
    text: "45GB 옮기기에 30.0초면 충분",
  });
  const [capacityOnly] = experienceSummary(cfg, { storage: { capacityGb: 512, lib } }).items;
  assert.equal(capacityOnly.condition, "512GB");
  assert.match(capacityOnly.text, /2GB 남음/);
  const [both] = experienceSummary(cfg, { storage: { capacityGb: 512, lib, copy } }).items;
  assert.equal(both.condition, "512GB · 1500 MB/s");
  assert.equal(both.text, `${capacityOnly.text} · 45GB 복사는 용량 부족`);
});

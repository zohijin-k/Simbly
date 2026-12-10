#!/usr/bin/env node
// Builds v3/data/evidence/registry.json from preserved raw measurements (read-only).
// Deterministic: same inputs -> byte-identical output (checked by tests/evidence.test.mjs).
//
//   node v3/tools/build-evidence.mjs            write registry
//   node v3/tools/build-evidence.mjs --check    exit 1 if the committed registry is stale
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join as pathJoin, relative } from "node:path";
import { observe, calibrate, predictAll, MODEL_B, toScenario } from "../lab/xplat/analysis/models.mjs";
import { median, cv } from "../../engine/core.mjs";
import { blenderRecordsFromRecording } from "../engine/blender-engine.mjs";

import { relocatedPath, historicalPath } from "../paths.mjs";
const ROOT = pathJoin(dirname(fileURLToPath(import.meta.url)), "..", "..");
const join = (base, ...parts) => base === ROOT
  ? pathJoin(base, relocatedPath(pathJoin(...parts)))
  : pathJoin(base, ...parts);
const OUT = join(ROOT, "v3/data/evidence/registry.json");
const rel = (p) => historicalPath(relative(ROOT, p).split("\\").join("/"));
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const baseline = readJson(join(ROOT, "v3/validation/PRESERVATION_BASELINE.json"));

function verified(path) {
  const abs = join(ROOT, path);
  const actual = sha(abs);
  const expected = baseline.preservedFiles[path];
  if (expected && expected !== actual) throw Error(`${path}: SHA256 mismatch (expected ${expected}, got ${actual})`);
  return { path, sha256: actual, json: readJson(abs) };
}

const RIGHTS_OWN = {
  owner: "project owner",
  basis: "Self-generated measurement on an owned device with self-authored kernels",
  internalUse: "permitted",
  publicRedistribution: "pending owner decision (no license selected for this repository)",
};
const C_SCENARIOS = ["C-p8-b0", "C-p8-b2", "C-p8-b4", "C-p8-b8", "C-p4-b0", "C-p4-b4"];
const condOf = (id) => {
  const m = /^C-p(\d+)-b(\d+)$/.exec(id);
  return { workers: Number(m[1]), background: Number(m[2]) };
};
const ape = (p, m) => Math.abs(p - m) / m;
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return { n: xs.length, values: xs, median: median(xs), min: s[0], max: s.at(-1), cv: cv(xs) };
};
const round = (x, d = 6) => (x === null ? null : Number(x.toFixed(d)));
const summarize = (rows) =>
  rows.length
    ? { n: rows.length, medianApe: round(median(rows.map((r) => r.ape))), maxApe: round(Math.max(...rows.map((r) => r.ape))), worst: rows.reduce((a, b) => (b.ape > a.ape ? b : a)).id }
    : null;

const records = [];
const sources = [];

// ------------------------------------------------------------- experience validations (EVP-n, Simbly 3.0)
const EVP = {};
for (const n of [1, 2]) {
  const f = join(ROOT, `v3/results/evp${n}-measurement-evaluation.json`);
  if (existsSync(f)) {
    EVP[n] = readJson(f);
    sources.push({ path: rel(f), sha256: sha(f), role: `EVP-${n} evaluation` });
  }
}
const evpByMeasurement = new Map(Object.values(EVP).map((e) => [e.measurement.file, e]));

// ------------------------------------------------------------- devices
const DEVICES = {
  R1: {
    id: "R1",
    label: "기준 기기 R1",
    plain: "노트북 · 성능 코어 4 + 효율 코어 4 · 16 GB 통합 메모리 · 팬 없음",
    identity: "Apple MacBook Air (Mac14,2, Apple M2), macOS 26.6.2, Node v26.13.1",
    topology: { P: 4, E: 4, logical: 8 },
  },
  R2: {
    id: "R2",
    label: "기준 기기 R2",
    plain: "노트북 · 성능 코어 2 + 효율 코어 8 (12 스레드) · 16 GB LPDDR4x",
    identity: "Samsung Galaxy Book3 (Intel Core i7-1355U), Windows 11 Home 25H2, Node v26.13.1",
    topology: { P: 2, E: 8, logical: 12 },
  },
};

function deviceSession({ device, protocolFile, measurementFile, session, role, preference, deviation }) {
  const proto = verified(protocolFile);
  const meas = verified(measurementFile);
  sources.push({ path: proto.path, sha256: proto.sha256, role: "protocol" }, { path: meas.path, sha256: meas.sha256, role: `measurement ${device} ${session}` });
  const o = observe(proto.json, meas.json.runs);
  const protocolId = proto.json.id;
  for (const sc of C_SCENARIOS) {
    const ob = o[sc];
    records.push({
      id: `m.${device.toLowerCase()}.${session}.${sc}`,
      kind: "measurement",
      class: "Measured",
      device,
      workload: "render-tile-32",
      condition: condOf(sc),
      metric: "jobSeconds",
      metricLabel: "작업 완료 시간 (첫 타일 시작 신호 → 마지막 타일 완료)",
      unit: "s",
      stats: stats(ob.values),
      timeline: null,
      timelineNote: "타일별 시작·종료 시각은 이 측정에서 기록하지 않음 (완료 시간만 기록)",
      preference,
      source: { path: meas.path, sha256: meas.sha256, protocol: protocolId, protocolSha256: proto.sha256, scenario: sc, session, role },
      environment: { identity: DEVICES[device].identity, power: "AC", runtime: "Node worker_threads" },
      deviation: deviation ?? null,
      scope: "자체 제작 정수 연산 커널의 32타일 풀 작업. 이 기기에서만 유효. 실제 프로그램·다른 CPU로 일반화하지 않음.",
      rights: RIGHTS_OWN,
      uncertainty: { cv: round(ob.cv), n: ob.values.length, note: "같은 세션 5회 반복의 변동계수. 세션 간 변동은 별도." },
    });
  }
  return { o, proto, meas };
}

function modelRecord({ device, o, proto, meas, splitHeldOut, preregistered }) {
  const cal = calibrate(o, DEVICES[device].topology, proto.json);
  const hw = cal.hw[MODEL_B];
  const pred = predictAll(proto.json, cal);
  const rows = proto.json.scenarios
    .filter((s) => splitHeldOut(s.id))
    .map((s) => ({ id: s.id, family: s.id[0], ape: ape(pred[s.id][MODEL_B], o[s.id].median) }));
  const families = {};
  for (const f of [...new Set(rows.map((r) => r.family))].sort()) families[f] = summarize(rows.filter((r) => r.family === f));
  const heldOut = summarize(rows);
  const pass = heldOut.medianApe <= 0.1 && heldOut.maxApe <= 0.2;
  const status = pass ? "preregistered-pass" : "preregistered-fail";
  // Check that our reuse reproduces the v2 render-job prediction for the pool scenario exactly.
  const c0 = toScenario(proto.json.scenarios.find((s) => s.id === "C-p8-b0"), cal.work);
  return {
    id: `model.${device.toLowerCase()}.B`,
    kind: "model",
    class: pass ? "Modeled" : "Unknown",
    device,
    engine: "simbly-sim-0.1.0",
    modelName: "Model B (protocol-2 M4 structure)",
    hardware: { pCores: hw.pCores, eCores: hw.eCores, pSpeed: hw.pSpeed.map((x) => round(x, 9)), eSpeed: round(hw.eSpeed, 9), streamRatePerSpeed: round(hw.streamRatePerSpeed, 3), memoryBandwidth: round(hw.memoryBandwidth, 3) },
    work: { tile: round(cal.work.tile, 9), compute: 1 },
    policy: "fairShare",
    scenarioCheck: { scenario: "C-p8-b0", tiles: c0.jobs[0].tiles, workers: c0.jobs[0].workers },
    calibration: {
      source: { path: meas.path, sha256: meas.sha256, protocol: proto.json.id, protocolSha256: proto.sha256 },
      recipe: "lab/v2/xplat/analysis/models.mjs calibrate() — reused unchanged",
      conditions: cal.conditions[MODEL_B],
    },
    validation: {
      status,
      preregistered,
      criterion: "held-out median APE <= 10% AND max APE <= 20%",
      heldOut,
      families,
      familyNote: "계열별 수치는 사후 분할(post-hoc slice)이며 판정에 쓰지 않는다. 판정은 전체 보류 시나리오 기준.",
    },
    scope: `기기 ${device}, 자체 제작 커널, 2초 이내 작업. 다른 CPU·실제 프로그램·장시간 발열은 범위 밖.`,
    rights: RIGHTS_OWN,
  };
}

// R1 · Apple M2 · protocol-2 run 2 (confirmatory) and run 1 (exploratory)
const p2 = readJson(join(ROOT, "lab/v2/measure/protocol-v2.json"));
const training = new Set(p2.split.training);
const r1 = deviceSession({ device: "R1", protocolFile: "lab/v2/measure/protocol-v2.json", measurementFile: "lab/v2/results/measurements-m2-run2.json", session: "v2run2", role: "confirmatory", preference: 2 });
deviceSession({ device: "R1", protocolFile: "lab/v2/measure/protocol-v2.json", measurementFile: "lab/v2/results/measurements-m2-run1.json", session: "v2run1", role: "exploratory (protocol-1 session, re-observed)", preference: 1 });
records.push(modelRecord({ device: "R1", ...r1, splitHeldOut: (id) => !training.has(id), preregistered: { protocol: "simbly-v2-feasibility-protocol-2", file: "lab/v2/measure/protocol-v2.json" } }));

// R2 · i7-1355U · xplat-protocol-1 session 1 (confirmatory) and session 2 (replication)
const WIN = "lab/v2/xplat/results/devices/win-20261129-144502Z";
const r2 = deviceSession({ device: "R2", protocolFile: `${WIN}/protocol.json`, measurementFile: `${WIN}/session-1.measurement.json`, session: "xs1", role: "confirmatory", preference: 2 });
deviceSession({
  device: "R2",
  protocolFile: `${WIN}/protocol.json`,
  measurementFile: `${WIN}/session-2.measurement.json`,
  session: "xs2",
  role: "replication",
  preference: 1,
  deviation: "telemetry-missing after order 4 (power-unverified for orders 0-4); see feasibility-gate-reassessment-xplat-1.json",
});
const calSet = new Set(["A-c1", "A-c2", "A-c10", "B-s1", "B-s8", "P-t1"]);
records.push(modelRecord({ device: "R2", ...r2, splitHeldOut: (id) => !calSet.has(id), preregistered: { protocol: "simbly-v2-xplat-protocol-1", file: `${WIN}/protocol.json` } }));

// ------------------------------------------------------------- device facts and direct metrics
function directMetrics(device, o, proto, meas) {
  const STREAM = proto.json.units.stream.bytes * proto.json.units.stream.passes;
  const { P, E } = DEVICES[device].topology;
  const src = (scenario) => ({ path: meas.path, sha256: meas.sha256, protocol: proto.json.id, protocolSha256: proto.sha256, scenario });
  const base = { kind: "device-fact", class: "Measured", device, rights: RIGHTS_OWN };
  records.push(
    { ...base, id: `fact.${device.toLowerCase()}.single-thread`, metric: "cpu.singleThreadCUps", unit: "CU/s", value: round(1 / o["A-c1"].median, 6), source: src("A-c1"), scope: "자체 연산 커널 1개 단독 실행 처리량 (1 CU = 커널 1회)." },
    { ...base, id: `fact.${device.toLowerCase()}.all-core`, metric: "cpu.allCoreCUps", unit: "CU/s", value: round(o[`A-c${P + E}`].rateSumMedian, 6), source: src(`A-c${P + E}`), scope: `연산 커널 ${P + E}개 동시 실행 시 처리량 합.` },
    { ...base, id: `fact.${device.toLowerCase()}.stream-bandwidth`, metric: "memory.streamGBps", unit: "GB/s", value: round((o["B-s8"].rateSumMedian * STREAM) / 1e9, 3), source: src("B-s8"), scope: "자체 순차 읽기 커널 8개 동시 실행 처리량 합. 제조사 대역폭 사양이 아님." },
  );
}
directMetrics("R1", r1.o, r1.proto, r1.meas);
directMetrics("R2", r2.o, r2.proto, r2.meas);

const m2env = r1.meas.json.environment.before;
records.push({
  id: "fact.r1.topology",
  kind: "device-fact",
  class: "Measured",
  device: "R1",
  metric: "topology",
  value: { performanceCores: m2env.performanceCores, efficiencyCores: m2env.efficiencyCores, logicalThreads: 8, memoryGB: m2env.memoryBytes / 2 ** 30, memoryType: "unified LPDDR5 (not measured; Unknown)", gpuType: "integrated" },
  source: { path: r1.meas.path, sha256: r1.meas.sha256, protocol: "simbly-v2-feasibility-protocol-2", field: "environment.before (sysctl)" },
  scope: "측정 시점 OS가 보고한 값.",
  rights: RIGHTS_OWN,
});
const winMeta = verified(`${WIN}/metadata.json`);
sources.push({ path: winMeta.path, sha256: winMeta.sha256, role: "metadata R2" });
const f = winMeta.json.fields ?? winMeta.json;
const val = (k) => f[k]?.value ?? null;
const topo = val("topology") ?? {};
records.push({
  id: "fact.r2.topology",
  kind: "device-fact",
  class: "Measured",
  device: "R2",
  metric: "topology",
  value: {
    performanceCores: topo.performanceCores ?? 2,
    efficiencyCores: topo.efficiencyCores ?? 8,
    logicalThreads: val("logicalProcessors") ?? 12,
    memoryGB: (val("memoryCapacityBytes") ?? 0) / 2 ** 30,
    memoryType: "LPDDR4x 4267 MT/s (SMBIOS)",
    gpuType: "integrated",
  },
  source: { path: winMeta.path, sha256: winMeta.sha256, protocol: "simbly-v2-xplat-protocol-1", field: "metadata fields (Windows CIM/SMBIOS)" },
  scope: "측정 키트가 수집한 하드웨어 메타데이터.",
  rights: RIGHTS_OWN,
});

// ------------------------------------------------------------- v3 tile recordings (optional, newest evidence)
const recDir = join(ROOT, "v3/data/measurements");
for (const file of existsSync(recDir) ? readdirSync(recDir).filter((x) => x.endsWith(".json")).sort() : []) {
  const path = rel(join(recDir, file));
  const doc = readJson(join(ROOT, path));
  if (doc.schema !== "simbly-v3-tile-recording-1") continue;
  const digest = sha(join(ROOT, path));
  sources.push({ path, sha256: digest, role: `measurement ${doc.device} ${doc.session}` });
  const conforming = doc.conformance?.conforming === true;
  const evaluation = evpByMeasurement.get(path) ?? null;
  const repeatabilityPass = evaluation?.V2?.pass === true;
  const quality = evaluation
    ? { protocol: evaluation.protocol.id, repeatability: repeatabilityPass ? "pass" : "fail", repeatabilityFraction: evaluation.V2.fraction, sessionStabilityVsV2: evaluation.V3.pass ? "pass" : "fail", maxSessionDelta: round(evaluation.V3.maxAbsDelta) }
    : { protocol: doc.protocol, repeatability: "not-evaluated" };
  for (const sc of doc.scenarios.filter((x) => /^C-p\d+-b\d+$/.test(x.id))) {
    const runs = doc.runs.filter((r) => r.scenario === sc.id);
    if (!runs.length) continue;
    const xs = runs.map((r) => r.jobSeconds);
    const med = median(xs);
    const rep = runs.reduce((a, b) => (Math.abs(b.jobSeconds - med) < Math.abs(a.jobSeconds - med) ? b : a));
    records.push({
      id: `m.${doc.device.toLowerCase()}.${doc.session}.${sc.id}`,
      kind: "measurement",
      class: "Measured",
      device: doc.device,
      workload: "render-tile-32",
      condition: condOf(sc.id),
      metric: "jobSeconds",
      metricLabel: "작업 완료 시간 (시작 신호 → 마지막 타일 완료)",
      unit: "s",
      stats: stats(xs),
      timeline: { rep: rep.rep, tiles: rep.tiles.map((t) => ({ tile: t.tile, worker: t.worker, start: round(t.start), end: round(t.end) })) },
      timelineNote: "중앙값에 가장 가까운 반복의 타일별 실측 시작·종료 시각",
      preference: !conforming ? 0 : repeatabilityPass ? 3 : 0.5,
      quality,
      sessionDate: doc.startedAt,
      source: { path, sha256: digest, protocol: doc.protocol, protocolSha256: doc.protocolSha256, scenario: sc.id, session: doc.session, role: `${doc.protocol ?? "EVP"} measurement` },
      environment: doc.environment,
      deviation: conforming ? null : doc.conformance?.reasons?.join("; ") ?? "non-conforming",
      scope: "자체 제작 정수 연산 커널의 32타일 풀 작업. 이 기기·이 세션에서만 유효.",
      rights: RIGHTS_OWN,
      uncertainty: { cv: round(cv(xs)), n: xs.length, note: "같은 세션 반복의 변동계수." },
    });
  }
}

// EVP-1 V1 failure action (pre-registered) and EVP-2 restoration rule.
{
  const m = records.find((r) => r.id === "model.r1.B");
  m.experienceValidations = Object.entries(EVP).map(([n, e]) => ({ protocol: e.protocol.id, criterion: "V1-task-completion-reproduction", pass: e.V1.pass, medianApe: round(e.V1.medianApe), maxApe: round(e.V1.maxApe), file: `v3/results/evp${n}-measurement-evaluation.json` }));
  const evp1Fail = EVP[1]?.V1?.pass === false;
  const evp2Pass = EVP[2]?.V1?.pass === true;
  if (evp1Fail && !evp2Pass) {
    m.class = "Unknown";
    m.classReason = "EVP-1 V1 FAIL — render-job model outputs downgraded to Unknown (pre-registered failure action).";
  } else if (evp1Fail && evp2Pass) {
    m.classReason = "EVP-1 V1 FAIL, EVP-2 V1 PASS — restored under the EVP-2 registered rule; both disclosed.";
  }
}

// ------------------------------------------------------------- development task recordings (DEV-1, real tsc runs)
const WORKLOADS_META = {};
{
  const evalFile = join(ROOT, "v3/results/dev1-evaluation.json");
  const evaluation = existsSync(evalFile) ? readJson(evalFile) : null;
  if (evaluation) sources.push({ path: rel(evalFile), sha256: sha(evalFile), role: "DEV-1 evaluation" });
  const manifestPath = "v3/workloads/dev-tsc/manifest.json";
  const manifest = existsSync(join(ROOT, manifestPath)) ? readJson(join(ROOT, manifestPath)) : null;
  for (const file of existsSync(recDir) ? readdirSync(recDir).filter((x) => /^r1-dev\d+-a\d+\.json$/.test(x)).sort() : []) {
    const path = rel(join(recDir, file));
    const doc = readJson(join(ROOT, path));
    if (doc.schema !== "simbly-v3-dev-recording-1") continue;
    const digest = sha(join(ROOT, path));
    sources.push({ path, sha256: digest, role: `measurement ${doc.device} ${doc.session}` });
    const judged = evaluation?.measurement?.file === path;
    const conforming = doc.conformance?.conforming === true;
    if (judged) {
      WORKLOADS_META["dev-tsc"] = {
        id: "dev-tsc",
        fixtureSha256: doc.workload.fixtureSha256,
        fixture: manifest ? { files: manifest.files.map((f) => ({ path: f.path, lines: f.lines })), totals: manifest.totals, origin: manifest.origin } : null,
        typescript: doc.environment.tools.typescript,
        typesNode: doc.environment.tools.typesNode,
        node: doc.environment.tools.node,
        harness: doc.environment.harness,
        scenarios: doc.workload.scenarios,
        command: doc.runs[0]?.command ?? null,
        recordedSession: doc.session,
      };
      if (evaluation.D4?.pass)
        records.push({
          id: "fact.r1.ecore-clamp",
          kind: "device-fact",
          class: "Measured",
          device: "R1",
          metric: "execution-profile",
          value: { profile: "ecore-clamp", performanceCores: 0, efficiencyCores: 4, probeRatio: round(evaluation.D4.ratio, 4) },
          source: { path, sha256: digest, protocol: doc.protocol, protocolSha256: doc.protocolSha256, field: "probes (DEV-1 D4)" },
          scope: "macOS QoS background clamp로 실행하면 단일 연산이 기본 실행보다 느려짐(D4 비율)을 이 기기에서 확인. 실제 코어 배치는 직접 관측하지 않음(간접 확인). 효율 코어 4개짜리 실제 PC와 같다는 검증 아님.",
          rights: RIGHTS_OWN,
        });
    }
    const quality = judged
      ? { protocol: doc.protocol, repeatability: evaluation.D1.pass ? "pass" : "fail", outputDeterminism: evaluation.D2.pass ? "pass" : "fail" }
      : { protocol: doc.protocol, repeatability: "not-evaluated" };
    const groups = new Map();
    for (const r of doc.runs) {
      const k = `${r.scenario}.${r.profile}.b${r.background}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    for (const [k, runs] of [...groups.entries()].sort()) {
      const xs = runs.map((r) => r.wallSeconds);
      const med = median(xs);
      const rep = runs.reduce((a, b) => (Math.abs(b.wallSeconds - med) < Math.abs(a.wallSeconds - med) ? b : a));
      const cellEval = judged ? evaluation.D1.cells.find((c) => c.scenario === rep.scenario && c.profile === rep.profile && c.background === rep.background) : null;
      const ids = runs[0].phases.map((p) => p.id);
      records.push({
        id: `m.r1.${doc.session}.${k}`,
        kind: "measurement",
        class: "Measured",
        device: doc.device,
        workload: "dev-tsc",
        condition: { scenario: rep.scenario, profile: rep.profile, background: rep.background },
        metric: "wallSeconds",
        metricLabel: "빌드 시간 (tsc 프로세스 시작 → 종료)",
        unit: "s",
        stats: stats(xs),
        phaseMedians: Object.fromEntries(ids.map((id) => [id, round(median(runs.map((r) => { const p = r.phases.find((x) => x.id === id); return p.end - p.start; })))])),
        timeline: {
          run: rep.rep,
          wallSeconds: round(rep.wallSeconds),
          phases: rep.phases.map((p) => ({ id: p.id, label: p.label, start: round(p.start), end: round(p.end) })),
          events: rep.events.map((e) => ({ ...e, t: round(e.t) })),
          log: rep.log,
          command: rep.command,
        },
        timelineNote: "중앙값에 가장 가까운 반복의 실제 기록. 단계 경계는 tsc --extendedDiagnostics 타이머(10 ms 단위).",
        preference: !conforming ? 0 : judged ? (cellEval?.pass ? 3 : 1) : 0.5,
        quality: { ...quality, cellCv: round(cv(xs)), cellRepeatability: cellEval ? (cellEval.pass ? "pass" : "fail") : "not-evaluated" },
        sessionDate: doc.startedAt,
        source: { path, sha256: digest, protocol: doc.protocol, protocolSha256: doc.protocolSha256, scenario: k, session: doc.session, role: judged ? "DEV-1 judged attempt" : "DEV-1 attempt" },
        environment: { identity: doc.environment.identity, power: "AC", runtime: `Node ${doc.environment.tools.node} child process · TypeScript ${doc.environment.tools.typescript}`, profile: doc.profiles[rep.profile] },
        deviation: conforming ? null : doc.conformance?.reasons?.join("; ") ?? "non-conforming",
        scope: "이 기기(R1)에서 고정된 이 프로젝트를 이 tsc 버전으로 빌드한 시간. 다른 프로젝트·버전·기기로 일반화하지 않음.",
        rights: { ...RIGHTS_OWN, basis: "Self-generated measurement on an owned device; input is this repository's own code; TypeScript (Apache-2.0) run unmodified" },
        uncertainty: { cv: round(cv(xs)), n: xs.length, note: "같은 세션 반복의 변동계수. tsc 단계 타이머 해상도 10 ms." },
      });
    }
  }
}

// ------------------------------------------------------------- Blender recordings (BLD-1, real Blender 4.5.17 runs)
// Values only from the judged (first conforming) attempt; presets that failed B2 are kept for audit with a deviation
// (never shown). Non-conforming attempts are kept for audit (preference 0). The registry carries no images.
{
  const evalFile = join(ROOT, "v3/results/bld1-evaluation.json");
  const evaluation = existsSync(evalFile) ? readJson(evalFile) : null;
  if (evaluation) sources.push({ path: rel(evalFile), sha256: sha(evalFile), role: "BLD-1 evaluation" });
  for (const file of existsSync(recDir) ? readdirSync(recDir).filter((x) => /^r1-bld1-a\d+\.json$/.test(x)).sort() : []) {
    const path = rel(join(recDir, file));
    const doc = readJson(join(ROOT, path));
    if (doc.schema !== "simbly-v3-blender-recording-1") continue;
    const digest = sha(join(ROOT, path));
    sources.push({ path, sha256: digest, role: `measurement ${doc.device} ${doc.session}` });
    const judged = evaluation?.measurement?.file === path;
    const conforming = doc.conformance?.conforming === true;
    if (judged)
      WORKLOADS_META["blender-scene"] = { id: "blender-scene", sceneSha256: doc.workload.sceneSha256, blender: { version: doc.blender.version, buildHash: doc.blender.buildHash, binarySha256: doc.blender.binarySha256 }, presets: doc.workload.presets, fixedSettings: doc.workload.fixedSettings, device: "CPU", recordedSession: doc.session, outputsDir: doc.outputsDir };
    for (const rec of blenderRecordsFromRecording(doc, { path, sha256: digest })) {
      const c = rec.condition;
      const b2 = judged ? evaluation.B2.presets[c.preset]?.pass === true : null;
      const cell = judged ? evaluation.B1.cells.find((x) => x.preset === c.preset && x.background === c.background) : null;
      rec.source.role = judged ? "BLD-1 judged attempt" : "BLD-1 attempt";
      rec.preference = !conforming ? 0 : judged ? (b2 ? (cell?.pass ? 3 : 1) : 0) : 0.5;
      if (judged && !b2) rec.deviation = "BLD-1 B2 FAIL for this preset (output not reproducible) — kept for audit, not shown";
      rec.quality = judged
        ? { protocol: doc.protocol, repeatability: evaluation.B1.pass ? "pass" : "fail", outputDeterminism: b2 ? "pass" : "fail", cellCv: rec.quality.cellCv, cellRepeatability: cell ? (cell.pass ? "pass" : "fail") : "not-evaluated" }
        : { ...rec.quality, repeatability: "not-evaluated" };
      if (judged) rec.outputImage = b2 ? `${doc.outputsDir}/${c.preset}.png` : null;
      records.push(rec);
    }
  }
}

// ------------------------------------------------------------- illustrative packs and frame conditions
const r1m = records.find((r) => r.id === "model.r1.B");
const ILL_RIGHTS = { owner: "project owner", basis: "designer-assigned virtual setting", internalUse: "permitted", publicRedistribution: "pending owner decision" };
const p1 = r1m.hardware.pSpeed[0],
  pAll = r1m.hardware.pSpeed.at(-1);
const lerp = (n) => Array.from({ length: n }, (_, i) => round(n > 1 ? p1 + ((pAll - p1) * i) / (n - 1) : p1, 9));
records.push(
  {
    id: "ill.pack.essential-4",
    kind: "illustrative",
    class: "Illustrative",
    description: "성능 코어 4개, 효율 코어 없음. R1 보정값의 성능 코어 속도표를 그대로 쓰고 효율 코어만 제거한 가상 구성.",
    hardware: { pCores: 4, eCores: 0, pSpeed: r1m.hardware.pSpeed, eSpeed: 0, streamRatePerSpeed: r1m.hardware.streamRatePerSpeed, memoryBandwidth: r1m.hardware.memoryBandwidth },
    work: { tile: r1m.work.tile, compute: 1 },
    policy: "fairShare",
    derivedFrom: "model.r1.B",
    scope: "존재하는 기기가 아님. 코어 구성 차이의 원리를 보여주는 예시.",
    rights: ILL_RIGHTS,
  },
  {
    id: "ill.pack.performance-16",
    kind: "illustrative",
    class: "Illustrative",
    description: "성능 코어 8 + 효율 코어 8. R1의 단일·전체 코어 속도비를 8코어로 선형 연장하고 효율 코어 속도는 R1 값을 사용한 가상 구성. 메모리 대역폭 90 GB/s는 지정값.",
    hardware: { pCores: 8, eCores: 8, pSpeed: lerp(8), eSpeed: r1m.hardware.eSpeed, streamRatePerSpeed: r1m.hardware.streamRatePerSpeed, memoryBandwidth: 90e9 },
    work: { tile: r1m.work.tile, compute: 1 },
    policy: "fairShare",
    derivedFrom: "model.r1.B",
    scope: "존재하는 기기가 아님. 구매 권장 사양으로 검증되지 않음.",
    rights: ILL_RIGHTS,
  },
  {
    id: "ill.pack.physical",
    kind: "illustrative",
    class: "Illustrative",
    description: "예시 사양팩의 물리 사양(코어 수, 메모리 용량)은 설계자가 지정한 값.",
    scope: "가상 프로파일.",
    rights: ILL_RIGHTS,
  },
  {
    id: "ill.frame-conditions",
    kind: "illustrative",
    class: "Illustrative",
    description: "프레임 조건(목표 FPS, 흔들림, 끊김, 추가 입력 지연)은 체감 원리를 보여주기 위해 지정한 값. 특정 게임·GPU의 성능이 아님.",
    scope: "브라우저가 표시할 수 있는 범위 안에서만 재현. 디스플레이 주사율 초과 조건은 표현 불가로 표시.",
    rights: ILL_RIGHTS,
  },
);

const doc = {
  schema: "simbly-evidence-registry-1",
  generatedBy: "v3/tools/build-evidence.mjs",
  engine: "simbly-sim-0.1.0",
  devices: DEVICES,
  workloads: WORKLOADS_META,
  sources: sources.filter((s, i, a) => a.findIndex((x) => x.path === s.path) === i),
  records,
};
const text = JSON.stringify(doc, null, 1) + "\n";
if (process.argv.includes("--check")) {
  const cur = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (cur !== text) {
    console.error("registry.json is stale — run node v3/tools/build-evidence.mjs");
    process.exit(1);
  }
  console.log("registry.json is up to date");
} else {
  writeFileSync(OUT, text);
  const m = (id) => records.find((r) => r.id === id).validation;
  console.log(`wrote ${rel(OUT)}: ${records.length} records`);
  for (const id of ["model.r1.B", "model.r2.B"]) console.log(id, m(id).status, JSON.stringify(m(id).heldOut), "C:", JSON.stringify(m(id).families.C));
}

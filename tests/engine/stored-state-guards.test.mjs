// 저장된 기록(localStorage)을 복원하는 경로와 2026-12-13에 엔진 입구에 더한 검사(용량 · 복사 크기 · 입력 기록의 유한성)가
// 서로 부딪히지 않는지 확인한다. 예전 형식이나 비정상 값이 저장돼 있어도
//   decodeState → validateServiceReferences → 화면이 부르는 엔진 함수
// 순서에서 예외가 나지 않아야 하고, 고친 값은 원본 백업을 요청해야 한다.
import test from "node:test";
import assert from "node:assert/strict";
import { fixture, defaults, config, catalog } from "./configuration-fixture.mjs";
import { decodeState, validateServiceReferences } from "../../engine/configuration/state-codec.mjs";
import {
  experienceSummary,
  memoryComparison,
  storageUsage,
  copyComparison,
  capacityUnits,
  createInputLog,
  logInput,
  createLane,
  gpuCondition,
  inputFingerprint,
  createInputFingerprinter,
} from "../../engine/experience.mjs";
import { createGpuDemoLog } from "../../web/components/gpu-demo.js";

/** JSON에는 NaN · Infinity를 쓸 수 없지만 1e309 같은 큰 지수는 JSON.parse가 Infinity로 읽는다. */
const INF = "__INF__";
const raw = (state) => JSON.stringify(state).replaceAll(`"${INF}"`, "1e309");

/** 화면이 저장 기록을 읽은 뒤 부르는 엔진 함수를 같은 인자로 부른다(web/views/common.js memoryCapacities, storage-model.js 등). */
function renderLikeScreens(service) {
  const focus = service.memory.focusCap;
  const memCaps = [...new Set([...config.memory.capacities, ...(Number.isFinite(focus) && focus > 0 ? [focus] : [])])];
  memoryComparison(config, service.memory.workspace, memCaps);
  const extra = service.storage.extraCap;
  for (const cap of new Set([...config.storage.capacitiesGb, ...(extra ? [extra] : []), service.storage.capacityGb])) {
    storageUsage(config, service.storage.lib, cap);
    capacityUnits(config, cap);
  }
  const size = config.storage.copySizes.find((c) => c.id === service.storage.copy);
  copyComparison(config, { sizeGb: size.gb, capacityGb: service.storage.capacityGb, lib: service.storage.lib });
  experienceSummary(config, service.choices);
  for (const item of service.configuration.archive)
    if (item.kind === "service-choices") experienceSummary(config, item.snapshot);
}

function restore(text) {
  const { state, issues, needsBackup } = decodeState(text, defaults());
  const refIssues = validateServiceReferences(state.service, config, catalog);
  assert.doesNotThrow(() => renderLikeScreens(state.service));
  return { state, issues: [...issues, ...refIssues], needsBackup };
}

const BAD_NUMBERS = [INF, -1, 0, "512", null, true, 1e7, [], {}];

const FIELDS = {
  "storage.capacityGb": (d, v) => (d.service.storage.capacityGb = v),
  "storage.extraCap": (d, v) => (d.service.storage.extraCap = v),
  "memory.focusCap": (d, v) => (d.service.memory.focusCap = v),
  "choices.memory.capacityGb": (d, v) =>
    (d.service.choices.memory = { capacityGb: v, workspace: { open: ["browser"], data: [], overrides: {} } }),
  "choices.storage.capacityGb": (d, v) => (d.service.choices.storage = { capacityGb: v, lib: ["apps"] }),
  "choices.storage.copy.sizeGb": (d, v) =>
    (d.service.choices.storage = { copy: { sizeGb: v, speedMBps: 1500, compared: [500, 1500, 3000] } }),
  "choices.storage.copy.speedMBps": (d, v) =>
    (d.service.choices.storage = { copy: { sizeGb: 45, speedMBps: v, compared: [500, 1500, 3000] } }),
  "archive storage snapshot": (d, v) =>
    (d.service.configuration.archive = [{ id: "a", kind: "service-choices", snapshot: { storage: { capacityGb: v, lib: [] } } }]),
  "workspace override": (d, v) => (d.service.memory.workspace.overrides = { browser: v }),
};

for (const [field, set] of Object.entries(FIELDS))
  test(`저장 기록 복원: ${field}에 비정상 값이 있어도 화면 계산이 멈추지 않고 원본 백업을 요청한다`, () => {
    for (const v of BAD_NUMBERS) {
      // focusCap · extraCap · 아카이브의 null은 "고르지 않음"이라 정상이다.
      if (v === null && ["storage.extraCap", "memory.focusCap"].includes(field)) continue;
      // 앱 사용량 직접 수정은 0GB도 허용한다(0 ~ 64).
      if (v === 0 && field === "workspace override") continue;
      const d = defaults();
      set(d, v);
      const r = restore(raw(d));
      assert.equal(r.needsBackup || r.issues.length > 0, true, `${field} = ${JSON.stringify(v)}`);
    }
  });

test("저장 기록 복원: 정상 값 경계(용량 0.01 · 1,000,000GB, 복사 0.01GB)는 그대로 읽고 계산한다", () => {
  const d = defaults();
  d.service.storage.capacityGb = 1000000;
  d.service.memory.focusCap = 0.01;
  d.service.choices.storage = { capacityGb: 0.01, lib: [], copy: { sizeGb: 0.01, speedMBps: 500, compared: [500, 1500, 3000] } };
  const r = restore(raw(d));
  assert.deepEqual(r.issues, []);
  assert.equal(r.state.service.storage.capacityGb, 1000000);
  assert.equal(r.state.service.choices.storage.copy.sizeGb, 0.01);
});

test("저장 기록 복원: 예전 형식(선택 프로필 · 방문 기록 · 구성 영역 없음)도 그대로 읽고 계산한다", () => {
  const { service } = fixture();
  delete service.selectionProfile;
  delete service.visited;
  delete service.configuration;
  service.choices = {
    cpu: { complexity: "detailed", multiplier: 2, compared: [1, 2] },
    memory: { capacityGb: 16, workspace: { open: ["browser", "docs"], data: [], overrides: {} } },
    storage: { capacityGb: 512, lib: ["apps", "photos"], copy: { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] } },
    gpu: { lane: { fps: 45, latencyMs: 0, pacing: "irregular" } },
  };
  const r = restore(JSON.stringify({ simulation: null, specs: [], experienced: ["cpu"], goals: {}, service }));
  assert.equal(r.needsBackup, false);
  assert.deepEqual(r.state.service.choices.cpu, service.choices.cpu);
});

test("입력 기록은 저장되지 않는다: 저장 형식에 입력 기록 필드가 없고, 재생 기록은 logInput을 거치지 않는다", () => {
  // 저장 기록에 입력 기록처럼 보이는 필드를 넣어도 엔진 입력으로 쓰이지 않는다(알 수 없는 최상위 필드는 그대로 보존만 한다).
  const d = defaults();
  d.inputLog = { events: [{ kind: "look", dyaw: INF, dmove: 0, t: INF }] };
  const r = restore(raw(d));
  assert.equal(r.state.inputLog.events[0].t, Infinity);
  // 화면이 재생에 쓰는 기본 시연 기록(web/components/gpu-demo.js)은 모두 유한하고 logInput으로 다시 써도 같다.
  const demo = createGpuDemoLog();
  const again = createInputLog();
  for (const e of demo.events) logInput(again, e);
  assert.equal(inputFingerprint(again), inputFingerprint(demo));
  // 비정상 시각이 섞인 예전 기록을 재생 경로(createLane, logInput 없음)에 넘겨도 예외 없이 계산은 끝난다.
  const legacy = { events: [{ kind: "manual", t: 0 }, { kind: "look", dyaw: 0.1, dmove: 0, t: Number.NaN }, { kind: "look", dyaw: 0.1, dmove: 0, t: 50 }] };
  const lane = createLane({ id: "a", condition: gpuCondition(config, { fps: 60, latencyMs: 0, pacing: "steady" }), seed: 11, log: legacy });
  assert.doesNotThrow(() => lane.present(1000));
  assert.doesNotThrow(() => createInputFingerprinter(legacy)(1000));
});

test("살아 있는 입력: 비정상 값은 기록 전에 거부되고, 그 뒤의 정상 입력은 계속 기록된다", () => {
  const log = createInputLog();
  logInput(log, { kind: "look", dyaw: 0.1, dmove: 0, t: 10 });
  assert.throws(() => logInput(log, { kind: "look", dyaw: Number.NaN, dmove: 0, t: 20 }), /dyaw/);
  assert.throws(() => logInput(log, { kind: "look", dyaw: 0.1, dmove: 0, t: Number.NaN }), /finite/);
  logInput(log, { kind: "look", dyaw: 0.1, dmove: 0, t: 30 });
  assert.deepEqual(log.events.map((e) => e.t), [10, 30]);
});

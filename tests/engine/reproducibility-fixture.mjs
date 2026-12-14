// 재현성 검사의 고정 입력과 요약. Node 테스트와 브라우저 테스트(e2e)가 같은 함수를 쓴다.
// referenceDigest는 바깥 변수를 쓰지 않는다: 브라우저 테스트가 함수 소스를 그대로 페이지에 넘겨 실행한다.
// 요약에는 사칙연산 · Math.imul · 정렬만으로 나오는 값만 담는다. Math.sin · Math.cos · Math.hypot을 쓰는
// 카메라 상태는 JavaScript 엔진마다 마지막 자리가 다를 수 있어(명세가 정확한 반올림을 요구하지 않음) 따로 비교한다.

/** @param {any} E engine/experience.mjs @param {any} cfg loadServiceConfig 결과 @param {(v:unknown)=>string} fingerprint engine/core.mjs */
export function referenceDigest(E, cfg, fingerprint) {
  const events = [];
  for (let i = 0; i < 400; i++)
    events.push(i % 3
      ? { kind: "look", dyaw: 0.006 * ((i % 7) - 3), dmove: -0.02 * ((i % 5) - 2), t: i * 16.6667 }
      : { kind: "axes", forward: (i % 3) - 1, strafe: 0, turn: ((i >> 2) % 3) - 1, t: i * 16.6667 });
  const log = E.createInputLog();
  events.forEach((e) => E.logInput(log, e));
  const workspace = { open: ["browser", "photo", "video", "vm"], data: ["clip4k", "clip4k", "photos50", "tabs10"], overrides: { browser: 3.3 } };
  const lib = ["apps", "game", "video", "photos", "game", "game", "game", "game", "game"];
  const plan = E.createFramePlanner({ targetFps: 45, jitter: 0.35, spikeMs: 60, spikeEverySec: 1.2, latencyMs: 0 }, 11).planUntil(60000);
  return {
    cpu: E.cpuComparison(cfg).fingerprint,
    cpuSeconds: cfg.cpu.complexity.map((c) => E.cpuComparison(cfg, { complexity: c.id }).rows.map((r) => r.seconds)),
    gpu: ["fps", "latency", "pacing"].map((axis) =>
      E.gpuComparison(cfg, E.gpuSteps(cfg, axis), { displayHz: 60 }).rows.map((r) =>
        [r.fps.value, r.intervalMeanMs.value, r.intervalSdMs.value, r.intervalP95Ms.value, r.intervalMaxMs.value, r.longFrames, r.inputToFrameMedianMs.value, r.representable])),
    framePlan: fingerprint(plan.map((f) => [f.start, f.end, f.spike])),
    inputFingerprint: E.inputFingerprint(log),
    memory: E.memoryComparison(cfg, workspace),
    storage: [512, 1000, 2000].map((cap) => {
      const u = E.storageUsage(cfg, lib, cap);
      return [u.filesGb.value, u.freeGb.value, u.stored.length, u.refused.length, u.units.binaryGib];
    }),
    copy: [512, 1000].map((capacityGb) => E.copyComparison(cfg, { sizeGb: 45, capacityGb, lib }).rows),
    summary: E.experienceSummary(cfg, {
      cpu: { complexity: "detailed", multiplier: 1.5, compared: [2, 1.5, 1] },
      gpu: { pacing: { lane: { fps: 45, latencyMs: 0, pacing: "irregular" }, compared: E.gpuSteps(cfg, "pacing") } },
      memory: { capacityGb: 24, workspace },
      storage: { capacityGb: 1000, lib, copy: { sizeGb: 80, speedMBps: 1500, compared: [500, 1500, 3000] } },
    }).items.map((x) => [x.id, x.value, x.text]),
  };
}

/** Node 쪽 검사에서 함께 쓰는 입력. referenceDigest 안의 값과 같은 모양이다. */
export const REFERENCE_INPUTS = Object.freeze({
  workspace: { open: ["browser", "photo", "video", "vm"], data: ["clip4k", "clip4k", "photos50", "tabs10"], overrides: { browser: 3.3 } },
  lib: ["apps", "game", "video", "photos", "game", "game", "game", "game", "game"],
  events: Array.from({ length: 400 }, (_, i) => (i % 3
    ? { kind: "look", dyaw: 0.006 * ((i % 7) - 3), dmove: -0.02 * ((i % 5) - 2), t: i * 16.6667 }
    : { kind: "axes", forward: (i % 3) - 1, strafe: 0, turn: ((i >> 2) % 3) - 1, t: i * 16.6667 })),
});

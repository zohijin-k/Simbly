// Workload Model: the job, its resource demand, execution conditions and data source.
// The render job is the v2 protocol "C" family: a pool of worker threads pulls 32 tiles
// of a self-authored integer compute kernel; optional background compute threads compete.
// It is NOT a model of Blender or any commercial renderer.

export const WORKLOADS = {
  "render-tile-32": {
    id: "render-tile-32",
    label: "타일 렌더 작업 (32타일)",
    tiles: 32,
    kernel: {
      source: "research/lab/measure/kernels.mjs#computeKernel",
      iterationsPerTile: 82_500_000,
      note: "정수 xorshift32 연산. 작업 세트는 레지스터/L1 안. 실제 렌더러가 아님.",
    },
    demand: { cpu: "compute-bound", memory: "negligible", gpu: "none", storage: "none" },
    conditions: {
      workers: { values: [8, 4], default: 8, label: "작업 스레드" },
      background: {
        values: [0, 2, 4, 8],
        default: 0,
        label: "동시 작업",
        names: { 0: "없음", 2: "가벼움", 4: "보통", 8: "많음" },
        note: "백그라운드 연산 스레드 수. 실제 프로그램 부하가 아닌 자체 CPU 부하.",
      },
    },
    protocolScenario: ({ workers, background }) => `C-p${workers}-b${background}`,
  },
};

export function validateCondition(workloadId, condition) {
  const w = WORKLOADS[workloadId];
  if (!w) throw Error("unknown workload " + workloadId);
  const c = {};
  for (const [k, spec] of Object.entries(w.conditions)) {
    const v = condition?.[k] ?? spec.default;
    if (!spec.values.includes(v)) throw Error(`${workloadId}: ${k}=${v} is not a supported condition`);
    c[k] = v;
  }
  return c;
}

/** DES scenario for the render job. Identical for every pack — this is what makes a comparison fair. */
export function renderScenario(workloadId, condition, tileWork) {
  const w = WORKLOADS[workloadId];
  const c = validateCondition(workloadId, condition);
  const scenario = {
    jobs: [{ id: "job", label: w.label, kind: "compute", tiles: w.tiles, workers: c.workers, tileWork }],
    background: c.background ? [{ id: "bg-compute", kind: "compute", threads: c.background }] : [],
  };
  return scenario;
}

/** The logical job definition (without device-specific tile calibration) — used to prove lanes run the same work. */
export function jobDefinition(workloadId, condition) {
  const w = WORKLOADS[workloadId];
  const c = validateCondition(workloadId, condition);
  return { workload: w.id, tiles: w.tiles, iterationsPerTile: w.kernel.iterationsPerTile, ...c };
}

// Simulation Catalog: what a user can explore, and the honest status of each entry.
// status:  available  — implemented, runs, evidence classes shown
//          planned    — designed, not implemented. Never rendered as working.
//          pending    — implemented, but its registered validation has not passed yet (gate below). Not offered as working.
//          unsupported — out of scope until evidence exists.

import { SUGGESTED_BLENDER_CATALOG_ENTRY as BLENDER } from "./blender-engine.mjs";

export const CATALOG_VERSION = "catalog-0.4.0";

/** What kind of thing a category runs (Phase 5 §6): a real program, a Simbly-made job, or a virtual experience. */
export const KINDS = {
  "real-program": { label: "실제 프로그램", note: "실제 프로그램을 실행해 기록한 값" },
  "self-made": { label: "자체 제작 작업", note: "Simbly가 만든 작업을 실행해 기록한 값 (상용 프로그램 아님)" },
  virtual: { label: "가상 체험", note: "예시 조건으로 만든 체험 (실제 프로그램·하드웨어 값 아님)" },
};
/** Starter order: verified real programs first, then self-made jobs, then virtual experiences. */
export const STARTER_PRIORITY = ["real-program", "self-made", "virtual"];

export const CATEGORIES = [
  {
    id: "gaming",
    kind: "virtual",
    label: "게임",
    question: "화면 움직임이 얼마나 부드럽고, 입력에 얼마나 빨리 반응할까?",
    status: "available",
    simulation: "frame-experience",
    program: "Simbly가 직접 만든 3D 장면 (실제 게임 아님)",
    experience: "장면을 직접 움직이며 서로 다른 프레임 조건을 같은 입력으로 비교",
    difference: "초당 프레임 수, 고르지 않은 프레임 간격, 입력 반응 지연",
    evidence: "조건은 예시 · 화면 표시 간격은 이 브라우저에서 실측",
    evidenceClass: "Illustrative",
    scopeNote: "프레임 간격과 입력 지연을 직접 비교하는 체험입니다. 실제 게임이나 GPU의 FPS를 예측하지 않습니다.",
  },
  {
    id: "development",
    kind: "real-program",
    label: "개발",
    question: "코드를 빌드하는 데 얼마나 걸릴까?",
    status: "pending",
    simulation: "dev-build",
    program: "TypeScript 컴파일러 tsc (실제 프로그램) · Simbly 자체 코드 4천 줄",
    experience: "실제로 기록된 빌드 과정을 단계별로 재생하고, 이 기기에서 직접 실행",
    difference: "전체 빌드와 수정 후 다시 빌드의 시간, 사용할 수 있는 코어 종류에 따른 차이",
    evidence: "기준 기기 R1 실측 (프로파일 2개) · 다른 기기 기록 없음",
    evidenceClass: "Measured",
    scopeNote: "이 프로젝트를 이 TypeScript 버전으로 빌드한 기록입니다. 다른 프로젝트나 다른 도구의 빌드 시간을 예측하지 않습니다.",
  },
  {
    id: "rendering",
    kind: "self-made",
    label: "3D 렌더링",
    question: "이미지 한 장을 계산해 완성하는 데 얼마나 걸릴까?",
    status: "available",
    simulation: "render-job",
    program: "Simbly 자체 제작 CPU 타일 렌더 작업 (Blender 아님)",
    experience: "이미지 한 장이 32조각으로 나뉘어 계산되는 과정을 사양팩별로 동시에 재생",
    difference: "완료까지의 시간, 코어 구성에 따른 차이",
    evidence: "기준 기기 R1·R2 실측 · 나머지 구성은 예시",
    evidenceClass: "Measured",
    scopeNote: "자체 제작 CPU 타일 렌더 작업입니다. Blender 같은 상용 프로그램의 시간을 예측하지 않습니다.",
  },
  { ...BLENDER.category },
  {
    id: "multitasking",
    kind: "self-made",
    label: "멀티태스킹",
    question: "다른 작업을 같이 돌리면 얼마나 느려질까?",
    status: "available",
    simulation: "render-job",
    preset: { background: 4 },
    program: "타일 렌더 작업 + 동시에 도는 자체 CPU 부하",
    experience: "다른 작업의 양을 바꾸며 같은 작업이 얼마나 느려지는지 비교",
    difference: "동시 작업이 늘어날 때의 지연, 코어 구성별 차이",
    evidence: "기준 기기 R1·R2 실측",
    evidenceClass: "Measured",
    scopeNote: "타일 렌더 작업과 동시에 실행되는 자체 CPU 부하만 다룹니다. 브라우저·메신저 등 실제 프로그램 부하가 아닙니다.",
  },
  {
    id: "video",
    label: "영상 편집",
    question: "타임라인 미리보기와 내보내기가 얼마나 걸릴까?",
    status: "planned",
    simulation: null,
    scopeNote: "측정 가능한 공개 작업과 사용권을 확보하지 못했습니다.",
  },
  {
    id: "everyday",
    label: "일상 사용",
    question: "웹·문서 작업이 답답하지 않을까?",
    status: "planned",
    simulation: null,
    scopeNote: "일상 작업의 체감 지표와 측정 방법이 정해지지 않았습니다.",
  },
];

export const SIMULATIONS = {
  "frame-experience": {
    id: "frame-experience",
    label: "프레임 체험",
    kind: "frame",
    status: "available",
    evidenceSummary: "조건은 예시(Illustrative). 화면 표시 간격은 이 브라우저에서 실측(Measured). 실제 입력→빛 지연은 측정 장비가 없어 미확인(Unknown).",
    packBinding: "conditions",
    packBindingNote: "사양팩의 그래픽 성능은 근거가 없어 미확인입니다. 이 체험은 사양팩 대신 프레임 조건(예시)을 직접 비교합니다.",
    unsupported: ["특정 게임의 FPS", "실제 GPU 성능", "디스플레이 주사율보다 높은 프레임", "모니터 자체의 표시 지연"],
  },
  "dev-build": {
    id: "dev-build",
    label: "TypeScript 빌드",
    kind: "dev",
    status: "pending",
    workload: "dev-tsc",
    evidenceSummary: "실제 tsc 실행의 실측 기록(Measured)만 사용합니다. 기록이 없는 구성은 값을 만들지 않고 미확인(Unknown)으로 둡니다.",
    packBinding: "packs",
    unsupported: ["다른 프로젝트의 빌드 시간", "다른 TypeScript 버전", "에디터·언어 서버 응답 속도", "기록이 없는 기기의 빌드 시간"],
  },
  "render-job": {
    id: "render-job",
    label: "타일 렌더 작업",
    kind: "task",
    status: "available",
    workload: "render-tile-32",
    evidenceSummary: "기준 기기 실측(Measured), 검증된 모델(Modeled), 예시 사양팩(Illustrative), 미확인(Unknown)을 구분합니다.",
    packBinding: "packs",
    unsupported: ["Blender 등 상용 프로그램 시간", "GPU 렌더링", "장시간 발열 영향", "메모리 부족·스왑"],
  },
  "blender-render": { ...BLENDER.simulation, unsupported: [...BLENDER.simulation.unsupported] },
};

/** Simulations whose availability depends on a registered validation element (failure action of DEV-1 D2). */
export const VALIDATION_GATES = {
  "dev-build": { element: "dev.outputDeterminism", pendingNote: "실제 측정 검증(DEV-1)이 아직 판정되지 않아 준비 중입니다. 판정 전에는 작동하는 것처럼 보여주지 않습니다." },
  ...BLENDER.gate,
};

/** Apply validation status (v3/data/validation-status.json elements). Call once at start-up. */
export function applyValidation(elements) {
  for (const [simId, g] of Object.entries(VALIDATION_GATES)) {
    const ok = elements?.[g.element]?.status === "pass";
    SIMULATIONS[simId].status = ok ? "available" : "pending";
    for (const c of CATEGORIES) if (c.simulation === simId) c.status = ok ? "available" : "pending";
    SIMULATIONS[simId].pendingNote = ok ? null : g.pendingNote;
  }
}

export function categoryById(id) {
  return CATEGORIES.find((c) => c.id === id) ?? null;
}

/** Opening a non-available entry must never produce a running simulation. */
export function resolveSimulation(categoryId) {
  const c = categoryById(categoryId);
  if (!c) return { ok: false, reason: "unknown-category" };
  if (c.status !== "available" || !c.simulation) return { ok: false, reason: c.status, category: c };
  const sim = SIMULATIONS[c.simulation];
  if (!sim || sim.status !== "available") return { ok: false, reason: "simulation-unavailable", category: c };
  return { ok: true, category: c, simulation: sim, preset: c.preset ?? {} };
}

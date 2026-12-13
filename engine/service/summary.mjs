// Experience summary ("my criteria"): the conditions a user felt were enough, re-derived from the engine at read time
// (never stored numbers), plus the MacBook options the user looked at — kept side by side, never converted into one another.
import { cpuComparison } from "./cpu.mjs";
import { GPU_CRITERIA, gpuLaneStats, gpuLaneLabel, normalizeGpuChoices } from "./gpu.mjs";
import { memoryComparison } from "./memory.mjs";
import { copyJob, storageUsage, capacityLabel } from "./storage.mjs";

/**
 * What the user accepted, in plain words. The item names the one setting its steps changed, so the sentence says
 * only that. Records without a known item (custom · unknown) keep the frame-interval wording.
 * @param {import("./types.d.ts").GpuCriterion} criterion
 * @param {import("./types.d.ts").GpuLane} lane
 * @param {ReturnType<typeof gpuLaneStats>} stats
 */
function gpuSentence(criterion, lane, stats) {
  if (criterion === "fps") return `화면이 1초에 ${lane.fps}번 바뀌어도 괜찮음`;
  if (criterion === "latency")
    return lane.latencyMs === 0 ? "추가 지연 없이 바로 반응해야 편함" : `조작하고 ${lane.latencyMs / 1000}초 늦게 반응해도 괜찮음`;
  if (criterion === "pacing")
    return lane.pacing === "steady" ? "화면이 고른 간격으로 바뀌어야 편함" : "간격이 조금 불규칙해도 괜찮음";
  return `프레임 간격 평균 ${/** @type {number} */ (stats.intervalMeanMs.value).toFixed(1)} ms · 입력→프레임 ${/** @type {number} */ (stats.inputToFrameMedianMs.value).toFixed(0)} ms 정도의 움직임이면 충분`;
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").StoredExperienceChoices} [choices]
 */
export function experienceSummary(config, choices = {}) {
  /** @type {import("./types.d.ts").SummaryItem[]} */
  const out = [];
  const c = choices.cpu;
  if (c) {
    const cmp = cpuComparison(config, { complexity: c.complexity, multipliers: c.compared });
    const row = cmp.rows.find((r) => r.multiplier === c.multiplier);
    // The sentence says what the user accepted (a wait); the multiplier is a detail of the virtual condition.
    if (row) out.push({
      id: "cpu", class: "Illustrative", condition: `가상 처리량 ${c.multiplier}배`, value: row.seconds,
      text: `사진 32장 내보내기를 ${row.seconds.toFixed(2)}초까지 기다릴 수 있음`,
      detail: c.multiplier === 1 ? "기준 속도의 가상 조건" : `기준 속도보다 ${c.multiplier}배 빠른 가상 조건`,
    });
  }
  const gpu = choices.gpu && normalizeGpuChoices(choices.gpu);
  for (const criterion of GPU_CRITERIA) {
    const g = gpu?.[criterion];
    if (!g) continue;
    const s = gpuLaneStats(config, g.lane);
    out.push({ id: "gpu", criterion, class: "Illustrative", condition: gpuLaneLabel(g.lane), value: /** @type {number} */ (s.intervalMeanMs.value), text: gpuSentence(criterion, g.lane, s) });
  }
  const m = choices.memory;
  if (m?.workspace) {
    const cmp = memoryComparison(config, m.workspace, [m.capacityGb]);
    const r = cmp.rows[0];
    out.push({ id: "memory", class: "Illustrative", condition: `${m.capacityGb}GB`, value: cmp.totalGb, text: `고른 앱을 함께 열면 약 ${+cmp.totalGb.toFixed(2)}GB 필요 · ${m.capacityGb}GB면 ${r.fits ? `${r.remainingGb.value}GB 남음` : `${r.overGb.value}GB 모자람`}` });
  }
  const s = choices.storage;
  if (s) {
    const { capacityGb, copy } = s;
    const lib = s.lib ?? [];
    const usage = capacityGb === undefined ? null : storageUsage(config, lib, capacityGb);
    const job = copy ? copyJob(config, { ...copy, capacityGb, lib }) : null;
    const seconds = /** @type {number} */ (job?.seconds?.value);
    let copyText = "";
    if (copy) {
      copyText = job?.refused
        ? `${copy.sizeGb}GB 복사는 용량 부족`
        : `${copy.sizeGb}GB 옮기기에 ${seconds.toFixed(1)}초면 충분`;
    }
    const capacityText = usage
      ? `${capacityLabel(/** @type {number} */ (capacityGb))}에 내 파일을 넣고 ${usage.freeGb.value}GB 남음${usage.full ? ` (들어가지 않은 파일 ${usage.refused.length}개)` : ""}`
      : "";
    out.push({
      id: "storage", class: "Illustrative",
      condition: [capacityGb === undefined ? "" : capacityLabel(capacityGb), copy ? `${copy.speedMBps} MB/s` : ""].filter(Boolean).join(" · "),
      value: usage ? /** @type {number} */ (usage.freeGb.value) : seconds,
      text: [capacityText, copyText].filter(Boolean).join(" · "),
    });
  }
  return { items: out, notPurchaseRecommendation: true, note: "가상 조건에서 내가 충분하다고 느낀 기준입니다. 실제 제품의 성능이나 구매 추천이 아닙니다." };
}

/** MacBook options picked in the guide, with the related experience — no performance value is attached. */
/** @param {import("../configuration/catalog.mjs").MacModel} mac @param {import("../configuration/catalog.mjs").MacPicks} picks */
export function macSelections(mac, picks = {}) {
  return mac.groups
    .filter((g) => picks[g.id])
    .map((g) => {
      const o = g.options.find((x) => x.id === picks[g.id]);
      return { group: g.id, groupLabel: g.label, option: o?.id ?? null, optionLabel: o?.label ?? null, experiences: g.experiences.map((e) => e.id), performance: null, notLinked: g.notLinked };
    });
}

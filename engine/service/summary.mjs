// Experience summary ("my criteria"): the conditions a user felt were enough, re-derived from the engine at read time
// (never stored numbers), plus the MacBook options the user looked at — kept side by side, never converted into one another.
import { cpuComparison } from "./cpu.mjs";
import { GPU_CRITERIA, gpuLaneStats, gpuLaneLabel, normalizeGpuChoices } from "./gpu.mjs";
import { memoryComparison } from "./memory.mjs";
import { copyJob, storageUsage, capacityLabel } from "./storage.mjs";

// The CPU experience shows the complexity ids as photo-correction depth.
const CPU_DEPTH = { simple: "기본", normal: "보통", detailed: "정밀" };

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
    if (row) out.push({ id: "cpu", class: "Illustrative", condition: `가상 처리량 ${c.multiplier}배`, value: row.seconds, text: `같은 사진 32장 보정·내보내기(보정 수준 ${CPU_DEPTH[cmp.job.complexity] ?? cmp.job.complexity})를 ${row.seconds.toFixed(2)}초 안에 끝내는 정도면 충분` });
  }
  const gpu = choices.gpu && normalizeGpuChoices(choices.gpu);
  for (const criterion of GPU_CRITERIA) {
    const g = gpu?.[criterion];
    if (!g) continue;
    const s = gpuLaneStats(config, g.lane);
    out.push({ id: "gpu", criterion, class: "Illustrative", condition: gpuLaneLabel(g.lane), value: /** @type {number} */ (s.intervalMeanMs.value), text: `프레임 간격 평균 ${/** @type {number} */ (s.intervalMeanMs.value).toFixed(1)} ms · 입력→프레임 ${/** @type {number} */ (s.inputToFrameMedianMs.value).toFixed(0)} ms 정도의 움직임이면 충분` });
  }
  const m = choices.memory;
  if (m?.workspace) {
    const cmp = memoryComparison(config, m.workspace, [m.capacityGb]);
    const r = cmp.rows[0];
    out.push({ id: "memory", class: "Illustrative", condition: `${m.capacityGb}GB`, value: cmp.totalGb, text: `가상 수요 ${cmp.totalGb}GB 작업 조합이 ${m.capacityGb}GB에서 ${r.fits ? `남은 ${r.remainingGb.value}GB로 수용` : `${r.overGb.value}GB 부족`}` });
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
        : `${copy.sizeGb}GB 복사 ${seconds.toFixed(1)}초(가상 ${copy.speedMBps.toLocaleString("en-US")} MB/s)면 충분`;
    }
    const capacityText = usage
      ? `내 파일 ${usage.filesGb.value}GB를 넣고 ${usage.freeGb.value}GB 남음${usage.full ? ` (들어가지 않은 파일 ${usage.refused.length}개)` : ""}`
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

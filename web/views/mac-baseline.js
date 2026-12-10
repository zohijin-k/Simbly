// The MacBook page starts from what the user felt in the spec experiences.
// Memory and storage results are recomputed with the same virtual rules the experiences use, for every option;
// CPU and GPU baselines are shown as they were chosen and are never turned into chip speed.
import {
  memoryComparison,
  storageUsage,
  fileSize,
} from "../../../engine/experience.mjs";
import { sv, gb } from "./common.js";
// Pressure levels and thresholds come from the memory experience itself.
import { NAMES as APP_NAMES, pressureOf } from "./studio-memory.js?v=20261209-journey";

const DEPTH = { simple: "기본", normal: "보통", detailed: "정밀" };
export const size = (value) =>
  value >= 1000 ? `${+(value / 1000).toFixed(1)}TB` : gb(value);

/** Saved criteria come first; an experience that was tried but not saved falls back to its last state. */
export function experienceBaseline(ctx) {
  const s = sv(ctx);
  const choices = s.choices ?? {};
  const tried = (id) => (s.visited ?? []).includes(id);
  const memory = choices.memory?.workspace
    ? {
        saved: true,
        workspace: choices.memory.workspace,
        capacityGb: choices.memory.capacityGb,
      }
    : tried("memory")
      ? {
          saved: false,
          workspace: s.memory.workspace,
          capacityGb: s.memory.focusCap,
        }
      : null;
  const storage = choices.storage?.lib
    ? {
        saved: true,
        lib: choices.storage.lib,
        capacityGb: choices.storage.capacityGb,
      }
    : tried("storage")
      ? { saved: false, lib: s.storage.lib, capacityGb: s.storage.capacityGb }
      : null;
  return {
    memory: memory?.workspace?.open?.length || memory?.workspace?.data?.length
      ? memory
      : null,
    storage: storage?.lib?.length ? storage : null,
    cpu: choices.cpu ?? null,
    gpu: choices.gpu?.lane ? choices.gpu : null,
    tried,
  };
}

/** One memory option measured against the experience workload: room left, a tight fit, or how much is missing. */
export function memoryOptionResult(ctx, baseline, capacityGb) {
  if (!baseline.memory) return null;
  const cmp = memoryComparison(ctx.svc, baseline.memory.workspace, [capacityGb]);
  const row = cmp.rows[0];
  const level = pressureOf(cmp.totalGb, capacityGb);
  return {
    level,
    totalGb: cmp.totalGb,
    text: row.fits
      ? `${gb(row.remainingGb.value)} ${level === "tight" ? "남음" : "여유"}`
      : `${gb(row.overGb.value)} 부족`,
  };
}

/** One SSD option measured against the experience files, with the experience's example system space. */
export function storageOptionResult(ctx, baseline, capacityGb) {
  if (!baseline.storage) return null;
  const u = storageUsage(ctx.svc, baseline.storage.lib, capacityGb);
  // All the files the user put in, including any that did not fit this capacity.
  const filesGb = baseline.storage.lib.reduce(
    (sum, id) => sum + fileSize(ctx.svc, id),
    0,
  );
  return {
    level: u.full ? "short" : "fine",
    filesGb: +filesGb.toFixed(2),
    text: u.full
      ? `${size(+(filesGb - u.units.usableGb).toFixed(2))} 부족`
      : `${size(u.freeGb.value)} 남음`,
  };
}

// Apps are listed by their virtual demand, so the heaviest ones are named first.
function appSummary(ctx, workspace) {
  const demand = new Map(
    memoryComparison(ctx.svc, workspace, [1]).items.map((item) => [
      item.id,
      item.gb,
    ]),
  );
  const names = [...(workspace.open ?? [])]
    .sort((a, b) => (demand.get(b) ?? 0) - (demand.get(a) ?? 0))
    .map((id) => APP_NAMES[id] ?? id);
  const extra = (workspace.data ?? []).length;
  if (!names.length) return extra ? `작업 파일 ${extra}개` : "선택한 app 없음";
  const shown = names.slice(0, 2).join(" · ");
  const rest = names.length - 2 + extra;
  return rest > 0 ? `${shown} 외 ${rest}개` : shown;
}

// Experience apps with a representative entry in the official requirements data. Generic experience apps without
// one (messenger, video, game, VM…) stay unmatched instead of borrowing an unrelated product's numbers.
const OFFICIAL_APP = { browser: "chrome", code: "vscode", photo: "photoshop27" };

/** The memory simulation's apps as official entries, for the official-condition card. */
export function officialAppsFor(ctx, baseline) {
  const open = (baseline.memory?.workspace ?? sv(ctx).memory.workspace).open ?? [];
  const apps = open.map((id) => OFFICIAL_APP[id]).filter(Boolean);
  return {
    apps,
    unmatched: open.length - apps.length,
    mode: baseline.memory ? "experience" : "example",
  };
}

/** One short line per simulation tab: what the scene is built from, in the experience's own words. */
export function baselineSource(ctx, baseline, id) {
  if (id === "memory") {
    const m = baseline.memory;
    return m
      ? { text: appSummary(ctx, m.workspace), saved: m.saved }
      : { text: null, tried: baseline.tried("memory") };
  }
  if (id === "storage") {
    const s = baseline.storage;
    if (!s) return { text: null, tried: baseline.tried("storage") };
    const r = storageOptionResult(ctx, baseline, s.capacityGb);
    return { text: `내 파일 ${size(r.filesGb)}`, saved: s.saved };
  }
  const parts = [];
  if (baseline.cpu)
    parts.push(
      `CPU 사진 32장 보정(${DEPTH[baseline.cpu.complexity] ?? baseline.cpu.complexity}) 가상 ${baseline.cpu.multiplier.toFixed(1)}배`,
    );
  if (baseline.gpu)
    parts.push(
      `GPU 초당 ${baseline.gpu.lane.fps}장 · ${baseline.gpu.lane.pacing === "irregular" ? "간격 불규칙" : "간격 일정"}`,
    );
  return parts.length
    ? { text: parts.join(" · "), saved: true }
    : { text: null, tried: baseline.tried("cpu") || baseline.tried("gpu") };
}

import { isMacConfigurationSupported, normalizeMacPicks } from "./catalog.mjs";
import { assessPurchase, validSelectionProfile } from "./purchase-guidance.mjs";

/** @typedef {import("./catalog.mjs").MacOption} MacOption */
/** @typedef {{chip:MacOption & {cpuCores:number,gpuCores:number},memory:MacOption & {gb:number},storage:MacOption & {gb:number}}} SelectedFacts */
/** @param {import("./catalog.mjs").MacModel} mac @param {import("./catalog.mjs").MacPicks} picks */
const facts = (mac, picks) =>
  /** @type {SelectedFacts} */ (Object.fromEntries(
    mac.groups.map((g) => [g.id, g.options.find((o) => o.id === picks[g.id])]),
  ));
/** @param {number} gb @param {import("./purchase-guidance.mjs").PurchaseRow|null} row */
const stateAt = (gb, row) =>
  !row || row.compatibility === "unsupported"
    ? "unknown"
    : Number.isFinite(row.minGb) && gb < /** @type {number} */ (row.minGb)
      ? "below-minimum"
      : Number.isFinite(row.recommendedGb) && gb < /** @type {number} */ (row.recommendedGb)
        ? "below-recommended"
        : Number.isFinite(row.recommendedGb)
          ? "at-recommended"
          : Number.isFinite(row.minGb)
            ? "at-minimum"
            : "unknown";

/**
 * Product counts and official thresholds, never speed or concurrent app demand.
 * fallbackFiles ({ gb, mode }) stands in when the user typed no file size, so the SSD comparison can use the
 * files from the storage experience; without it the 200GB example remains.
 * fallbackApps ({ apps, unmatched, mode }) stands in when the user picked no app: official entries that represent
 * the experience apps, plus how many experience apps have no official entry. Without it the Android example remains.
 */
/** @param {{mac:import("./catalog.mjs").MacModel,picks:import("./catalog.mjs").MacPicks,profile:unknown,requirements:import("./app-requirements.mjs").AppRequirements,fallbackFiles?:{gb:number,mode:string}|null,fallbackApps?:{apps:string[],unmatched:number,mode:string}|null}} options */
export function optionImpact({
  mac,
  picks,
  profile,
  requirements,
  fallbackFiles = null,
  fallbackApps = null,
}) {
  if (
    !isMacConfigurationSupported(mac, picks) ||
    !validSelectionProfile(profile)
  )
    throw Error("지원하는 구성과 작업 조건이 필요합니다.");
  const base = facts(mac, normalizeMacPicks(mac)),
    selected = facts(mac, picks);
  const hasApps = profile.apps.length > 0 || !!profile.otherApp.trim();
  const appsFallback =
    !hasApps && Array.isArray(fallbackApps?.apps) ? fallbackApps : null;
  const example =
    !hasApps &&
    !appsFallback &&
    requirements.apps.some((a) => a.id === "android-emulator");
  const memoryProfile = example
    ? { apps: ["android-emulator"], otherApp: "", filesGb: null }
    : appsFallback
      ? {
          apps: [...new Set(appsFallback.apps)].filter((id) =>
            requirements.apps.some((a) => a.id === id),
          ),
          otherApp: "",
          filesGb: null,
        }
      : profile;
  const a = assessPurchase({
    requirements,
    profile: memoryProfile,
    memoryGb: selected.memory.gb,
    storageGb: selected.storage.gb,
  });
  const primary =
    [...a.rows]
      .filter(
        (r) =>
          r.compatibility !== "unsupported" &&
          (r.minGb != null || r.recommendedGb != null),
      )
      .sort(
        (x, y) => /** @type {number} */ (y.recommendedGb ?? y.minGb) - /** @type {number} */ (x.recommendedGb ?? x.minGb),
      )[0] ??
    a.rows[0] ??
    null;
  const fallback =
    fallbackFiles && Number.isFinite(fallbackFiles.gb) && fallbackFiles.gb >= 0 ? fallbackFiles : null;
  const filesGb = profile.filesGb ?? fallback?.gb ?? 200;
  /** @param {number} capacity */
  const occupied = (capacity) => Math.min(1, filesGb / capacity);
  return {
    chip: {
      base: { cpu: base.chip.cpuCores, gpu: base.chip.gpuCores },
      selected: { cpu: selected.chip.cpuCores, gpu: selected.chip.gpuCores },
      delta: {
        cpu: selected.chip.cpuCores - base.chip.cpuCores,
        gpu: selected.chip.gpuCores - base.chip.gpuCores,
      },
      max: {
        cpu: Math.max(...mac.groups[0].options.map((o) => /** @type {number} */ (o.cpuCores))),
        gpu: Math.max(...mac.groups[0].options.map((o) => /** @type {number} */ (o.gpuCores))),
      },
      source: mac.source,
    },
    memory: {
      baseGb: base.memory.gb,
      selectedGb: selected.memory.gb,
      deltaGb: selected.memory.gb - base.memory.gb,
      scaleGb: Math.max(
        ...mac.groups[1].options.map((o) => /** @type {number} */ (o.gb)),
        primary?.minGb ?? 0,
        primary?.recommendedGb ?? 0,
      ),
      mode: example
        ? "example"
        : appsFallback
          ? appsFallback.mode === "experience"
            ? "experience"
            : "example"
          : "personal",
      unmatchedApps: appsFallback
        ? Math.max(0, Math.trunc(appsFallback.unmatched) || 0)
        : 0,
      primary,
      baseState: stateAt(base.memory.gb, primary),
      state: a.blocked.length
        ? "unsupported"
        : stateAt(selected.memory.gb, primary),
      blocked: a.blocked.map((r) => r.label),
      otherApps: a.rows.filter((r) => r.id !== primary?.id).length,
      unknownApps: a.memory.unknownApps,
    },
    storage: {
      baseGb: base.storage.gb,
      selectedGb: selected.storage.gb,
      deltaGb: selected.storage.gb - base.storage.gb,
      filesGb,
      mode:
        profile.filesGb !== null
          ? "personal"
          : fallback?.mode === "experience"
            ? "experience"
            : "example",
      baseRemainderGb: base.storage.gb - filesGb,
      remainderGb: selected.storage.gb - filesGb,
      baseFraction: occupied(base.storage.gb),
      selectedFraction: occupied(selected.storage.gb),
      scope: "files-only-nominal",
    },
  };
}

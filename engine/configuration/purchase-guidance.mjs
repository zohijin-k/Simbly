import { isMacConfigurationSupported } from "./catalog.mjs";

import { EMPTY_SELECTION_PROFILE, validSelectionProfile } from "./app-requirements.mjs";
export {
  EMPTY_SELECTION_PROFILE,
  validSelectionProfile,
  validateAppRequirements,
} from "./app-requirements.mjs";

/** Official per-app checks only. This function deliberately has no demo/workspace input. */
/** @typedef {Omit<Partial<import("./app-requirements.mjs").AppRequirement>,"memory"|"source"> & {id:string,label:string,compatibility:string,memory:string,source:import("./app-requirements.mjs").RequirementSource|null,minGb?:number|null,recommendedGb?:number|null}} PurchaseRow */
/** @param {{requirements:import("./app-requirements.mjs").AppRequirements,profile:unknown,memoryGb?:number|null,storageGb?:number|null,platform?:string,architecture?:string}} options */
export function assessPurchase({
  requirements,
  profile,
  memoryGb,
  storageGb,
  platform = "macos",
  architecture = "arm64",
}) {
  const p = validSelectionProfile(profile) ? profile : EMPTY_SELECTION_PROFILE;
  const byId = new Map(requirements.apps.map((app) => [app.id, app]));
  /** @type {PurchaseRow[]} */
  const rows = p.apps.map((id) => {
    const app = byId.get(id);
    if (!app)
      return {
        id,
        label: id,
        compatibility: "unknown",
        memory: "unknown",
        source: null,
      };
    const blocked =
      !app.platforms.includes(platform) ||
      app.unsupportedArchitectures?.includes(architecture);
    // The dataset stores Mac RAM requirements except for explicitly Windows-only apps.
    // Never compare one platform's RAM requirements against another platform.
    const comparable = !blocked && platform === "macos";
    const min = comparable ? app.memory.minGb : null;
    const rec = comparable ? app.memory.recommendedGb : null;
    const knownMemory =
      typeof memoryGb === "number" && Number.isFinite(memoryGb) && memoryGb > 0;
    const memory = !knownMemory
      ? "unknown"
      : min !== null && memoryGb < min
        ? "below-minimum"
        : rec !== null && memoryGb < rec
          ? "below-recommended"
          : rec !== null
            ? "at-recommended"
            : min !== null
              ? "at-minimum"
              : "unknown";
    return {
      ...app,
      compatibility: blocked ? "unsupported" : "os-check-needed",
      memory,
      minGb: min,
      recommendedGb: rec,
    };
  });
  if (p.otherApp.trim())
    rows.push({
      id: "other",
      label: p.otherApp.trim(),
      compatibility: "unknown",
      memory: "unknown",
      source: null,
    });
  const blocked = rows.filter((r) => r.compatibility === "unsupported");
  const belowMinimum = rows.filter((r) => r.memory === "below-minimum");
  const belowRecommended = rows.filter((r) => r.memory === "below-recommended");
  const numeric = rows.filter((r) => r.memory !== "unknown");
  const memoryState = belowMinimum.length
    ? "below-minimum"
    : belowRecommended.length
      ? "below-recommended"
      : numeric.length
        ? "numbers-met"
        : "unknown";
  const files = p.filesGb;
  const knownStorage =
    typeof storageGb === "number" &&
    Number.isFinite(storageGb) &&
    storageGb > 0;
  return {
    version: requirements.version,
    profile: structuredClone(p),
    rows,
    blocked,
    belowMinimum,
    belowRecommended,
    memory: {
      state: memoryState,
      checkedApps: numeric.length,
      unknownApps: rows.length - numeric.length,
    },
    storage: {
      filesGb: files,
      state:
        files === null || !knownStorage
          ? "unknown"
          : files >= storageGb
            ? "no-system-room"
            : "files-only",
      nominalRemainderGb:
        files === null || !knownStorage ? null : storageGb - files,
    },
    // A RAM or file-size check can rule a candidate out, never establish overall suitability.
    decision:
      blocked.length ||
      belowMinimum.length ||
      (files !== null && knownStorage && files >= storageGb)
        ? "known-obstacle"
        : "needs-verification",
    unverified: [
      "동시 실행·실제 프로젝트의 메모리 사용량",
      "선택한 OS 버전과 app의 나머지 요구 조건",
      "실제 작업 시간·게임 FPS·발열·지속 성능",
      "운영체제·app·캐시를 포함한 실제 SSD 여유",
      "현재 판매 여부·구성별 가격",
    ],
  };
}

/** All supported memory variants for the current model/SSD, keeping the selected chip if possible. */
/** @param {import("./catalog.mjs").MacModel} mac @param {import("./catalog.mjs").MacPicks} picks */
export function memoryCandidates(mac, picks) {
  const chipGroup = /** @type {import("./catalog.mjs").MacGroup} */ (mac.groups.find((g) => g.id === "chip"));
  return /** @type {import("./catalog.mjs").MacGroup} */ (mac.groups
    .find((g) => g.id === "memory"))
    .options.flatMap((memory) => {
      const chips = [...chipGroup.options].sort(
        (a, b) => Number(b.id === picks.chip) - Number(a.id === picks.chip),
      );
      const chip = chips.find((c) =>
        isMacConfigurationSupported(mac, {
          ...picks,
          memory: memory.id,
          chip: c.id,
        }),
      );
      return chip
        ? [
            {
              picks: { ...picks, memory: memory.id, chip: chip.id },
              memory,
              chip,
              chipChanged: chip.id !== picks.chip,
            },
          ]
        : [];
    });
}

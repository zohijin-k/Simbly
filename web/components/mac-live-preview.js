import { acknowledge } from "./interaction.js";
import { configurationDemand } from "../../../engine/configuration/experience.mjs";
// Reuse the service engine and the same workspace/library; capacities never set CPU/GPU speed.
import {
  memoryComparison,
  storageUsage,
  capacityLabel,
} from "../../../engine/experience.mjs";
import { h } from "../../ui.js";
import { sv, gb } from "../../views/service/common.js";
import { PRESETS } from "./memory-presets.js";

const sameItems = (a, b) => [...a].sort().join() === [...b].sort().join();
const LIBRARIES = {
  video10: {
    label: "영상 10시간",
    items: ["apps", "photos", ...Array(10).fill("video")],
  },
  video20: {
    label: "영상 20시간",
    items: ["apps", "photos", ...Array(20).fill("video")],
  },
};
function meter(label) {
  const system = h("span", { class: "mac-sim-system" });
  const work = h("span", { class: "mac-sim-work" });
  const track = h(
    "div",
    {
      class: "mac-sim-track",
      role: "progressbar",
      "aria-label": label,
      "aria-valuemin": 0,
    },
    system,
    work,
  );
  const capacity = h("strong", { class: "mac-sim-capacity" });
  const used = h("span", { class: "mac-sim-used" });
  const result = h("p", { class: "mac-sim-result", "aria-live": "polite" });
  let previous = null;
  const element = h(
    "div",
    { class: "mac-sim-meter" },
    result,
    track,
    h("div", { class: "mac-sim-numbers" }, used, capacity),
  );
  return {
    element,
    update({ cap, total, reserved, text, over }) {
      const next = JSON.stringify([cap, total, reserved, text]);
      if (previous !== null && previous !== next) acknowledge(result);
      previous = next;
      capacity.textContent = `총 ${capacityLabel(cap)}`;
      used.textContent = `${gb(total)} 사용`;
      result.textContent = text;
      element.dataset.status = over ? "over" : "fits";
      track.setAttribute("aria-valuemax", String(cap));
      track.setAttribute("aria-valuenow", String(Math.min(total, cap)));
      track.setAttribute(
        "aria-valuetext",
        `${gb(cap)} 중 ${gb(total)} 사용. ${text}`,
      );
      system.style.width = `${Math.min(reserved / cap, 1) * 100}%`;
      work.style.width = `${Math.max(0, Math.min((total - reserved) / cap, 1 - reserved / cap)) * 100}%`;
    },
  };
}
export function createMacLivePreview(
  ctx,
  onWorkloadChange,
  { onConfigureReserve } = {},
) {
  const state = sv(ctx);
  const initialWorkspace = structuredClone(state.memory.workspace);
  const initialLibrary = [...state.storage.lib];
  const memoryMeters = [
    meter("선택한 메모리의 예시 사용량"),
    meter("선택한 메모리의 예시 사용량"),
  ];
  const storageMeters = [
    meter("선택한 SSD의 예시 사용량"),
    meter("선택한 SSD의 예시 사용량"),
  ];
  const memorySelect = h(
    "select",
    {
      "aria-label": "메모리 작업 예시",
      onchange: () => {
        const preset = PRESETS[memorySelect.value];
        if (!preset) {
          state.memory.workspace = structuredClone(initialWorkspace);
          onWorkloadChange();
          return;
        }
        state.memory.workspace = {
          open: [...preset.open],
          data: [...preset.data],
          overrides: { ...state.memory.workspace.overrides },
        };
        onWorkloadChange();
      },
    },
    h("option", { value: "current" }, "기존 작업"),
    ...Object.entries(PRESETS).map(([id, preset]) =>
      h("option", { value: id }, preset.label),
    ),
  );
  const storageSelect = h(
    "select",
    {
      "aria-label": "저장할 파일 예시",
      onchange: () => {
        const library = LIBRARIES[storageSelect.value];
        if (!library) {
          state.storage.lib = [...initialLibrary];
          onWorkloadChange();
          return;
        }
        state.storage.lib = [...library.items];
        onWorkloadChange();
      },
    },
    h("option", { value: "current" }, "기존 파일"),
    ...Object.entries(LIBRARIES).map(([id, lib]) =>
      h("option", { value: id }, lib.label),
    ),
  );
  const memoryWork = h("p", { class: "mac-sim-workload" });
  const storageWork = h("p", { class: "mac-sim-workload" });

  const memorySection = h(
    "section",
    { class: "mac-sim-section", "data-sim": "memory" },
    h(
      "div",
      { class: "mac-sim-section-head" },
      h("h3", {}, "메모리"),
      memorySelect,
    ),
    memoryMeters[0].element,
  );
  const storageSection = h(
    "section",
    { class: "mac-sim-section", "data-sim": "storage" },
    h(
      "div",
      { class: "mac-sim-section-head" },
      h("h3", {}, "저장 공간"),
      storageSelect,
    ),
    storageMeters[0].element,
  );
  const reserveAction = h(
    "button",
    {
      type: "button",
      class: "btn text reserve-action",
      onclick: () => onConfigureReserve?.(),
    },
    "시스템 공간 설정 →",
  );
  storageSection.append(reserveAction);
  const context = h(
    "details",
    { class: "mac-sim-context" },
    h("summary", {}, "예시 사용량 기준"),
    h(
      "div",
      { class: "mac-sim-context-body" },
      memoryWork,
      storageWork,
      h(
        "p",
        {},
        "가상 작업 수요와 직접 정한 파일 용량으로 비교합니다. 통합 메모리는 CPU와 GPU가 함께 사용합니다. 실제 사용량과 실행 속도는 미확인입니다.",
      ),
    ),
  );
  const element = h(
    "section",
    {
      class: "mac-live-preview",
      "aria-label": "선택한 구성의 실시간 시뮬레이션",
    },
    h("h2", { class: "mac-sim-heading" }, "작업 수요 예시"),
    h("div", { class: "mac-sim-columns" }, memorySection, storageSection),
    context,
  );
  const compactMemory = h("span");
  const compactStorage = h("span");
  const mobile = h(
    "details",
    { class: "mac-config-mobile mac-sim-mobile" },
    h(
      "summary",
      {},
      h(
        "span",
        { class: "mac-sim-mobile-title" },
        h(
          "span",
          { class: "mac-sim-mobile-results" },
          compactMemory,
          compactStorage,
        ),
      ),
      h(
        "span",
        { class: "mac-sim-mobile-toggle", "aria-hidden": "true" },
        "보기",
      ),
    ),
    h(
      "div",
      { class: "mac-sim-mobile-body" },
      h("h3", {}, "메모리"),
      memoryMeters[1].element,
      h("h3", {}, "저장 공간"),
      storageMeters[1].element,
      h(
        "p",
        { class: "mac-sim-scope" },
        "같은 예시 작업과 파일로 비교 중입니다.",
      ),
    ),
  );
  function update({ memory, storage }) {
    reserveAction.hidden =
      sv(ctx).configuration.preferences.storage.reserveGb !== null ||
      !onConfigureReserve;
    const workspace = state.memory.workspace;
    const demand = configurationDemand(ctx.svc, state);
    const comparisons = [
      workspace,
      ...demand.preferences.scenarios.map((s) => s.workspace),
    ].map((w) => memoryComparison(ctx.svc, w, [memory.gb]));
    const comparison = comparisons.reduce((a, b) =>
      a.totalGb >= b.totalGb ? a : b,
    );
    const row = comparison.rows[0];
    const library = storageUsage(
      demand.storageConfig,
      demand.library,
      storage.gb,
    );
    const storageTotal = demand.filesGb + (demand.reserveGb ?? 0);
    const storageOver = Math.max(0, storageTotal - storage.gb);
    const memoryText = row.fits
      ? `${gb(row.remainingGb.value)} 여유`
      : `${gb(row.overGb.value)} 초과`;
    const storageText =
      storageOver > 0
        ? `${demand.reserveGb === null ? "최소 " : ""}${gb(storageOver)} 부족`
        : demand.reserveGb === null
          ? "시스템 공간 미설정"
          : `${gb(storage.gb - storageTotal)} 여유`;
    memoryMeters.forEach((m) =>
      m.update({
        cap: memory.gb,
        total: comparison.totalGb,
        reserved: ctx.svc.memory.systemGb,
        text: memoryText,
        over: !row.fits,
      }),
    );
    storageMeters.forEach((m) =>
      m.update({
        cap: storage.gb,
        total: storageTotal,
        reserved: demand.reserveGb ?? 0,
        text: storageText,
        over: storageOver > 0,
      }),
    );
    const preset = Object.entries(PRESETS).find(
      ([, p]) =>
        sameItems(p.open, workspace.open) && sameItems(p.data, workspace.data),
    );
    memorySelect.value = preset?.[0] ?? "current";
    const files = Object.entries(LIBRARIES).find(([, l]) =>
      sameItems(l.items, state.storage.lib),
    );
    storageSelect.value = files?.[0] ?? "current";
    memoryWork.textContent = `운영체제 예시 ${ctx.svc.memory.systemGb}GB 포함 · ${workspace.open.length ? workspace.open.map((id) => ctx.svc.memory.programs.find((p) => p.id === id)?.label ?? id).join(" · ") : "열어 둔 프로그램 없음"}`;
    memoryWork.title = memoryWork.textContent;
    storageWork.textContent = `파일 수요 ${gb(demand.filesGb)} · ${demand.reserveGb === null ? "시스템 공간 미설정" : `시스템 사용자 설정 ${gb(demand.reserveGb)}`}`;
    compactMemory.textContent = `메모리 ${memoryText}`;
    compactStorage.textContent = `저장 공간 ${storageText}`;
    element.dataset.memory = String(memory.gb);
    element.dataset.storage = String(storage.gb);
  }
  return { element, mobile, update };
}

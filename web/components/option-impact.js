import { h } from "../../ui.js";
import { optionImpact } from "../../../engine/configuration/option-impact.mjs";
import { capacityLabel } from "../../../engine/service/storage.mjs";
import { createChipWork } from "./chip-work.js";

const gb = (n) => `${Number(n.toFixed(1))}GB`;
const delta = (n) =>
  n === 0 ? "기본과 같음" : `${n > 0 ? "+" : "−"}${gb(Math.abs(n))}`;
const names = { chip: "칩", memory: "메모리", storage: "SSD" };
// Whose files the SSD comparison uses: typed by the user, from the storage experience, or the example.
const FILES = { personal: "내 파일", experience: "체험 파일", example: "예시 파일" };
const setText = (el, text) => {
  if (el.textContent !== text) el.textContent = text;
};

export function createOptionImpact({
  mac,
  getProfile,
  requirements,
  onEditFiles,
  getFallbackFiles = () => null,
  getFallbackApps = () => null,
}) {
  let previous = null,
    active = "chip",
    latest = null;
  const panels = new Map();
  const element = h("div", {
    class: "option-impact",
    "aria-label": "기본 구성과 선택한 구성의 차이",
  });
  const columns = h("div", { class: "impact-columns" });
  const status = h("p", {
    class: "sr",
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "true",
  });
  const capacities = h("div", { class: "impact-capacities" });
  for (const id of ["chip", "memory", "storage"]) {
    const value = h("strong", { class: "impact-value" }),
      change = h("span", { class: "impact-delta" });
    const context =
      id === "storage"
        ? h("button", {
            type: "button",
            class: "impact-context impact-context-button",
            onclick: onEditFiles,
            "aria-label": "보관할 파일 용량 변경",
          })
        : h("p", { class: "impact-context" });
    const graph = h("div", {
      class: `impact-graph impact-graph-${id}`,
      role: "img",
    });
    const result = h("p", { class: "impact-result" }),
      key = h("p", { class: "impact-key" });
    const panel = h(
      "section",
      { class: "impact-panel", "data-impact": id },
      h("h3", {}, names[id]),
      h("div", { class: "impact-value-row" }, value, change),
      context,
      graph,
      key,
      result,
    );
    panels.set(id, { panel, value, change, context, graph, result, key });
    if (id === "chip") columns.append(panel);
    else {
      panel.append(
        h(
          "details",
          { class: "impact-capacity-basis" },
          h("summary", {}, `${names[id]} 비교 근거`),
          graph,
          key,
        ),
      );
      capacities.append(panel);
    }
  }
  element.append(columns, capacities, status);

  const chip = panels.get("chip");
  const chipWork = createChipWork({
    mac,
    getProfile,
    onChange: () => update(previous, "chip"),
  });
  chip.context.replaceWith(chipWork.context);
  chip.graph.replaceWith(chipWork.graph);
  chip.context = chipWork.context;
  chip.graph = chipWork.graph;
  chip.graph.after(chipWork.detail);
  chip.key.append(chipWork.sourceActions);
  const capacityRows = {};
  for (const id of ["memory", "storage"]) {
    capacityRows[id] = [];
    for (const label of ["기본", "선택"]) {
      const caption = h("span"),
        fill = h("span", { class: "impact-fill" }),
        track = h("div", { class: "impact-track" }, fill);
      const markers = [
        h("i", { class: "impact-threshold impact-threshold-min" }),
        h("i", { class: "impact-threshold impact-threshold-rec" }),
      ];
      if (id === "memory") track.append(...markers);
      panels
        .get(id)
        .graph.append(
          h(
            "div",
            { class: "impact-bar-row" },
            h("span", {}, label),
            caption,
            track,
          ),
        );
      capacityRows[id].push({ caption, fill, track, markers });
    }
  }
  function update(picks, group = null) {
    const data = optionImpact({
      mac,
      picks,
      profile: getProfile(),
      requirements,
      fallbackFiles: getFallbackFiles(),
      fallbackApps: getFallbackApps(),
    });
    const changed =
      previous &&
      ["chip", "memory", "storage"].filter((id) => previous[id] !== picks[id]);
    if (group || changed?.length) active = group ?? changed[0];
    previous = { ...picks };
    latest = data;
    for (const [id, p] of panels)
      p.panel.dataset.active = String(id === active);

    const c = data.chip;
    chipWork.update(c);
    setText(chip.value, chipWork.label);
    setText(chip.change, "");
    setText(chip.result, chipWork.result);
    chip.result.dataset.state = "neutral";

    const m = data.memory,
      mem = panels.get("memory"),
      row = m.primary;
    setText(mem.value, gb(m.selectedGb));
    setText(mem.change, delta(m.deltaGb));
    const appLabel =
      row?.id === "android-emulator"
        ? "Android 개발"
        : (row?.label ?? (m.mode === "experience" ? "공식 수치 없음" : "선택한 app 없음"));
    // Experience apps are matched to a representative official entry (e.g. 사진 편집 → Photoshop), never summed.
    // In the experience fallback, apps without a RAM figure and apps without an official entry read as one count.
    const fallbackMode = m.mode === "experience" || m.unmatchedApps > 0;
    const hasFigure =
      Number.isFinite(row?.minGb) || Number.isFinite(row?.recommendedGb);
    const noFigure = (m.unknownApps ?? 0) + (m.unmatchedApps ?? 0);
    const suffix = fallbackMode
      ? hasFigure && noFigure
        ? ` · 공식 수치 없는 app ${noFigure}개`
        : ""
      : m.otherApps
        ? m.unknownApps
          ? " · 미확인 app 있음"
          : " 기준"
        : "";
    setText(
      mem.context,
      // With no figure the result line already says so; the context names what was compared instead.
      `${m.mode === "example" ? "예시 · " : m.mode === "experience" ? "체험 앱 대응 · " : ""}${fallbackMode && !hasFigure ? (noFigure ? `app ${noFigure}개` : "선택한 app 없음") : appLabel}${suffix}`,
    );
    mem.context.title = row?.label ?? "";
    const markers = [row?.minGb, row?.recommendedGb];
    capacityRows.memory.forEach((r, i) => {
      const value = i === 0 ? m.baseGb : m.selectedGb;
      setText(r.caption, gb(value));
      r.fill.style.width = `${(value / m.scaleGb) * 100}%`;
      r.markers.forEach((marker, k) => {
        marker.hidden =
          !Number.isFinite(markers[k]) || m.state === "unsupported";
        if (!marker.hidden)
          marker.style.left = `${(markers[k] / m.scaleGb) * 100}%`;
      });
    });
    const threshold = [
      Number.isFinite(row?.minGb) ? `최소 ${gb(row.minGb)}` : null,
      Number.isFinite(row?.recommendedGb)
        ? `권장 ${gb(row.recommendedGb)}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    setText(mem.key, threshold || "공식 메모리 수치 미확인");
    const memoryResult = {
      "below-minimum": `최소 ${gb(row?.minGb ?? 0)}에 못 미칩니다.`,
      "below-recommended": `${Number.isFinite(row?.minGb) ? "최소 이상 · " : ""}권장 ${gb(row?.recommendedGb ?? 0)} 미만`,
      "at-recommended": `권장 ${gb(row?.recommendedGb ?? 0)} 수치 이상`,
      "at-minimum": `최소 ${gb(row?.minGb ?? 0)} 수치 이상`,
      unknown: "공식 수치 없음",
      unsupported: "메모리를 늘려도 실행 환경은 맞지 않습니다.",
    }[m.state];
    setText(mem.result, memoryResult);
    mem.result.dataset.state = m.state;
    mem.graph.setAttribute(
      "aria-label",
      `${m.mode === "example" ? "예시 상황. " : ""}${appLabel}. 메모리 기본 ${gb(m.baseGb)}, 선택 ${gb(m.selectedGb)}. ${threshold}. ${memoryResult}. app 사용량을 합산한 값이 아닙니다.`,
    );

    const s = data.storage,
      ssd = panels.get("storage");
    setText(ssd.value, capacityLabel(s.selectedGb));
    setText(ssd.change, delta(s.deltaGb));
    setText(
      ssd.context,
      `${FILES[s.mode]} ${gb(s.filesGb)} · 변경`,
    );
    capacityRows.storage.forEach((r, i) => {
      const value = i === 0 ? s.baseGb : s.selectedGb,
        ratio = i === 0 ? s.baseFraction : s.selectedFraction,
        remainder = i === 0 ? s.baseRemainderGb : s.remainderGb;
      setText(r.caption, capacityLabel(value));
      r.fill.style.width = `${ratio * 100}%`;
      r.track.dataset.over = String(remainder < 0);
    });
    const storageResult =
      s.remainderGb < 0
        ? `파일만으로 ${gb(-s.remainderGb)} 초과`
        : s.remainderGb === 0
          ? "파일만으로 명목 용량을 채웁니다."
          : `파일 기준 ${gb(s.remainderGb)} 남음`;
    setText(ssd.key, "색칠한 영역은 같은 파일의 비율");
    setText(ssd.result, storageResult);
    ssd.result.dataset.state = s.remainderGb <= 0 ? "below-minimum" : "neutral";
    ssd.graph.setAttribute(
      "aria-label",
      `${FILES[s.mode]} ${gb(s.filesGb)}를 고정해 비교합니다. SSD 기본 ${capacityLabel(s.baseGb)}, 선택 ${capacityLabel(s.selectedGb)}. ${storageResult}. OS와 app의 공간은 제외합니다.`,
    );

    const p = panels.get(active);
    const related = changed
      ? changed.filter((id) => id !== active).map((id) => names[id])
      : [];
    const relatedText = related.length ? ` · ${related.join("·")}도 변경` : "";
    const contextText =
      active === "memory"
        ? `${m.mode === "example" ? "예시 " : m.mode === "experience" ? "체험 앱 대응 " : ""}${appLabel} · `
        : active === "storage"
          ? `${FILES[s.mode]} ${gb(s.filesGb)} · `
          : "";
    setText(
      status,
      `${names[active]} ${p.value.textContent}. ${active === "chip" ? chipWork.summary : contextText}${p.result.textContent}${relatedText}`,
    );
  }
  return {
    element,
    dialog: chipWork.dialog,
    sourceButton: chipWork.sourceButton,
    destroy: chipWork.destroy,
    update,
    get data() {
      return latest;
    },
  };
}

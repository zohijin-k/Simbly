// MacBook page · my last record.
// The criteria the user left in the spec experiences (the same records 작업과 기준 keeps), each read against the
// selected configuration: memory and storage say in one word whether the recorded work fits, with a bar. The chip
// card shows only the official option differences: the CPU and GPU experiences are virtual and not linked to a chip.
import {
  experienceSummary,
  memoryComparison,
  storageUsage,
  capacityLabel,
} from "../../../engine/experience.mjs";
import { h, evTag } from "../../ui.js";
import { acknowledge } from "../../components/service/interaction.js";
import { save } from "../../store.js";
import { sv, gb } from "./common.js";
import { size } from "./mac-baseline.js";
import { NAMES, pressureOf } from "./studio-memory.js?v=20261209-journey";

/** The baseline (saved criteria, else the last state of a tried experience) in the shape 작업과 기준 reads. */
function recordChoices(baseline) {
  return {
    memory: baseline.memory && {
      workspace: baseline.memory.workspace,
      capacityGb: baseline.memory.capacityGb ?? 16,
    },
    storage: baseline.storage && {
      lib: baseline.storage.lib,
      capacityGb: baseline.storage.capacityGb ?? 512,
    },
  };
}

// Usage against the selected capacity; the part past the capacity is drawn outside the track.
function usageBar(label) {
  const used = h("span", { class: "mac-record-used" });
  const reserve = h("span", { class: "mac-record-reserve" });
  const over = h("span", { class: "mac-record-over" });
  const track = h(
    "div",
    { class: "mac-record-track", role: "img", "aria-label": label },
    reserve,
    used,
    over,
  );
  return {
    track,
    set({ usedGb, reserveGb = 0, capacityGb, text }) {
      const total = usedGb + reserveGb;
      const scale = Math.max(total, capacityGb);
      const pct = (v) => `${(Math.min(v, capacityGb) / scale) * 100}%`;
      track.style.setProperty("--cap", `${(capacityGb / scale) * 100}%`);
      reserve.style.width = pct(reserveGb);
      used.style.left = pct(reserveGb);
      used.style.width = `${((Math.min(total, capacityGb) - Math.min(reserveGb, capacityGb)) / scale) * 100}%`;
      over.hidden = total <= capacityGb;
      over.style.left = `${(capacityGb / scale) * 100}%`;
      track.setAttribute("aria-label", text);
    },
  };
}

const capLabel = (gb) => (gb >= 1000 ? `${gb / 1000}TB` : `${gb}GB`);
/**
 * What the chip choice changes, read only from the Apple catalog: which core counts differ between the options,
 * and which memory or SSD capacities come with which chip. Nothing here estimates speed or FPS.
 */
export function chipGuide(entry) {
  const opts = entry.chipOptions;
  const values = (k) => [...new Set(opts.map((o) => o[k]))].sort((a, b) => a - b);
  const cpuSame = values("cpuCores").length === 1;
  const gpuSame = values("gpuCores").length === 1;
  const short = (o) =>
    cpuSame ? `${o.gpuCores}코어 GPU` : gpuSame ? `${o.cpuCores}코어 CPU` : o.label.replace(", ", " · ");
  const difference =
    opts.length < 2
      ? "이 모델의 칩 구성은 하나입니다"
      : cpuSame && !gpuSame
        ? `선택지 차이는 GPU 코어(${values("gpuCores").join("·")}개)뿐이고, CPU ${opts[0].cpuCores}코어는 같습니다`
        : gpuSame && !cpuSame
          ? `선택지 차이는 CPU 코어(${values("cpuCores").join("·")}개)뿐이고, GPU ${opts[0].gpuCores}코어는 같습니다`
          : `선택지마다 CPU 코어(${values("cpuCores").join("·")}개)와 GPU 코어(${values("gpuCores").join("·")}개)가 다릅니다`;
  const rules = [];
  const required = new Map();
  for (const [kind, req, all] of [
    ["메모리", entry.memoryRequirements, entry.memoryGb],
    ["SSD", entry.storageRequirements, entry.storageGb],
  ])
    for (const [gb, id] of Object.entries(req ?? {})) {
      const byKind = required.get(id) ?? new Map();
      byKind.set(kind, { all, caps: [...(byKind.get(kind)?.caps ?? []), Number(gb)] });
      required.set(id, byKind);
    }
  for (const [id, byKind] of required) {
    const chip = opts.find((o) => o.id === id);
    if (!chip) continue;
    const parts = [...byKind].map(([kind, { all, caps }]) => {
      caps.sort((a, b) => a - b);
      const upward = all.filter((gb) => gb >= caps[0]);
      return upward.length === caps.length && caps.length > 1
        ? `${kind} ${capLabel(caps[0])} 이상`
        : `${kind} ${caps.map(capLabel).join("·")}`;
    });
    const phrase = parts.join(" 또는 ");
    rules.push(`${phrase}${phrase.endsWith("이상") ? "을" : "를"} 고르면 ${short(chip)} 칩으로 바뀝니다`);
  }
  for (const chip of opts) {
    const parts = [
      chip.allowedMemoryGb && `메모리 ${chip.allowedMemoryGb.map(capLabel).join("·")}`,
      chip.allowedStorageGb && `SSD ${chip.allowedStorageGb.map(capLabel).join("·")}`,
    ].filter(Boolean);
    if (parts.length) rules.push(`${short(chip)} 칩은 ${parts.join(" · ")} 구성에서만 있습니다`);
  }
  return {
    multiple: opts.length > 1,
    cpuSame,
    gpuSame,
    cpuCores: values("cpuCores"),
    gpuCores: values("gpuCores"),
    difference,
    rules,
    source: entry.configurationSource
      ? { url: entry.configurationSource.url, label: `Apple 구성 안내 · ${entry.configurationSource.checkedAt} 확인` }
      : entry.source?.url
        ? { url: entry.source.url, label: `Apple 공식 사양${entry.source.checkedAt ? ` · ${entry.source.checkedAt} 확인` : ""}` }
        : null,
  };
}

export function createMacRecord(ctx, { baseline, entry = null }) {
  const choices = recordChoices(baseline);
  const items = new Map(
    experienceSummary(ctx.svc, choices).items.map((x) => [x.id, x]),
  );
  const status = h("p", { class: "sr", role: "status", "aria-live": "polite" });
  const views = {};

  const link = (href, text, onclick = null) =>
    h("a", { class: "mac-record-link", href, onclick }, text);
  const empty = (id, name) =>
    h(
      "div",
      { class: "mac-record-empty" },
      h("span", {}, "아직 체험 전입니다"),
      link(`#/studio/${id}`, `${name} 체험하기`),
    );

  // Memory and storage: verdict word, amount, bar, and one line of what the record holds.
  function fitCard(id, title, recorded, detail, action) {
    const verdict = h("strong", { class: "mac-record-verdict" });
    const amount = h("span", { class: "mac-record-amount" });
    const bar = usageBar(title);
    const scale = h("p", { class: "mac-record-scale" });
    views[id] = { verdict, amount, bar, scale };
    return h(
      "li",
      { class: "mac-record-card", "data-record": id },
      h("div", { class: "mac-record-head" }, h("h3", {}, title), recorded ? action : null),
      recorded
        ? [
            h("p", { class: "mac-record-result" }, verdict, amount),
            bar.track,
            scale,
            h("p", { class: "mac-record-detail" }, detail),
          ]
        : empty(id, title),
    );
  }

  const memory = choices.memory;
  const memoryApps = memory?.workspace.open.map((p) => NAMES[p] ?? p) ?? [];
  const storageFiles = choices.storage?.lib.reduce(
    (sum, id) => sum + ctx.svc.storage.files.find((f) => f.id === id).gb,
    0,
  );
  const memoryCard = fitCard(
    "memory",
    "메모리",
    items.has("memory"),
    memoryApps.length > 2
      ? `${memoryApps.slice(0, 2).join(" · ")} 외 ${memoryApps.length - 2}개`
      : memoryApps.join(" · "),
    link("#/studio/memory", "다시 열기", () => {
      // Same as 작업과 기준: the record reopens as the memory experience's workspace.
      if (!baseline.memory?.saved) return;
      sv(ctx).memory.workspace = structuredClone(memory.workspace);
      sv(ctx).memory.focusCap = memory.capacityGb;
      save();
    }),
  );
  const storageCard = fitCard(
    "storage",
    "저장 공간",
    items.has("storage"),
    `내 파일 ${size(storageFiles ?? 0)} + 시스템 ${ctx.svc.storage.systemReserveGb}GB (예시)`,
    link("#/studio/storage", "다시 체험"),
  );

  // Chip: the official difference between the chip options and Apple's configuration rules only.
  // The CPU and GPU experiences are virtual conditions with no measured link to any chip, so they are not
  // carried onto this page (they stay in the experiences and in 작업과 기준).
  const guide = entry ? chipGuide(entry) : null;
  const chipName = h("span", { class: "mac-record-chip-name" });
  const chipCard = h(
    "li",
    { class: "mac-record-card mac-record-chip", "data-record": "chip" },
    h(
      "div",
      { class: "mac-record-head" },
      h("div", { class: "mac-record-chip-heading" }, h("h3", {}, "칩"), chipName),
    ),
    guide
      ? h(
          "div",
          { class: "mac-record-chip-guide" },
          h("p", { class: "mac-record-chip-diff" }, guide.difference),
          ...guide.rules.map((rule) => h("p", { class: "mac-record-detail" }, rule)),
          guide.source
            ? h(
                "p",
                { class: "mac-record-detail" },
                h(
                  "a",
                  { href: guide.source.url, target: "_blank", rel: "noopener" },
                  guide.source.label,
                ),
              )
            : null,
        )
      : null,
  );

  const unsaved =
    (baseline.memory && !baseline.memory.saved) ||
    (baseline.storage && !baseline.storage.saved);
  const bar = h(
    "div",
    { class: "mac-record-bar" },
    h(
      "div",
      { class: "mac-record-heading" },
      h("h2", { class: "mac-record-title" }, "마지막 체험"),
      evTag("Illustrative"),
      unsaved ? h("span", { class: "mac-record-unsaved" }, "일부 저장 전") : null,
    ),
  );
  const list = h("ul", { class: "mac-record-list" }, memoryCard, storageCard, chipCard);

  // Mobile: once the cards scroll away above the options, a bottom strip keeps the two verdicts in view,
  // so changing an option below still shows what happened to the record.
  const docked = {};
  const dockItem = (id, title) => {
    const word = h("strong", {});
    const amount = h("span", {});
    docked[id] = { word, amount };
    return h(
      "div",
      { class: "mac-record-dock-item", "data-record": id, hidden: !items.has(id) },
      h("span", { class: "mac-record-dock-title" }, title, " ", word),
      h("span", { class: "mac-record-dock-result" }, amount),
    );
  };
  const dock = h(
    "div",
    {
      class: "mac-record-dock",
      role: "group",
      "aria-label": "선택한 사양의 기록 판정",
      "data-visible": "false",
    },
    dockItem("memory", "메모리"),
    dockItem("storage", "저장 공간"),
    h(
      "button",
      {
        type: "button",
        class: "mac-record-dock-top",
        "aria-label": "마지막 체험으로 이동",
        onclick: () => {
          list.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
          bar.querySelector(".mac-record-title").focus({ preventScroll: true });
        },
      },
      "체험 ↑",
    ),
  );
  const hasDock = items.has("memory") || items.has("storage");
  const observer =
    hasDock && "IntersectionObserver" in window
      ? new IntersectionObserver(([entry]) => {
          dock.dataset.visible = String(
            !entry.isIntersecting && entry.boundingClientRect.top < 0,
          );
        })
      : null;
  observer?.observe(list);

  const element = h(
    "div",
    { class: "work-card mac-record" },
    bar,
    list,
    status,
    hasDock ? dock : null,
  );
  bar.querySelector(".mac-record-title").tabIndex = -1;

  // level: fit, tight (fits with little room, as the memory experience calls it) or over.
  function setFit(id, level, amountText, barValues, scaleText) {
    const v = views[id];
    if (!v || !items.has(id)) return;
    v.verdict.textContent = level === "over" ? "넘침" : "들어감";
    v.verdict.closest(".mac-record-card").dataset.level = level;
    const changed = v.amount.textContent && v.amount.textContent !== amountText;
    v.amount.textContent = amountText;
    v.bar.set(barValues);
    v.scale.textContent = scaleText;
    const d = docked[id];
    d.word.textContent = v.verdict.textContent;
    d.amount.textContent = amountText;
    d.word.parentElement.parentElement.dataset.level = level;
    if (changed) {
      acknowledge(v.verdict.parentElement);
      acknowledge(d.word.parentElement.parentElement);
    }
  }

  return {
    element,
    bar,
    update(picks, group = null) {
      chipName.textContent = picks.chip.label.replace(", ", " · ");
      if (items.has("memory")) {
        const capacityGb = picks.memory.gb;
        const cmp = memoryComparison(ctx.svc, memory.workspace, [capacityGb]);
        const row = cmp.rows[0];
        const level = !row.fits ? "over" : pressureOf(cmp.totalGb, capacityGb) === "tight" ? "tight" : "fit";
        setFit(
          "memory",
          level,
          row.fits ? `${gb(row.remainingGb.value)} 남음` : `${gb(row.overGb.value)} 초과`,
          {
            usedGb: cmp.totalGb,
            capacityGb,
            text: `${capacityGb}GB 중 ${gb(cmp.totalGb)} 사용 (가상)`,
          },
          `${gb(cmp.totalGb)} / ${capacityGb}GB`,
        );
      }
      if (items.has("storage")) {
        const capacityGb = picks.storage.gb;
        const u = storageUsage(ctx.svc, choices.storage.lib, capacityGb);
        const system = ctx.svc.storage.systemReserveGb;
        const required = storageFiles + system;
        setFit(
          "storage",
          u.full ? "over" : "fit",
          u.full
            ? `${size(+(required - capacityGb).toFixed(1))} 초과`
            : `${size(u.freeGb.value)} 남음`,
          {
            usedGb: storageFiles,
            reserveGb: system,
            capacityGb,
            text: `${capacityLabel(capacityGb)} 중 ${size(required)} 필요 (시스템 예시 포함)`,
          },
          `${size(required)} / ${capacityLabel(capacityGb)}`,
        );
      }
      if ((group === "memory" || group === "storage") && items.has(group))
        status.textContent = `${group === "memory" ? "메모리" : "저장 공간"} ${views[group].verdict.textContent}, ${views[group].amount.textContent}`;
    },
    destroy() {
      observer?.disconnect();
    },
  };
}

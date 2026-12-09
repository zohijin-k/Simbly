import { revealResult } from "../../components/service/interaction.js";
import {
  evaluateConfiguration,
  compareConfigurations,
  findCapacityConfigurations,
} from "../../../engine/configuration/experience.mjs";
import { createConfigurationEditor } from "../../components/service/configuration-editor.js";
import { h, toast } from "../../ui.js";
import { save } from "../../store.js";
import {
  memoryComparison,
  storageUsage,
  capacityLabel,
} from "../../../engine/index.mjs";
import { sv, gb } from "./common.js";
import { createPurchasePreview } from "../../components/service/purchase-preview.js";
import { createMacLivePreview } from "../../components/service/mac-live-preview.js";
import {
  experienceBaseline,
  memoryOptionResult,
  storageOptionResult,
  officialAppsFor,
} from "./mac-baseline.js";
import { createMacRecord } from "./mac-record.js";
import { saveCurrentConfiguration } from "../../components/service/configuration-history.js";
import { configurationState } from "../../components/service/configuration-editor.js";
import {
  activateMacModel,
  makeMacModel,
  normalizeMacPicks,
  selectMacOption,
} from "./mac-models.js";
const link = (url, text) =>
  h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text);
export function renderMacGuide(root, ctx, [modelId]) {
  const state = sv(ctx).mac;
  const mac = activateMacModel(ctx, modelId ?? state.modelId);
  const baseline = experienceBaseline(ctx);
  const optionResult = (groupId, option) =>
    groupId === "memory"
      ? memoryOptionResult(ctx, baseline, option.gb)
      : groupId === "storage"
        ? storageOptionResult(ctx, baseline, option.gb)
        : null;
  const selected = { ...state.picks };
  const entry = mac.catalogEntry;
  const optionOf = (id) =>
    mac.groups
      .find((g) => g.id === id)
      .options.find((o) => o.id === selected[id]);
  const compatibility = h(
    "p",
    { class: "mac-config-compatibility", role: "status" },
    "",
  );
  if (ctx.purchaseHandoff) {
    const { group, gb, applied } = ctx.purchaseHandoff;
    compatibility.textContent = applied
      ? `체험에서 고른 ${group === "memory" ? "메모리" : "SSD"} ${gb}GB로 시작합니다. 실제 필요한 조건은 쓰는 app과 따로 비교합니다.`
      : `체험에서 고른 ${group === "memory" ? "메모리" : "SSD"} ${gb}GB는 이 모델에서 제공하지 않습니다. 모델을 바꾸어 비교할 수 있습니다.`;
    delete ctx.purchaseHandoff;
  }
  const controls = new Map();
  const summary = h("dl", { class: "mac-config-list" });
  const detailsBody = h("div", { class: "mac-details-body" });
  const detailsDialog = h(
    "dialog",
    { class: "mac-details-dialog", "aria-labelledby": "mac-details-title" },
    h(
      "header",
      { class: "mac-details-header" },
      h("h2", { id: "mac-details-title" }, "가상 사용량 체험 · 세부 설정"),
      h(
        "button",
        { type: "button", class: "btn", onclick: () => detailsDialog.close() },
        "닫기",
      ),
    ),
    detailsBody,
  );
  let dialogOpener = null;
  detailsDialog.addEventListener("close", () => {
    const target =
      dialogOpener?.isConnected && !dialogOpener.disabled
        ? dialogOpener
        : root.querySelector(".mac-workload-edit");
    target?.focus({ preventScroll: true });
  });
  function openDetails(target = null) {
    if (!detailsDialog.open) {
      dialogOpener = document.activeElement;
      detailsDialog.showModal();
    }
    if (target) {
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    }
  }
  function openEditor(field = null) {
    openDetails();
    editor.open(field);
  }
  const editor = createConfigurationEditor(ctx, () => {
    save();
    draw();
  });
  const args = () => ({
    config: ctx.svc,
    service: sv(ctx),
    catalog: ctx.macCatalog,
    template: ctx.macTemplate,
  });
  const capacityResults = h("div", {
    class: "configuration-capacity-results",
    "aria-live": "polite",
  });
  let searched = false;
  const technical = h("p", { class: "mac-chip-current" });
  const compareSlot = h("section", {
    class: "mac-model-comparison",
    tabindex: -1,
    "aria-label": "모델 구성 비교",
  });
  const quickMemory = h("button", {
    type: "button",
    class: "btn primary",
    onclick: () => compareAlternative("memory"),
  });
  const quickStorage = h("button", {
    type: "button",
    class: "btn",
    onclick: () => compareAlternative("storage"),
  });
  const preview = createMacLivePreview(
    ctx,
    () => {
      save();
      draw();
    },
    { onConfigureReserve: () => openEditor("reserve") },
  );
  const guidance = createPurchasePreview(ctx, {
    mac,
    getPicks: () => ({ ...selected }),
    // The official SSD card uses the same files as the storage simulation tab unless the user typed a size.
    getFallbackFiles: () => {
      const lib = baseline.storage?.lib ?? sv(ctx).storage.lib;
      return {
        gb: +lib
          .reduce(
            (sum, id) =>
              sum + (ctx.svc.storage.files.find((f) => f.id === id)?.gb ?? 0),
            0,
          )
          .toFixed(2),
        mode: baseline.storage ? "experience" : "example",
      };
    },
    // The official memory card follows the same apps as the memory simulation tab unless the user picked apps.
    getFallbackApps: () => officialAppsFor(ctx, baseline),
    onChoose: (picks) => {
      Object.assign(selected, picks);
      commit();
      draw("memory");
    },
  });
  // The left card shows the last record from the experiences; the chip work scene is not repeated here.
  const chipColumns = guidance.element.querySelector(".impact-columns");
  const simParent = chipColumns.parentNode,
    simNext = chipColumns.nextSibling;
  chipColumns.remove();
  const record = createMacRecord(ctx, { baseline, entry });
  simParent.insertBefore(record.element, simNext);
  // One calm card: the record title row carries the links, and the official-condition cards wait in a closed section.
  const toolbar = guidance.element.querySelector(".mac-preview-toolbar");
  record.bar.append(toolbar.querySelector(".purchase-more"));
  const official = h(
    "details",
    { class: "mac-official" },
    h(
      "summary",
      {},
      h("span", { class: "mac-official-title" }, "공식 조건 대조"),
      h("span", { class: "mac-official-note" }, "app 공식 수치 · 가상 체험과 따로 계산"),
    ),
    h(
      "div",
      { class: "mac-official-body" },
      // One line on what is compared, with the way to change the apps it is compared for.
      h(
        "div",
        { class: "mac-official-head" },
        Object.assign(guidance.element.querySelector(".purchase-preview-scope"), {
          textContent: "메모리는 app별 공식 최소·권장, SSD는 내 파일과 명목 용량만 대조합니다.",
        }),
        toolbar.querySelector(".work-profile-button"),
      ),
      guidance.element.querySelector(".impact-capacities"),
    ),
  );
  toolbar.remove();
  record.element.after(official);
  state.compared = Array.isArray(state.compared)
    ? state.compared
        .filter((s) => ctx.macCatalog.models.some((m) => m.id === s.modelId))
        .slice(0, 3)
    : [];
  function commit() {
    state.picks = { ...selected };
    sv(ctx).memory.focusCap = optionOf("memory").gb;
    sv(ctx).storage.capacityGb = optionOf("storage").gb;
    sv(ctx).storage.extraCap = optionOf("storage").gb;
    state.modelPicks[entry.id] = { ...selected };
    save();
  }
  function choose(groupId, option) {
    const before = { ...selected };
    Object.assign(selected, selectMacOption(mac, selected, groupId, option.id));
    const dependent = mac.groups.filter(
      (g) => g.id !== groupId && before[g.id] !== selected[g.id],
    );
    compatibility.textContent = dependent.length
      ? `${option.label} 선택: ${dependent.map((g) => optionOf(g.id).label).join(" · ")} 구성`
      : "";
    commit();
    draw(groupId);
  }
  // When an experience baseline exists, the option help names what the option results are measured against.
  function basisText(g) {
    const first = g.options[0];
    const r = first && optionResult(g.id, first);
    if (!r) return null;
    return g.id === "memory"
      ? `메모리 체험 기준 · 가상 사용량 ${gb(r.totalGb)}`
      : `저장 공간 체험 기준 · 내 파일 ${gb(r.filesGb)}, 시스템 예시 ${gb(ctx.svc.storage.systemReserveGb)} 제외`;
  }
  function step(g) {
    const opts = h("div", {
      class: "mac-choice-list",
      "data-count": g.options.length,
      role: "radiogroup",
      "aria-label": g.label,
    });
    for (const option of g.options) {
      const result = optionResult(g.id, option);
      const input = h("input", {
        type: "radio",
        name: `mac-${g.id}`,
        value: option.id,
        "data-option": option.id,
        "aria-label": result
          ? `${option.label}, 체험 기준 ${result.text}`
          : option.label,
        onchange: () => choose(g.id, option),
        onclick: () => {
          if (selected[g.id] === option.id) draw(g.id);
        },
      });
      const label = h(
        "label",
        { class: "mac-choice" },
        input,
        h(
          "span",
          { class: "mac-choice-copy" },
          h(
            "strong",
            {},
            g.id === "chip"
              ? `${option.cpuCores}코어 CPU, ${option.gpuCores}코어 GPU`
              : option.label,
          ),
          g.id === "chip"
            ? h(
                "span",
                { class: "mac-chip-model" },
                entry.chip === "M6"
                  ? "듀얼 16코어 Neural Engine"
                  : "16코어 Neural Engine",
              )
            : null,
          option.detail && !["memory", "storage", "chip"].includes(g.id)
            ? h("span", {}, option.detail)
            : null,
          result
            ? h(
                "span",
                { class: "mac-choice-result", "data-level": result.level },
                result.text,
              )
            : null,
        ),
        option.base
          ? h("span", { class: "mac-choice-base" }, "기본 구성")
          : null,
      );
      controls.set(`${g.id}/${option.id}`, { input, label });
      opts.append(label);
    }
    const title =
      g.id === "memory"
        ? "통합 메모리"
        : g.id === "storage"
          ? "SSD 저장 장치"
          : `${entry.chip} 칩`;
    opts.id = `mac-options-${g.id}`;
    return h(
      "section",
      { class: "mac-config-step", "data-group": g.id },
      h("h2", { class: "mac-option-title" }, title),
      h(
        "p",
        { class: "novice-option-help" },
        basisText(g) ??
          {
            chip: "CPU는 작업 처리, GPU는 그래픽 처리를 맡습니다.",
            memory: "켜 둔 app과 작업이 쓰는 공간입니다.",
            storage: "전원을 꺼도 남는 app과 파일의 보관 공간입니다.",
          }[g.id],
      ),
      opts,
    );
  }
  function drawComparisons() {
    if (!state.compared.length) {
      compareSlot.replaceChildren();
      compareSlot.hidden = true;
      return;
    }
    compareSlot.hidden = false;
    const comparison = compareConfigurations(
      args(),
      state.compared.map((r) => ({
        modelId: r.modelId,
        picks: normalizeMacPicks(
          makeMacModel(
            ctx.macTemplate,
            ctx.macCatalog.models.find((m) => m.id === r.modelId),
          ),
          r.picks,
        ),
      })),
    );
    const records = state.compared.map((r, index) => {
      const e = ctx.macCatalog.models.find((m) => m.id === r.modelId);
      const model = makeMacModel(ctx.macTemplate, e);
      const picks = normalizeMacPicks(model, r.picks);
      const mem = model.groups[1].options.find((o) => o.id === picks.memory).gb;
      const ssd = model.groups[2].options.find(
        (o) => o.id === picks.storage,
      ).gb;
      const memory = memoryComparison(ctx.svc, sv(ctx).memory.workspace, [mem])
        .rows[0];
      const storage = storageUsage(ctx.svc, sv(ctx).storage.lib, ssd);
      return {
        e,
        mem,
        ssd,
        memory,
        storage,
        evaluation: comparison.rows[index],
        picks,
      };
    });
    const rows = [
      ["출시", (r) => `${r.e.year}년`],
      ["칩", (r) => r.e.chip],
      [
        "CPU·GPU 구성",
        (r) =>
          makeMacModel(ctx.macTemplate, r.e).groups[0].options.find(
            (o) => o.id === r.picks.chip,
          ).label,
      ],
      ["화면", (r) => `${r.e.displayInches}형 ${r.e.display}`],
      ["무게", (r) => `약 ${r.e.weightKg}kg`],
      ["메모리", (r) => capacityLabel(r.mem)],
      ["저장 공간", (r) => capacityLabel(r.ssd)],
      [
        "작업 메모리",
        (r) =>
          r.evaluation.memory.fits
            ? `${gb(r.evaluation.memory.remainingGb)} 여유`
            : `${gb(r.evaluation.memory.overGb)} 수요 초과`,
      ],
      [
        "저장 공간 여유",
        (r) =>
          r.evaluation.storage.overGb > 0
            ? `${gb(r.evaluation.storage.overGb)} 부족`
            : r.evaluation.storage.lowerBoundOnly
              ? "미확인 · 시스템 공간 미설정"
              : `${gb(r.evaluation.storage.remainingGb)} 여유`,
      ],
      [
        "설정한 여유 목표",
        (r) =>
          r.evaluation.status === "capacity-only"
            ? "용량 조건 충족"
            : r.evaluation.status === "unknown"
              ? "확인할 조건 있음"
              : "목표 용량 부족",
      ],
      ["실제 작업 속도", () => "미확인"],
    ];
    const head = h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", { scope: "col" }, "항목"),
        records.map((r, i) =>
          h(
            "th",
            { scope: "col" },
            h("strong", {}, `MacBook ${r.e.family} ${r.e.size}`),
            h(
              "span",
              { class: "model-table-sub" },
              `${r.e.chip} · ${r.e.year}`,
            ),
            h(
              "button",
              {
                type: "button",
                class: "btn text",
                "aria-label": `비교 ${i + 1} 제거`,
                onclick: () => {
                  state.compared.splice(i, 1);
                  save();
                  draw();
                  if (!compareSlot.hidden)
                    compareSlot.focus({ preventScroll: true });
                },
              },
              "제거",
            ),
          ),
        ),
      ),
    );
    const body = h(
      "tbody",
      {},
      rows.map(([name, value]) =>
        h(
          "tr",
          {},
          h(
            "th",
            { scope: "row" },
            name,
            (name === "메모리" && comparison.changed.memory) ||
              (name === "저장 공간" && comparison.changed.storage) ||
              (name === "CPU·GPU 구성" && comparison.changed.chip)
              ? h("span", { class: "configuration-changed" }, "옵션 다름")
              : null,
          ),
          records.map((r) => h("td", {}, value(r))),
        ),
      ),
      h(
        "tr",
        {},
        h("th", { scope: "row" }, "공식 사양"),
        records.map((r) => h("td", {}, link(r.e.source.url, "Apple"))),
      ),
    );
    const table = h(
      "div",
      {
        class: "table-scroll",
        tabindex: 0,
        role: "region",
        "aria-label": "모델 비교 표",
      },
      h("table", { class: "svc-table" }, head, body),
    );
    compareSlot.replaceChildren(
      h("h2", {}, "모델·용량 비교"),
      h(
        "p",
        { class: "lede" },
        "같은 작업과 파일을 각 구성에 적용한 결과입니다.",
      ),
      table,
      h(
        "p",
        { class: "small muted" },
        "모든 구성에 현재 작업과 파일, 같은 여유 목표를 적용했습니다. 옵션이 다른 행은 따로 표시합니다. 실제 실행 속도는 미확인입니다.",
      ),
    );
  }
  function draw(groupId = null) {
    controls.forEach(({ input, label }, key) => {
      const [g, o] = key.split("/");
      input.checked = selected[g] === o;
      input.disabled = false;
      label.classList.toggle("is-selected", input.checked);
      label.classList.toggle("is-unavailable", input.disabled);
    });
    summary.replaceChildren(
      ...["memory", "storage"].map((id) =>
        h(
          "div",
          {},
          h("dt", {}, id === "memory" ? "메모리" : "저장 공간"),
          h("dd", {}, optionOf(id).label),
        ),
      ),
    );
    technical.textContent = optionOf("chip").label;
    guidance.update(
      {
        chip: optionOf("chip"),
        memory: optionOf("memory"),
        storage: optionOf("storage"),
      },
      groupId,
    );
    preview.update({
      memory: optionOf("memory"),
      storage: optionOf("storage"),
    });
    record.update(
      {
        chip: optionOf("chip"),
        memory: optionOf("memory"),
        storage: optionOf("storage"),
      },
      groupId,
    );
    const alternate = (id) => {
      const group = mac.groups.find((g) => g.id === id),
        current = optionOf(id);
      return (
        group.options.find((o) => o.gb > current.gb) ??
        group.options.find((o) => o.id !== current.id)
      );
    };
    quickMemory.textContent = `${alternate("memory")?.label ?? "다른 용량"} 메모리와 비교`;
    quickStorage.textContent = `${alternate("storage")?.label ?? "다른 용량"} SSD와 비교`;
    editor.update();
    drawSave();
    if (searched) drawCapacityResults();
    drawComparisons();
  }
  function compareAlternative(groupId) {
    const group = mac.groups.find((g) => g.id === groupId),
      current = optionOf(groupId);
    const alternative =
      group.options.find((o) => o.gb > current.gb) ??
      group.options.find((o) => o.id !== current.id);
    if (!alternative) return;
    const variant = normalizeMacPicks(mac, {
      ...selected,
      [groupId]: alternative.id,
    });
    for (const picks of [selected, variant]) {
      if (
        state.compared.some(
          (r) =>
            r.modelId === entry.id &&
            JSON.stringify(r.picks) === JSON.stringify(picks),
        )
      )
        continue;
      if (state.compared.length >= 3) {
        toast("비교 목록에서 한 구성을 빼면 다른 용량을 추가할 수 있습니다.");
        break;
      }
      state.compared.push({ modelId: entry.id, picks: { ...picks } });
    }
    commit();
    draw();
    openDetails(compareSlot);
    revealResult(compareSlot);
  }
  function drawCapacityResults() {
    const result = findCapacityConfigurations({ ...args(), modelId: entry.id });
    capacityResults.replaceChildren(h("p", {}, result.reason));
    if (result.unknownCount)
      capacityResults.append(
        h(
          "button",
          { type: "button", class: "btn text", onclick: () => openEditor() },
          "시스템 공간 설정",
        ),
      );
    for (const row of result.minimal.slice(0, 6))
      capacityResults.append(
        h(
          "div",
          { class: "configuration-capacity-choice" },
          h(
            "span",
            {},
            `${capacityLabel(row.memoryGb)} 메모리 · ${capacityLabel(row.storageGb)} SSD`,
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn",
              onclick: () => {
                Object.assign(selected, row.picks);
                commit();
                draw();
                controls.get(`memory/${selected.memory}`)?.input.focus();
              },
            },
            "이 용량 선택",
          ),
        ),
      );
  }
  const modelSelect = h("select", {
    "aria-label": "MacBook 모델",
    onchange: () => {
      commit();
      location.hash = `#/mac/${modelSelect.value}`;
    },
  });
  for (const family of ["Air", "Pro"])
    modelSelect.append(
      h(
        "optgroup",
        { label: `MacBook ${family}` },
        ctx.macCatalog.models
          .filter((m) => m.family === family)
          .map((m) =>
            h(
              "option",
              { value: m.id, selected: m.id === entry.id },
              `${m.family} ${m.size} · ${m.chip} · ${m.year}`,
            ),
          ),
      ),
    );
  const chipHelp = h(
    "details",
    { class: "mac-chip-help" },
    h("summary", {}, "CPU·GPU와 코어 수"),
    h(
      "p",
      {},
      "CPU는 계산을, GPU는 그래픽 처리를 맡습니다. 코어는 그 일을 나누어 맡는 처리 단위입니다.",
    ),
    h(
      "p",
      {},
      "코어 수만으로 실제 작업 속도를 정할 수는 없습니다. 이 화면에서는 선택한 용량에 맞는 칩 구성을 함께 적용합니다.",
    ),
    h("p", { class: "mac-chip-current-label" }, "현재 칩 구성"),
    technical,
    h(
      "p",
      { class: "small muted" },
      "칩은 CPU·GPU가 묶인 실제 구성으로 선택합니다. 용량에 따라 필요한 칩이 달라지며, 칩을 먼저 바꾸면 지원하는 용량 조합으로 함께 변경됩니다.",
    ),
  );
  const workloadEdit = h(
    "button",
    {
      type: "button",
      class: "btn text mac-workload-edit",
      onclick: () => openEditor(),
    },
    "예시 설정",
  );
  const previewTitle = preview.element.querySelector("h2");
  previewTitle.replaceChildren(
    h("span", {}, "작업 사용량 체험"),
    h("span", { class: "mac-preview-label" }, "예시"),
  );
  preview.element.prepend(
    h("div", { class: "mac-preview-toolbar" }, previewTitle, workloadEdit),
  );
  const product = h(
    "aside",
    { class: "mac-product", "aria-label": "작업 장면과 비교 결과" },
    guidance.element,
    h(
      "details",
      { class: "mac-product-details" },
      h("summary", {}, "제품 이미지와 공식 사양"),
      h(
        "figure",
        {},
        h(
          "div",
          { class: "mac-product-gallery" },
          h("img", {
            class: "mac-product-image mac-catalog-image",
            src: entry.image.src,
            alt: entry.image.alt,
            width: 1000,
            height: 1000,
            decoding: "async",
            loading: "lazy",
          }),
        ),
        h(
          "figcaption",
          { class: "mac-product-caption" },
          h("p", {}, `${entry.year} · ${entry.displayInches}형 · 약 ${entry.weightKg}kg`),
          h("p", {}, link(entry.image.source, "제품 이미지 · Apple"), " · ", link(mac.source.url, "공식 사양")),
        ),
      ),
    ),
  );
  // Saving the chosen configuration: the record keeps the model, chip·memory·SSD and the experiences behind them,
  // and 작업과 기준 lists it. The button keeps its size; "저장됨" shows until the selection or the work changes.
  const saveSignature = (record) =>
    JSON.stringify([record.selection, record.workload]);
  const saveButton = h(
    "button",
    {
      type: "button",
      class: "btn primary mac-save-button",
      onclick: () => {
        saveCurrentConfiguration(ctx);
        drawSave();
      },
    },
    "이 구성 저장",
  );
  const saveStatus = h("p", { class: "mac-save-status", role: "status" });
  const saveBlock = h("div", { class: "mac-save" }, saveButton, saveStatus);
  function drawSave() {
    const records = configurationState(ctx).records.filter((r) => r.status === "active");
    const current = saveSignature({
      selection: { modelId: entry.id, picks: { ...selected } },
      workload: {
        memory: sv(ctx).memory,
        storage: sv(ctx).storage,
        choices: sv(ctx).choices,
        preferences: configurationState(ctx).preferences,
      },
    });
    const saved = records.some((r) => saveSignature(r) === current);
    saveButton.textContent = saved ? "저장됨" : "이 구성 저장";
    saveButton.dataset.saved = String(saved);
    saveStatus.replaceChildren(
      ...(saved
        ? ["작업과 기준에 저장했습니다 · ", h("a", { href: "#/my-specs" }, "저장한 구성 보기")]
        : [records.length ? `저장한 구성 ${records.length}개 · ` : "", "선택과 체험 기준을 함께 남깁니다"]),
    );
  }
  const options = h(
    "div",
    {
      class: "mac-config-options",
      role: "region",
      "aria-label": "MacBook 구성 옵션",
      tabindex: -1,
    },
    h(
      "label",
      { class: "mac-model-switch" },
      h("span", {}, "모델"),
      h("div", { class: "mac-model-select" }, modelSelect),
    ),
    editor.element,
    ...mac.groups.map(step),
    compatibility,
    saveBlock,
    h(
      "div",
      {
        class: "configuration-quick-compare",
        "aria-label": "다른 용량과 비교",
      },
      quickMemory,
      quickStorage,
    ),
    h(
      "details",
      { class: "configuration-capacity-search" },
      h("summary", {}, "설정한 용량 조건 확인"),
      h(
        "p",
        {},
        "선택한 모델 안에서 작업 수요와 원하는 여유 공간을 충족하는 용량을 찾습니다. 구매 추천은 아닙니다.",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          onclick: () => {
            searched = true;
            drawCapacityResults();
          },
        },
        "가능한 용량 확인",
      ),
      capacityResults,
    ),
    h(
      "p",
      { class: "mac-auto-chip-note" },
      "CPU·GPU는 칩에 포함된 실제 코어 구성입니다. Neural Engine 등 고정 사양은 Apple 공식 사양에서 확인할 수 있습니다.",
    ),
    chipHelp,
    h(
      "div",
      { class: "configuration-virtual-links" },
      h("p", {}, "칩의 실제 성능과 분리된 가상 체험입니다."),
      h("a", { href: "#/studio/cpu" }, "처리 속도 체험"),
      h("a", { href: "#/studio/gpu" }, "화면 움직임 체험"),
    ),
  );
  const layout = h(
    "div",
    { class: "mac-config-layout" },
    product,
    options,
  );
  root.append(
    h(
      "section",
      { class: "page svc-mac mac-config mac-purchase" },
      h(
        "header",
        { class: "mac-config-heading" },
        h(
          "div",
          { class: "mac-heading-copy" },
          h("h1", {}, `MacBook ${entry.family} 구성하기`),
          h("p", {}, `${entry.chip} 칩 탑재 · ${entry.year}년 모델`),
        ),
        h("button", {
          class: "btn text mac-options-jump",
          type: "button",
          onclick: () => modelSelect.focus(),
        }, "구성 선택 ↓"),
      ),
      layout,
      compareSlot,
      h(
        "footer",
        { class: "mac-config-source", tabindex: -1 },
        h(
          "p",
          {},
          "제품 정보: ",
          link(mac.source.url, mac.model.label),
          ` · ${mac.source.checkedAt} 확인`,
        ),
        h(
          "p",
          {},
          "칩·메모리·SSD 용량은 Apple 공식 사양 기준입니다. 이전 모델은 출시 당시 사양이며 현재 판매 여부와 가격은 별도 확인이 필요합니다.",
        ),
      ),
    ),
  );
  for (const child of [...options.children]) {
    if (!child.matches("[data-group], .mac-model-switch, .mac-config-compatibility, .mac-save"))
      detailsBody.append(child);
  }
  const source = root.querySelector(".mac-config-source");
  if (entry.configurationSource)
    source.append(
      h(
        "p",
        {},
        link(entry.configurationSource.url, "Apple 구성 조합 안내"),
        ` · ${entry.configurationSource.checkedAt} 확인 · ${entry.configurationSource.note}`,
      ),
    );
  if (["air13-m4", "air13-m3"].includes(entry.id))
    source.append(
      h(
        "p",
        {},
        "이전 모델의 8코어 GPU는 공식 사양에서 확인한 기본 용량 조합만 제공합니다. 현재 주문 가능한 전체 조합을 뜻하지 않습니다.",
      ),
    );
  source.prepend(h("h3", {}, "제품 구성 근거"));
  source.append(
    h("h3", {}, "사용량 계산 근거"),
    h(
      "p",
      {},
      "메모리·파일 사용량은 Simbly 데모 예시 또는 직접 입력한 용량입니다. 남는 공간은 선택한 용량에서 해당 수요를 빼서 계산합니다. 실제 app 실측값과 칩별 작업 시간·FPS는 제공하지 않습니다.",
    ),
  );
  detailsBody.prepend(
    preview.element,
    h(
      "button",
      {
        type: "button",
        class: "btn text mac-evidence-jump",
        onclick: () => {
          source.scrollIntoView({ block: "start" });
        },
      },
      "구성과 사용량의 근거",
    ),
  );
  detailsBody.append(
    compareSlot,
    summary,
    root.querySelector(".mac-config-source"),
  );
  root.querySelector(".mac-config").append(detailsDialog, ...guidance.dialogs);
  // The legacy example editor is secondary; no demo values enter the purchase assessment.
  guidance.dialogs[1].append(
    h(
      "button",
      {
        type: "button",
        class: "btn text purchase-example-link",
        onclick: () => {
          guidance.dialogs[1].close();
          openDetails();
        },
      },
      "가상 사용량으로도 체험하기",
    ),
  );
  draw();
  return () => {
    guidance.destroy();
    if (detailsDialog.open) detailsDialog.close();
  };
}

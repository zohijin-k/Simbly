import { confirmArchive } from "../components/confirm-archive.js";
import { ensureMacModel } from "../store/legacy.js";
import { configurationState } from "../components/configuration-editor.js";
import {
  EXPERIENCES, experienceSummary, macSelections, sameGpuLane, validGpuCompared,
} from "../../engine/experience.mjs";
import { h, evTag, toast, download } from "../ui.js";
import { save } from "../store/index.js";
import { EXP, sv, gb } from "./common.js";
import { memoryRows } from "./rows.js";

const GPU_LABELS = {
  fps: "부드러움", latency: "반응 속도", pacing: "끊김", custom: "직접 설정", unknown: "항목 미상",
};

// 작업과 기준의 '체험으로 돌아가기': 기준을 고른 그때의 조건과 비교 대상으로 체험을 되돌린다.
// 저장된 기준(choices)은 바꾸지 않고, 예전 기록에 없는 값은 지금 조건을 그대로 둔다.
function reopenChoice(ctx, id, criterion = undefined) {
  const s = sv(ctx);
  const choice = s.choices[id];
  if (!choice) return;
  if (id === "memory" && choice.workspace) {
    s.memory.workspace = structuredClone(choice.workspace);
    s.memory.focusCap = choice.capacityGb;
  } else if (id === "cpu") {
    const cfg = ctx.svc.cpu;
    if (cfg.complexity.some((c) => c.id === choice.complexity))
      s.cpu.complexity = choice.complexity;
    const compared = cfg.multipliers.filter((m) => choice.compared?.includes(m));
    if (compared.length >= 2) s.cpu.multipliers = compared;
    else if (cfg.multipliers.includes(choice.multiplier) && !s.cpu.multipliers.includes(choice.multiplier))
      s.cpu.multipliers = [...s.cpu.multipliers, choice.multiplier];
  } else if (id === "gpu") {
    const compared = s.choices.gpu?.[criterion]?.compared;
    if (validGpuCompared(compared)) {
      s.gpu.lanes = compared.map((l) => ({ ...l }));
      s.gpu.pair = /** @type {import("../../engine/service/types.d.ts").GpuPair} */ (
        Object.entries(ctx.svc.gpu.pairs).find(
          ([, p]) => p.lanes.length === compared.length &&
            p.lanes.every((l, i) => sameGpuLane(l, compared[i])),
        )?.[0] ?? "custom");
    }
  } else if (id === "storage") {
    const { capacityGb, lib, copy } = s.choices.storage;
    const cfg = ctx.svc.storage;
    if (Array.isArray(lib)) s.storage.lib = [...lib];
    if (capacityGb !== undefined) {
      s.storage.capacityGb = capacityGb;
      if (!cfg.capacitiesGb.includes(capacityGb)) s.storage.extraCap = capacityGb;
    }
    const file = cfg.copySizes.find((c) => c.gb === copy?.sizeGb);
    if (file) s.storage.copy = file.id;
  }
  save();
}

/** @param {import("../../engine/service/types.d.ts").SummaryItem[]} items */
function gpuCriteriaCard(ctx, items) {
  return h(
    "li",
    { "data-summary": "gpu" },
    h("div", { class: "saved-entry-name" }, h("strong", {}, EXP.gpu.title)),
    items.filter((item) => item.id === "gpu").map((item) =>
      h(
        "div",
        { "data-gpu-criterion": item.criterion },
        h("small", { class: "saved-condition-detail" }, GPU_LABELS[item.criterion]),
        h("span", { class: "svc-sum-cond" }, item.condition, " ", evTag(item.class)),
        h(
          "span",
          { class: "svc-sum-text" },
          item.text,
          h(
            "a",
            { href: "#/studio/gpu", onclick: () => reopenChoice(ctx, "gpu", item.criterion) },
            "체험으로 돌아가기",
          ),
        ),
      ),
    ),
  );
}

/** An experience not chosen yet keeps its card, so the grid stays whole. */
function pendingCriterion(id) {
  const name = { cpu: "CPU", gpu: "GPU", memory: "메모리", storage: "저장 공간" }[id];
  return h(
    "li",
    { "data-summary": id, "data-pending": "true" },
    h(
      "div",
      { class: "saved-entry-name" },
      h("strong", {}, id === "memory" ? "메모리" : EXP[id].title),
    ),
    h("span", { class: "svc-sum-cond" }, "아직 고르지 않음"),
    h(
      "span",
      { class: "svc-sum-text" },
      h("a", { href: `#/studio/${id}`, "data-action": "start-pending" }, `${name} 체험하기`),
    ),
  );
}

/** Summary block (also used by My Specs). */
export function summaryBlock(
  ctx,
  { compact = false, currentPage = null } = {},
) {
  const s = experienceSummary(ctx.svc, sv(ctx).choices);
  const record = sv(ctx).choices.memory;
  const memory = s.items.some((item) => item.id === "memory")
    ? memoryRows(ctx, record.workspace, [record.capacityGb]).cmp
    : null;
  const missing = EXPERIENCES.filter((id) => !s.items.some((x) => x.id === id));
  const ids = currentPage === "my-specs" ? EXPERIENCES : [...new Set(s.items.map((x) => x.id))];
  if (!s.items.length)
    return h(
      "section",
      {
        class: "svc-summary summary-empty",
        "data-section": "svc-summary",
      },
      h("h2", {}, "아직 고른 기준이 없습니다"),
      h(
        "p",
        {},
        "사양 체험에서 용량·완료 시간·화면을 고르면 여기에 저장됩니다.",
      ),
      h(
        "a",
        {
          class: "btn primary",
          href: "#/studio/memory",
          "data-action": "start-first-record",
        },
        "사양 체험 시작",
      ),
    );
  return h(
    "section",
    { class: "svc-summary", "data-section": "svc-summary" },
    h(
      "h2",
      {},
      currentPage === "my-specs" ? "체험에서 남긴 기준" : "저장한 구성",
    ),
    s.items.length
      ? h(
          "ul",
          { class: "svc-sum-list" },
          ids.map((id) => {
            const x = s.items.find((item) => item.id === id);
            if (!x) return pendingCriterion(id);
            if (x.id === "gpu") return gpuCriteriaCard(ctx, s.items);
            const copyOnly = x.id === "storage" && sv(ctx).choices.storage?.capacityGb === undefined;
            return h(
              "li",
              { "data-summary": x.id },
              h(
                "div",
                { class: "saved-entry-name" },
                h("strong", {}, x.id === "memory" ? "메모리" : EXP[x.id].title),
                x.id === "memory"
                  ? h(
                      "p",
                      { class: "small muted" },
                      sv(ctx)
                        .choices.memory.workspace.open.map(
                          (id) =>
                            ctx.svc.memory.programs.find((p) => p.id === id)
                              ?.label ?? id,
                        )
                        .join(" · "),
                    )
                  : null,
              ),
              h(
                "span",
                { class: "svc-sum-cond" },
                x.id === "cpu" ? `${x.value.toFixed(2)}초` : x.condition,
                " ",
                evTag(x.class),
                x.id === "cpu"
                  ? h("small", { class: "saved-condition-detail" }, x.condition)
                  : null,
              ),
              h(
                "span",
                { class: "svc-sum-text" },
                x.id === "memory"
                  ? `${gb(memory.totalGb)} 사용 · ${memory.rows[0].fits ? `${gb(memory.rows[0].remainingGb.value)} 여유` : `${gb(memory.rows[0].overGb.value)} 부족`}`
                  : x.text,
                h("br"),
                h(
                  "a",
                  {
                    href: copyOnly ? "#/studio/storage/copy" : `#/studio/${x.id}`,
                    onclick: () => reopenChoice(ctx, x.id),
                  },
                  "체험으로 돌아가기",
                ),
              ),
            );
          }),
        )
      : null,
    missing.length && currentPage !== "my-specs"
      ? h(
          "p",
          { class: "small muted svc-sum-missing", "data-missing": missing.join(",") },
          "아직 고르지 않은 체험: ",
          missing.map((id, i) => [
            i ? " · " : "",
            h(
              "a",
              { href: `#/studio/${id}` },
              { cpu: "CPU", gpu: "GPU", storage: "저장 공간", memory: "메모리" }[id],
            ),
          ]),
        )
      : null,
    h(
      "p",
      { class: "notice", "data-section": "not-recommendation" },
      s.items.length
        ? "가상 체험에서 고른 기준입니다. 실제 제품의 성능이나 구매 추천을 의미하지 않습니다."
        : "Apple 공식 사양에서 고른 구성입니다. 구입 시점의 판매 구성은 Apple에서 확인할 수 있습니다.",
    ),
    compact
      ? null
      : h(
          "div",
          { class: "actions" },
          currentPage === "my-specs"
            ? null
            : h(
                "a",
                {
                  class: "btn",
                  href: "#/my-specs",
                  "data-action": "to-my-specs",
                },
                "작업과 기준 보기",
              ),
          h(
            "button",
            {
              type: "button",
              class: "btn",
              "data-action": "export-summary",
              // 예전 기록 파일 형식을 유지한다: MacBook 선택(macPicks)은 내보낼 때 불러와 채운다(legacy.js).
              onclick: async () => {
                if (currentPage !== "my-specs") await ensureMacModel(ctx);
                const picks =
                  currentPage === "my-specs" ? [] : macSelections(ctx.mac, sv(ctx).mac.picks);
                download(
                  "simbly-demo1-summary.json",
                  JSON.stringify(
                    {
                      kind: "personal-experience-criteria",
                      notPurchaseSpec: true,
                      summary: s,
                      macPicks: picks,
                      choices: sv(ctx).choices,
                      exportedAt: new Date().toISOString(),
                    },
                    null,
                    2,
                  ),
                );
              },
            },
            "기록 파일 다운로드",
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn text danger",
              "data-action": "clear-choices",
              onclick: () =>
                confirmArchive({
                  title: "체험에서 남긴 기준을 보관할까요?",
                  onConfirm: () => {
                    configurationState(ctx).archive.push({
                      id: crypto.randomUUID(),
                      kind: "service-choices",
                      archivedAt: new Date().toISOString(),
                      snapshot: structuredClone(sv(ctx).choices),
                    });
                    sv(ctx).choices = {};
                    save();
                    toast("기준을 보관함으로 옮겼습니다.");
                    dispatchEvent(new Event("hashchange"));
                  },
                }),
            },
            "고른 기준 지우기",
          ),
        ),
  );
}

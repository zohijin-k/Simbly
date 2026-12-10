import { confirmArchive } from "../../components/service/confirm-archive.js";
import { ensureMacModel } from "../../legacy-records.js";
import { configurationState } from "../../components/service/configuration-editor.js";
// Service Compare: the same job under two or more conditions, recomputed from the engine for the current Studio settings
// (never stored numbers), the user's "enough" choice, and the experience summary (linked to My Specs).
import {
  EXPERIENCES,
  cpuComparison,
  gpuComparison,
  gpuLaneLabel,
  copyComparison,
  capacityLabel,
  storageUsage,
  experienceSummary,
  macSelections,
} from "../../../engine/experience.mjs";
import { h, evTag, toast, download, fmtMs } from "../../ui.js";
import { save } from "../../store.js";
import { createRenderLanes } from "../../components/render-lanes.js";
import { createCapacityBars } from "../../components/service/capacity-bars.js";
import { createCopyLanes } from "../../components/service/copy-lanes.js";
import {
  EXP,
  sv,
  memoryCapacities,
  expTabs,
  enoughPicker,
  gb,
  mbps,
  mult,
  num,
} from "./common.js";
import { cpuLaneSpecs, CPU_MODE_TEXT, memoryRows } from "./rows.js";
import { storageCapacities } from "./studio-storage.js";

const table = (name, head, rows) =>
  h(
    "table",
    { class: "svc-table", "data-table": name },
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        head.map((x) => h("th", { scope: "col" }, x)),
      ),
    ),
    h("tbody", {}, rows),
  );

function cpuTab(el, ctx, refresh) {
  const st = sv(ctx).cpu;
  const ms = ctx.svc.cpu.multipliers.filter((m) => st.multipliers.includes(m));
  const cmp = cpuComparison(ctx.svc, {
    complexity: st.complexity,
    multipliers: ms,
  });
  const cx = ctx.svc.cpu.complexity.find((c) => c.id === st.complexity);
  const stage = h("div", { class: "svc-stage" });
  const lanes = createRenderLanes(stage, {
    secondUnit: "초",
    lanes: cpuLaneSpecs(ctx, ms, st.complexity),
    compact: true,
    headingLevel: 2,
    idlePreview: true,
    scene: "photos",
    progressText: (done, total) =>
      done ? `사진 ${done}/${total}장 내보냄` : `보정 전 사진 ${total}장`,
    modeText: CPU_MODE_TEXT,
  });
  el.append(
    h(
      "p",
      { class: "lede" },
      `같은 사진 32장 보정·내보내기 (보정 수준 ${{ simple: "기본", normal: "보통", detailed: "정밀" }[cx.id] ?? cx.label}) · 조건 ${ms.map(mult).join(" · ")}`,
    ),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn primary",
          "data-action": "cmp-run",
          onclick: () => lanes.run(),
        },
        "같은 작업 다시 실행",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          "data-action": "cmp-reset",
          onclick: () => lanes.reset(),
        },
        "초기화",
      ),
    ),
    stage,
    table(
      "cpu",
      ["조건", "완료 시간", "가장 느린 조건 대비", "근거"],
      cmp.rows.map((r) =>
        h(
          "tr",
          { "data-mult": String(r.multiplier) },
          h("th", { scope: "row" }, `가상 처리량 ${mult(r.multiplier)}`),
          h(
            "td",
            { class: "mono", "data-seconds": r.seconds.toFixed(2) },
            `${r.seconds.toFixed(2)}초`,
          ),
          h(
            "td",
            {},
            r.speedupVsSlowest === 1
              ? "기준"
              : `${num(r.speedupVsSlowest)}배 빠름 · ${r.savedVsSlowest.toFixed(2)}초 단축`,
          ),
          h("td", {}, evTag(r.class)),
        ),
      ),
    ),
    enoughPicker({
      name: "cmp-cpu",
      options: cmp.rows.map((r) => ({
        value: r.multiplier,
        label: `${mult(r.multiplier)} · ${r.seconds.toFixed(2)}초`,
      })),
      value:
        sv(ctx).choices.cpu?.complexity === st.complexity
          ? sv(ctx).choices.cpu.multiplier
          : null,
      onPick: (m) => (
        (sv(ctx).choices.cpu = {
          complexity: st.complexity,
          multiplier: m,
          compared: ms,
        }),
        save(),
        refresh()
      ),
    }),
  );
  return () => lanes.destroy();
}

function gpuTab(el, ctx, refresh) {
  const st = sv(ctx).gpu;
  const hz = ctx.state.lastFrame?.stats?.display?.hz ?? null;
  const cmp = gpuComparison(ctx.svc, st.lanes, { displayHz: hz });
  const live = ctx.state.lastFrame?.stats;
  el.append(
    h(
      "p",
      { class: "lede" },
      "선택한 프레임과 응답 조건을 같은 장면에서 비교합니다. 아래 상세 수치는 10초 동안의 엔진 계산입니다.",
    ),
    table(
      "gpu",
      [
        "조건",
        "평균 프레임 간격",
        "간격 흔들림",
        "가장 긴 간격",
        "긴 프레임 (10초)",
        "입력→프레임 (엔진)",
      ],
      cmp.rows.map((r, i) =>
        h(
          "tr",
          {
            "data-lane": String(i),
            "data-interval": r.intervalMeanMs.value.toFixed(1),
          },
          h(
            "th",
            { scope: "row" },
            gpuLaneLabel(r.lane),
            r.representable === false
              ? h("span", { class: "svc-warn-chip" }, " 이 화면에서 볼 수 없음")
              : null,
          ),
          h(
            "td",
            { class: "mono" },
            fmtMs(r.intervalMeanMs.value),
            " ",
            evTag("Illustrative"),
          ),
          h("td", { class: "mono" }, `±${num(r.intervalSdMs.value, 1)} ms`),
          h("td", { class: "mono" }, fmtMs(r.intervalMaxMs.value)),
          h("td", { class: "mono" }, `${r.longFrames}회`),
          h(
            "td",
            {
              class: "mono",
              "data-input-ms": r.inputToFrameMedianMs.value.toFixed(0),
            },
            `${r.inputToFrameMedianMs.value.toFixed(0)} ms`,
          ),
        ),
      ),
    ),
    h(
      "p",
      {
        class: "small muted",
        "data-display": hz ? String(Math.round(hz)) : "",
      },
      hz
        ? `이 브라우저의 화면 갱신 약 ${Math.round(hz)} Hz (Studio에서 측정, ${evTag("Measured").textContent}).`
        : "화면 움직임 비교에서 표시 조건을 확인할 수 있습니다.",
      live?.lanes?.length
        ? ` 마지막 체험의 표시 간격: ${live.lanes.map((l) => fmtMs(l.stats.presentedIntervalMedianMs)).join(" · ")}.`
        : "",
    ),
    h(
      "div",
      { class: "actions" },
      h(
        "a",
        { class: "btn", href: "#/studio/gpu", "data-action": "back-gpu" },
        "화면 움직임 다시 비교",
      ),
    ),
    enoughPicker({
      name: "cmp-gpu",
      options: st.lanes.map((l) => ({ value: l, label: gpuLaneLabel(l) })),
      value: sv(ctx).choices.gpu?.lane ?? null,
      onPick: (lane) => (
        (sv(ctx).choices.gpu = {
          lane,
          compared: st.lanes.map((x) => ({ ...x })),
        }),
        save(),
        refresh()
      ),
    }),
  );
  return () => {};
}

function memoryTab(el, ctx, refresh) {
  const ws = sv(ctx).memory.workspace;
  const stage = h("div", { class: "svc-stage" });
  const bars = createCapacityBars(stage, { compact: true });
  const { cmp, rows } = memoryRows(ctx, ws, memoryCapacities(ctx));
  bars.update(rows);
  el.append(
    h(
      "p",
      { class: "lede" },
      `같은 작업 조합: ${cmp.items.map((x) => x.label).join(", ")} · 필요한 메모리 ${gb(cmp.totalGb)}`,
    ),
    stage,
    table(
      "memory",
      ["용량", "수용", "남은 용량", "부족한 양", "근거"],
      cmp.rows.map((r) =>
        h(
          "tr",
          { "data-cap": String(r.capacityGb) },
          h("th", { scope: "row" }, `${r.capacityGb}GB`),
          h("td", {}, r.fits ? "들어감" : "부족"),
          h("td", { class: "mono" }, gb(r.remainingGb.value)),
          h("td", { class: "mono" }, gb(r.overGb.value)),
          h(
            "td",
            {},
            evTag("Illustrative"),
            r.fits ? null : [" ", evTag("Unknown", "부족 시 속도 영향")],
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "actions" },
      h("a", { class: "btn", href: "#/studio/memory" }, "프로그램 구성 바꾸기"),
    ),
    enoughPicker({
      name: "cmp-memory",
      options: cmp.rows.map((r) => ({
        value: r.capacityGb,
        label: `${r.capacityGb}GB`,
      })),
      value: sv(ctx).choices.memory?.capacityGb ?? null,
      onPick: (cap) => (
        (sv(ctx).choices.memory = {
          capacityGb: cap,
          workspace: structuredClone(ws),
        }),
        save(),
        refresh()
      ),
    }),
  );
  return () => {};
}

function storageTab(el, ctx, refresh) {
  const st = sv(ctx).storage;
  const s = ctx.svc.storage;
  const size = s.copySizes.find((x) => x.id === st.copy) ?? s.copySizes[0];
  const caps = storageCapacities(ctx);
  // Same copy on every capacity: shows that capacity does not change transfer time (only whether it fits).
  const perCap = caps.map((c) => ({
    cap: c,
    cmp: copyComparison(ctx.svc, {
      sizeGb: size.gb,
      capacityGb: c,
      lib: st.lib,
    }),
  }));
  const cur = perCap.find((x) => x.cap === st.capacityGb) ?? perCap[0];
  const stage = h("div", { class: "svc-stage" });
  const lanes = createCopyLanes(stage, {
    jobs: cur.cmp.jobs,
    playbackSpeed: s.playbackSpeed,
    compact: true,
  });
  el.append(
    h(
      "p",
      { class: "lede" },
      `같은 파일 ${size.label}(${size.gb}GB)을 ${capacityLabel(cur.cap)} 저장 장치에서 복사 · 내 파일 ${st.lib.length}개`,
    ),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn primary",
          "data-action": "cmp-copy",
          onclick: () => lanes.run(),
        },
        "같은 복사 다시 실행",
      ),
      h(
        "button",
        { type: "button", class: "btn", onclick: () => lanes.reset() },
        "초기화",
      ),
    ),
    stage,
    table(
      "storage",
      ["저장 용량 \\ 속도", ...s.speedsMBps.map(mbps)],
      perCap.map(({ cap, cmp }) =>
        h(
          "tr",
          { "data-cap": String(cap) },
          h("th", { scope: "row" }, capacityLabel(cap)),
          cmp.rows.map((r) =>
            h(
              "td",
              {
                class: "mono",
                "data-speed": String(r.speedMBps),
                "data-seconds": r.refused ? "" : r.seconds.toFixed(1),
              },
              r.refused ? "용량 부족" : `${r.seconds.toFixed(1)}초`,
            ),
          ),
        ),
      ),
    ),
    h(
      "p",
      { class: "small muted" },
      "같은 열(속도)에서는 용량이 달라도 시간이 같습니다. 용량은 ‘들어가는지’만 바꿉니다. ",
      evTag("Illustrative"),
    ),
    enoughPicker({
      name: "cmp-storage",
      legend: `${size.label}을 옮길 때 어느 속도면 충분한가요?`,
      options: cur.cmp.rows.map((r) => ({
        value: r.speedMBps,
        label: mbps(r.speedMBps),
      })),
      value:
        sv(ctx).choices.storage?.copy?.sizeGb === size.gb
          ? sv(ctx).choices.storage.copy.speedMBps
          : null,
      onPick: (speed) => {
        const prev = sv(ctx).choices.storage ?? {
          capacityGb: st.capacityGb,
          lib: [...st.lib],
        };
        sv(ctx).choices.storage = {
          ...prev,
          copy: {
            sizeGb: size.gb,
            speedMBps: speed,
            compared: [...s.speedsMBps],
          },
        };
        save();
        refresh();
      },
    }),
  );
  return () => lanes.destroy();
}

const TABS = {
  cpu: cpuTab,
  gpu: gpuTab,
  memory: memoryTab,
  storage: storageTab,
};

const sameLane = (a, b) =>
  a.fps === b.fps && a.latencyMs === b.latencyMs && a.pacing === b.pacing;

// 작업과 기준의 '체험으로 돌아가기': 기준을 고른 그때의 조건과 비교 대상으로 체험을 되돌린다.
// 저장된 기준(choices)은 바꾸지 않고, 예전 기록에 없는 값은 지금 조건을 그대로 둔다.
function reopenChoice(ctx, id) {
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
  } else if (id === "gpu" && Array.isArray(choice.compared) && choice.compared.length >= 2) {
    s.gpu.lanes = choice.compared.map((l) => ({ ...l }));
    s.gpu.pair =
      Object.entries(ctx.svc.gpu.pairs).find(
        ([, p]) =>
          p.lanes.length === s.gpu.lanes.length &&
          p.lanes.every((l, i) => sameLane(l, s.gpu.lanes[i])),
      )?.[0] ?? "custom";
  } else if (id === "storage") {
    const cfg = ctx.svc.storage;
    if (Array.isArray(choice.lib)) s.storage.lib = [...choice.lib];
    if (choice.capacityGb > 0) {
      s.storage.capacityGb = choice.capacityGb;
      if (!cfg.capacitiesGb.includes(choice.capacityGb)) s.storage.extraCap = choice.capacityGb;
    }
    const copy = cfg.copySizes.find((c) => c.gb === choice.copy?.sizeGb);
    if (copy) s.storage.copy = copy.id;
  }
  save();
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
          (currentPage === "my-specs"
            ? EXPERIENCES.map(
                (id) => s.items.find((x) => x.id === id) ?? { id, pending: true },
              )
            : s.items
          ).map((x) =>
            x.pending
              ? pendingCriterion(x.id)
              : h(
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
                    href: `#/studio/${x.id}`,
                    onclick: () => reopenChoice(ctx, x.id),
                  },
                  "체험으로 돌아가기",
                ),
              ),
            ),
          ),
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
              // 예전 기록 파일 형식을 유지한다: MacBook 선택(macPicks)은 내보낼 때 불러와 채운다(legacy-records.js).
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

export function renderServiceCompare(root, ctx, [id]) {
  const exp = EXPERIENCES.includes(id) ? id : (sv(ctx).visited.at(-1) ?? "cpu");
  const page = h("section", { class: "page svc-compare", "data-exp": exp });
  const body = h("div", { class: "svc-cmp-body", "data-tab": exp });
  const details = h("div", { class: "compare-details" });
  const sumSlot = h("div");
  let destroy = null;
  const refresh = () => {
    sumSlot.replaceChildren(summaryBlock(ctx));
    toast("기준을 저장했습니다.");
  };
  root.append(page);
  page.append(
    h(
      "div",
      { class: "studio-head" },
      h("h1", {}, "상세 비교"),
      h(
        "p",
        { class: "lede" },
        "조건별 결과를 비교하고, 기억할 조건을 저장합니다.",
      ),
    ),
    h(
      "div",
      { class: "svc-tabbar" },
      expTabs(exp, "#/compare/"),
      h(
        "a",
        { class: "small svc-research", href: "#/compare/render-job" },
        "연구 Compare (실측 기반)",
      ),
    ),
    body,
    details,
  );
  destroy = TABS[exp](body, ctx, refresh);
  // Results and the user's criterion come first. Replaying stays available as a deliberate next action.
  const stage = body.querySelector(":scope > .svc-stage");
  if (stage) {
    const replay = h(
      "details",
      { class: "compare-replay explain", "data-section": "replay" },
      h("summary", {}, "같은 조건으로 다시 체험하기"),
    );
    const actions = body.querySelector(":scope > .actions");
    if (actions) replay.append(actions);
    replay.append(stage);
    details.append(replay);
  }
  const highlights = h("section", {
    class: "comparison-highlights",
    "aria-label": "핵심 비교 결과",
  });
  let results = [];
  if (exp === "cpu") {
    const c = cpuComparison(ctx.svc, {
      complexity: sv(ctx).cpu.complexity,
      multipliers: sv(ctx).cpu.multipliers,
    });
    results = c.rows.map((r) => [
      `${mult(r.multiplier)} 처리 조건`,
      `${r.seconds.toFixed(2)}초`,
      r.savedVsSlowest > 0
        ? `${r.savedVsSlowest.toFixed(2)}초 단축`
        : "기준 완료 시간",
    ]);
  } else if (exp === "gpu") {
    const gpu = gpuComparison(ctx.svc, sv(ctx).gpu.lanes, {
      displayHz: ctx.state.lastFrame?.stats?.display?.hz,
    });
    results = sv(ctx).gpu.lanes.map((l, i) => [
      `${i === 0 ? "A" : "B"} 조건`,
      `${l.fps} fps`,
      gpu.rows[i].representable === false
        ? "이 화면에서 볼 수 없음"
        : `${l.latencyMs}ms 추가 지연 · ${l.pacing === "steady" ? "일정한 간격" : "프레임 간격 조건"}`,
    ]);
  } else if (exp === "memory") {
    results = memoryRows(
      ctx,
      sv(ctx).memory.workspace,
      memoryCapacities(ctx),
    ).cmp.rows.map((r) => [
      `${r.capacityGb}GB`,
      `${gb(r.fits ? r.remainingGb.value : r.overGb.value)}`,
      r.fits ? "남은 메모리" : "메모리 부족 · 속도 영향 미확인",
    ]);
  } else {
    results = storageCapacities(ctx).map((cap) => {
      const u = storageUsage(ctx.svc, sv(ctx).storage.lib, cap);
      return [
        capacityLabel(cap),
        gb(u.freeGb.value),
        u.full ? `파일 ${u.refused.length}개 용량 초과` : "남은 저장 공간",
      ];
    });
  }
  for (const [label, value, note] of results)
    highlights.append(
      h(
        "div",
        { class: "comparison-outcome" },
        h("h2", {}, label),
        h("strong", {}, value),
        h("p", {}, note),
      ),
    );
  body.querySelector(":scope > .lede")?.after(highlights);
  const tables = h(
    "details",
    { class: "comparison-details" },
    h("summary", {}, "전체 수치와 근거 보기"),
  );
  for (const t of [...body.querySelectorAll(":scope > table")])
    tables.append(t);
  details.append(tables);
  body.prepend(
    h(
      "p",
      { class: "comparison-evidence" },
      "가상 조건의 비교 결과 · 실제 제품의 성능 예측이 아닙니다.",
    ),
  );
  const layout = h("div", { class: "compare-layout" }),
    selection = h("section", {
      class: "compare-selection",
      "aria-label": "기록할 성능 조건",
    });
  body.before(layout);
  layout.append(body, selection);
  for (const el of [...body.children])
    if (el.matches(".svc-enough,.actions")) selection.append(el);
  selection.append(
    h("a", { class: "btn text", href: `#/studio/${exp}` }, "작업 조건 바꾸기"),
  );
  const stored = h(
    "details",
    { class: "comparison-saved" },
    h("summary", {}, "저장한 기준 확인"),
    sumSlot,
  );
  details.append(stored);
  sumSlot.append(summaryBlock(ctx));
  return () => destroy?.();
}

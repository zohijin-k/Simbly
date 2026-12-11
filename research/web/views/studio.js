import { blenderStudio } from "./studio-blender.js";
import {
  SIMULATIONS,
  WORKLOADS,
  DEV_WORKLOAD,
  synchronizedRun,
  synchronizedDevRun,
  packsForSimulation,
  judgeChange,
  liveComparable,
  median,
  EXPERIENCE_ENGINE_VERSION,
  DEV_ENGINE_VERSION,
  traceProvenance,
} from "../../engine/index.mjs";
import { h, evTag, segmented, toast, fmtS, sessionLabel, qualityText, transport, viewToggle, signedPct, add, fill } from "../../../web/ui.js";
import { save } from "../../../web/store/index.js";
import { createRenderLanes } from "../../../web/components/render-lanes.js";
import { createDevLanes } from "../components/dev-lanes.js";
import { renderLaneSpecs, devLaneSpecs } from "./lane-specs.js";
import { runLive } from "../live/live-run.js";
import { runLiveDev } from "../live/dev-live.js";
import { frameStudio } from "./studio-frame.js";

const ORDER = ["dev-build", "blender-render", "render-job", "frame-experience"]; // real programs first (Phase 5)

function simTabs(current) {
  return h(
    "nav",
    { class: "r-research__sim-tabs", "aria-label": "시뮬레이션 선택" },
    ORDER.map((id) => h("a", { href: `#/studio/${id}`, "data-sim": id, "data-status": SIMULATIONS[id].status, "aria-current": id === current ? "page" : null }, SIMULATIONS[id].label, SIMULATIONS[id].status !== "available" ? h("span", { class: "c-text--small c-text--muted muted" }, " · 검증 대기") : null)),
  );
}

export function renderStudio(root, ctx, [simId]) {
  const id = SIMULATIONS[simId] ? simId : SIMULATIONS[ctx.state.simulation] ? ctx.state.simulation : "frame-experience";
  if (SIMULATIONS[id].status === "available") ctx.state.simulation = id; // a pending simulation never becomes the current one
  const page = h("section", { class: "l-page page studio", "data-sim": id });
  root.append(page);
  page.append(simTabs(id));
  if (SIMULATIONS[id].status !== "available") {
    add(page, h("h1", {}, SIMULATIONS[id].label), h("p", { class: "c-notice", "data-status": SIMULATIONS[id].status }, SIMULATIONS[id].pendingNote ?? "아직 제공하지 않는 시뮬레이션입니다."), h("a", { class: "c-button", href: "#/simulations" }, "지원 범위 보기"));
    return;
  }
  if (!ctx.state.experienced.includes(id)) ctx.state.experienced.push(id); // My Specs: "체험한 시뮬레이션"
  return id === "frame-experience" ? frameStudio(page, ctx) : id === "blender-render" ? blenderStudio(page, ctx) : taskStudio(page, ctx, id);
}

// ------------------------------------------------------------------ task studios (render job, dev build)

const KIND = {
  "render-job": {
    title: "타일 렌더 작업",
    lede: "이미지 한 장을 32조각으로 나눠 계산합니다. 모든 레인이 같은 시작 신호로 같은 작업을 실행합니다.",
    scope: "자체 제작 CPU 작업이며 Blender 등 상용 렌더러의 시간이 아닙니다.",
    engine: EXPERIENCE_ENGINE_VERSION,
    run: (packs, cond, ctx) => synchronizedRun({ packs, condition: cond, registry: ctx.registry, sessions: ctx.state.sessions ?? {} }),
    specs: renderLaneSpecs,
    lanes: createRenderLanes,
    conditionControls: (ctx, set) => {
      const w = WORKLOADS["render-tile-32"].conditions;
      const cond = ctx.state.conditions["render-job"];
      return [
        ctl("동시에 돌아가는 다른 작업", segmented({ label: "동시 작업", value: cond.background, options: w.background.values.map((v) => ({ value: v, label: w.background.names[v] })), onChange: (v) => set({ background: v }) })),
        ctx.state.expert ? ctl("작업 스레드", segmented({ label: "작업 스레드", value: cond.workers, options: w.workers.values.map((v) => ({ value: v, label: `${v}개` })), onChange: (v) => set({ workers: v }) })) : null,
      ];
    },
    conditionText: (c) => `32타일 · 작업 스레드 ${c.workers}개 · 동시 작업 ${WORKLOADS["render-tile-32"].conditions.background.names[c.background]}`,
    liveLabel: "이 기기에서 실제로 계산해 보기",
  },
  "dev-build": {
    title: "TypeScript 빌드",
    lede: "실제 TypeScript 컴파일러(tsc)가 Simbly 자체 코드를 빌드한 과정을 단계별로 재생합니다. 모든 레인이 같은 시작 신호로 출발합니다.",
    scope: "이 프로젝트를 이 TypeScript 버전으로 빌드한 기록입니다. 다른 프로젝트·도구·기기의 빌드 시간으로 일반화하지 않습니다.",
    engine: DEV_ENGINE_VERSION,
    run: (packs, cond, ctx) => synchronizedDevRun({ packs, condition: cond, registry: ctx.registry }),
    specs: devLaneSpecs,
    lanes: createDevLanes,
    conditionControls: (ctx, set) => {
      const c = DEV_WORKLOAD.conditions;
      const cond = ctx.state.conditions["dev-build"];
      return [
        ctl("작업", segmented({ label: "빌드 작업", value: cond.scenario, options: c.scenario.values.map((v) => ({ value: v, label: c.scenario.names[v] })), onChange: (v) => set({ scenario: v }) })),
        ctl("동시에 돌아가는 다른 작업", segmented({ label: "동시 작업", value: cond.background, options: c.background.values.map((v) => ({ value: v, label: c.background.names[v] })), onChange: (v) => set({ background: v }) })),
      ];
    },
    conditionText: (c) => `${DEV_WORKLOAD.conditions.scenario.names[c.scenario]} · 동시 작업 ${DEV_WORKLOAD.conditions.background.names[c.background]}`,
    liveLabel: "이 기기에서 실제로 빌드해 보기",
  },
};

function ctl(label, el) {
  return h("div", { class: "c-ctl" }, h("span", { class: "c-ctl-label" }, label), el);
}

function taskStudio(page, ctx, simId) {
  const K = KIND[simId];
  const offered = () => packsForSimulation(simId, ctx.packs, ctx.registry, ctx.state.conditions[simId]);
  let sel = (ctx.state.packSel[simId] ?? []).filter((id) => ctx.packsById.has(id));
  if (sel.length < 2) sel = offered().suggested.slice(0, 3);
  if (sel.length < 2) {
    page.append(h("h1", {}, K.title), h("p", { class: "c-notice" }, "이 시뮬레이션은 아직 비교할 근거가 있는 사양팩이 2개 미만입니다."), h("a", { class: "c-button", href: `#/packs/${simId}` }, "사양팩 보기"));
    return;
  }
  let run = null,
    lanes = null,
    live = null,
    focus = null,
    speed = 1;
  const changes = [];
  const stage = h("div", { class: "studio-stage" });
  const summary = h("p", { class: "r-research__run-summary", "aria-live": "polite" });
  const changePanel = h("section", { class: "r-research__change-panel", "aria-live": "polite", hidden: true });
  const evidenceBox = h("div", { class: "evidence-body" });
  const liveOut = h("div", { class: "c-live-out", "aria-live": "polite" });
  const focusSlot = h("div", { class: "c-ctl focus-ctl" });
  const T = transport({
    onRun: () => {
      if (live?.running) return;
      lanes.run();
    },
    onPause: () => (lanes.paused ? (lanes.resume(), false) : lanes.pause()),
    onReset: () => {
      live = null;
      compute();
      lanes.reset();
    },
    extra: [
      h(
        "label",
        { class: "r-research__inline-select" },
        h("span", {}, "재생 속도"),
        h(
          "select",
          { class: "c-select", "aria-label": "재생 속도", "data-control": "speed", onchange: (e) => ((speed = Number(e.target.value)), lanes.setSpeed(speed)) },
          h("option", { value: "1" }, "실제 속도"),
          h("option", { value: "0.25" }, "4배 느리게"),
        ),
      ),
    ],
  });

  function laneControl(i) {
    const o = offered();
    return h(
      "label",
      { class: "c-frame__lane-swap" },
      h("span", { class: "c-text--small c-text--muted muted" }, "사양 바꾸기"),
      h(
        "select",
        { class: "c-select c-text--small", "aria-label": `레인 ${i + 1} 사양 변경`, "data-lane-swap": String(i), onchange: (e) => swap(i, e.target.value) },
        o.offered.map((r) =>
          h("option", { value: r.pack.id, selected: r.pack.id === sel[i], disabled: r.pack.id !== sel[i] && sel.includes(r.pack.id) }, `${r.pack.tier}${r.completion.class === "Unknown" ? " (기록 없음)" : r.completion.class === "Illustrative" ? " (예시)" : ""}`),
        ),
      ),
    );
  }

  function sideOf(i) {
    const l = run.lanes[i];
    return { simulation: simId, engine: run.engine, jobFingerprint: run.jobFingerprint, packId: l.pack.id, tier: l.pack.tier, completion: l.result.completion };
  }

  function swap(i, packId) {
    const before = sideOf(i);
    sel[i] = packId;
    ctx.state.packSel[simId] = [...sel];
    save();
    live = null;
    compute();
    lanes.reset();
    T.sync("idle");
    const after = sideOf(i);
    changes.unshift({ before, after, verdict: judgeChange(before, after) });
    renderChanges();
  }

  function renderChanges() {
    changePanel.hidden = !changes.length;
    const V = {
      comparable: ["같은 기기·같은 세션의 실측 비교", "ok"],
      "comparable-with-caveats": ["비교 가능 (주의 사항 있음)", "warn"],
      "illustrative-only": ["예시 값 차이 — 실제 성능 변화가 아님", "warn"],
      unknown: ["판단 불가", "unk"],
      "not-comparable": ["비교할 수 없음", "unk"],
    };
    changePanel.replaceChildren(
      h("h2", {}, "사양 변경 전후"),
      h(
        "ul",
        { class: "r-research__changes" },
        changes.slice(0, 3).map((c) => {
          const [label, tone] = V[c.verdict.verdict];
          return h(
            "li",
            { "data-verdict": c.verdict.verdict },
            h("strong", {}, `${c.before.tier} → ${c.after.tier}`),
            ` ${fmtS(c.before.completion.value)} → ${fmtS(c.after.completion.value)}`,
            c.verdict.delta !== null && c.verdict.verdict !== "unknown" ? ` (${signedPct(c.verdict.delta)})` : "",
            " ",
            h("span", { class: `c-verdict c-verdict--${tone}` }, label),
            c.verdict.reasons.length ? h("div", { class: "c-text--small c-text--muted muted" }, c.verdict.reasons.join(" ")) : null,
          );
        }),
      ),
    );
  }

  function compute() {
    const packs = sel.map((id) => ctx.packsById.get(id));
    run = K.run(packs, ctx.state.conditions[simId], ctx);
    if (simId === "render-job") ctx.state.lastRender = { session: { packIds: [...sel], condition: run.condition, sessions: ctx.state.sessions ?? {} }, run, live: live?.result ?? null };
    else ctx.state.lastDev = { packIds: [...sel], condition: run.condition, run, live: ctx.state.liveDev };
    const specs = K.specs(ctx, run).map((s, i) => ({ ...s, control: laneControl(i) }));
    if (live) specs.push(live.lane);
    if (!lanes) lanes = K.lanes(stage, { lanes: specs, speed, onFinish: finished, focus });
    else lanes.setLanes(specs);
    lanes.setFocus(focus);
    renderFocus(specs);
    summary.textContent = `같은 작업(${K.conditionText(run.condition)})을 ${specs.length}개 레인에서 같은 시작 신호로 실행합니다.`;
    renderEvidence();
  }

  function renderFocus(specs) {
    fill(
      focusSlot,
      h("span", { class: "c-ctl-label" }, "보기"),
      viewToggle({
        value: focus === null ? "side" : "focus",
        onChange: (v) => {
          focus = v === "side" ? null : specs[0].id;
          lanes.setFocus(focus);
          renderFocus(specs);
        },
      }),
      focus !== null
        ? h(
            "select",
            { class: "c-select", "aria-label": "집중할 레인", "data-control": "focus-lane", onchange: (e) => ((focus = e.target.value), lanes.setFocus(focus)) },
            specs.map((s) => h("option", { value: s.id, selected: s.id === focus }, s.title)),
          )
        : null,
    );
  }

  function finished() {
    T.sync("done");
    const known = run.rows.filter((r) => r.completion.value !== null).sort((a, b) => a.completion.value - b.completion.value);
    summary.textContent = known.length ? `가장 빠른 레인: ${known[0].tier} ${fmtS(known[0].completion.value)}. 수치와 근거는 비교 화면에서 확인하세요.` : "비교 가능한 수치가 없습니다.";
  }

  function setCondition(patch) {
    ctx.state.conditions[simId] = { ...ctx.state.conditions[simId], ...patch };
    live = null;
    save();
    compute();
    lanes.reset();
    T.sync("idle");
  }

  function renderEvidence() {
    evidenceBox.replaceChildren(
      h("p", {}, SIMULATIONS[simId].evidenceSummary),
      h(
        "ul",
        { class: "r-research__ev-list" },
        run.lanes.map(({ pack, result }) => {
          const prov = traceProvenance(ctx.registry, result.completion)[0];
          return h(
            "li",
            { "data-pack": pack.id },
            h("strong", {}, pack.tier),
            " ",
            evTag(result.completion.class),
            " ",
            result.completion.value !== null ? fmtS(result.completion.value, 3) : result.completion.reason ?? "—",
            result.measured ? ` · n=${result.measured.n} · 범위 ${result.measured.min.toFixed(3)}–${result.measured.max.toFixed(3)} s · ${sessionLabel(result.measured.session)}${result.measured.quality ? " · " + qualityText(result.measured.quality) : ""}` : "",
            prov ? h("div", { class: "c-text--small c-text--muted muted c-text--mono" }, `${prov.source?.path ?? ""} · sha256 ${prov.source?.sha256?.slice(0, 12) ?? "—"}…`) : null,
            prov ? h("div", { class: "c-text--small c-text--muted muted" }, prov.scope) : null,
          );
        }),
      ),
      h("p", { class: "c-text--small" }, h("strong", {}, "지원하지 않음: "), SIMULATIONS[simId].unsupported.join(" · ")),
    );
  }

  // ---- actual execution on this device
  const repeatSel = h("select", { class: "c-select", "aria-label": "실제 실행 횟수", "data-control": "repeat" }, h("option", { value: "1" }, "1회"), h("option", { value: "3" }, "3회 반복"));
  const liveBtn = h("button", { type: "button", class: "c-button", "data-action": "live", onclick: runOnDevice }, K.liveLabel);

  async function runOnDevice() {
    if (liveBtn.disabled) return;
    liveBtn.disabled = true;
    const n = Number(repeatSel.value);
    const cond = ctx.state.conditions[simId];
    const results = [];
    try {
      for (let k = 0; k < n; k++) {
        const tl = simId === "dev-build" ? { mode: "live", phases: [], end: null, command: "tsc -p tsconfig.json (이 기기)" } : { mode: "live", tiles: [], end: null };
        live = {
          running: true,
          lane: { id: "this-device", title: `이 기기 · 실제 실행${n > 1 ? ` ${k + 1}/${n}` : ""}`, subtitle: simId === "dev-build" ? "로컬 서버에서 같은 tsc 작업을 실제로 실행" : `브라우저에서 같은 커널을 실제로 계산`, completion: { value: null, class: "Measured", evidence: [] }, timeline: tl },
        };
        compute();
        lanes.reset();
        T.sync("running");
        if (simId === "dev-build") {
          const rec = await runLiveDev({ scenario: cond.scenario, background: cond.background, onEvent: (e) => e.type === "start" && lanes.run() });
          Object.assign(tl, { phases: rec.phases, end: rec.wallSeconds, log: rec.log, command: rec.command, exitCode: rec.exitCode });
          live.lane.completion = { value: rec.wallSeconds, class: "Measured", evidence: ["this-device"] };
          results.push(rec);
          ctx.state.liveDev = results.map((r) => ({ ...r, scenario: cond.scenario }));
          if (ctx.state.lastDev) ctx.state.lastDev.live = ctx.state.liveDev;
        } else {
          if (k === 0) toast("이 기기의 CPU를 몇 초간 사용합니다. 준비가 끝나면 모든 레인이 함께 시작합니다.");
          const res = await runLive({ workers: cond.workers, background: cond.background, onTile: (r) => tl.tiles.push(r), onStart: () => lanes.run() });
          Object.assign(tl, { tiles: res.tiles, end: res.jobSeconds });
          live.lane.completion = { value: res.jobSeconds, class: "Measured", evidence: ["this-device"] };
          results.push({ wallSeconds: res.jobSeconds, checksumOk: res.checksumOk, ...res });
          ctx.state.lastRender.live = results.at(-1);
          if (!res.checksumOk) toast("계산 결과 검증값이 기준과 다릅니다. 이 실행은 비교에서 제외하세요.");
        }
        live.running = false;
        lanes.redraw?.();
        await new Promise((r) => setTimeout(r, 600));
      }
      showLiveResults(results, cond);
    } catch (e) {
      toast("실제 실행을 하지 못했습니다: " + e.message);
      liveOut.replaceChildren(h("p", { class: "c-notice" }, `실제 실행 불가: ${e.message}`));
      live = null;
      compute();
    } finally {
      liveBtn.disabled = false;
      if (live) live.running = false;
    }
  }

  function showLiveResults(results, cond) {
    if (!results.length) return;
    const times = results.map((r) => r.wallSeconds);
    const med = median(times);
    if (simId === "dev-build") {
      ctx.state.liveDev = results.map((r) => ({ ...r, scenario: cond.scenario }));
      if (ctx.state.lastDev) ctx.state.lastDev.live = ctx.state.liveDev;
      const wl = ctx.registry.doc.workloads?.["dev-tsc"];
      const cmp = liveComparable({ fixtureSha256: results[0].fixtureSha256, typescript: results[0].typescript, scenario: cond.scenario, background: cond.background }, wl ? { fixtureSha256: wl.fixtureSha256, typescript: wl.typescript, scenario: cond.scenario, background: cond.background } : null);
      liveOut.replaceChildren(
        h("p", {}, h("strong", {}, "이 기기 실제 실행: "), `${times.map((x) => x.toFixed(2)).join(" · ")} s`, results.length > 1 ? ` (중앙 ${med.toFixed(2)} s, n=${results.length})` : " (n=1)", " ", evTag("Measured", "이 기기")),
        h("p", { class: "c-text--small c-text--muted muted" }, cmp.comparable ? "기록과 같은 작업(같은 코드·같은 TypeScript 버전·같은 조건)이라 비교할 수 있습니다. 단, 실행 횟수가 적고 다른 프로그램의 영향이 통제되지 않았습니다." : `기록과 비교할 수 없습니다: ${cmp.reasons.join(", ")}.`),
      );
    } else {
      ctx.state.lastRender.live = results.at(-1);
      liveOut.replaceChildren(
        h("p", {}, h("strong", {}, "이 기기 실제 실행: "), `${times.map((x) => x.toFixed(2)).join(" · ")} s`, results.length > 1 ? ` (중앙 ${med.toFixed(2)} s, n=${results.length})` : " (n=1)", " ", evTag("Measured", "이 기기")),
        h("p", { class: "c-text--small c-text--muted muted" }, "브라우저 런타임은 기준 측정(Node)과 달라 기록과 직접 비교하지 않습니다 (차이 미검증)."),
      );
    }
  }

  const sessionCtl = () => {
    if (!ctx.state.expert || simId !== "render-job") return null;
    const devices = [...new Set(sel.map((id) => ctx.packsById.get(id)).filter((p) => p.anchor).map((p) => p.anchor.device))];
    const wrap = [];
    for (const dev of devices) {
      const ms = ctx.registry.findMeasurements(dev, "render-tile-32", ctx.state.conditions["render-job"]);
      if (ms.length < 2) continue;
      wrap.push(
        ctl(
          `${ctx.registry.doc.devices[dev].label} 측정 세션`,
          h(
            "select",
            {
              class: "c-select",
              "aria-label": `${dev} 측정 세션`,
              "data-device": dev,
              onchange: (e) => {
                ctx.state.sessions = { ...(ctx.state.sessions ?? {}), [dev]: e.target.value || undefined };
                save();
                live = null;
                compute();
                lanes.reset();
              },
            },
            ms.map((m, i) => h("option", { value: i === 0 ? "" : m.source.session, selected: (ctx.state.sessions?.[dev] ?? "") === (i === 0 ? "" : m.source.session) }, `${sessionLabel(m.source.session)}${m.quality ? " · " + qualityText(m.quality) : ""}${i === 0 ? " (기본)" : ""}`)),
          ),
        ),
      );
    }
    return wrap;
  };

  const wl = ctx.registry.doc.workloads?.["dev-tsc"];
  add(
    page,
    h("div", { class: "l-studio-head" }, h("h1", {}, K.title), h("p", { class: "c-lede" }, K.lede)),
    h("div", { class: "l-controls" }, K.conditionControls(ctx, setCondition), sessionCtl(), focusSlot),
    T.el,
    summary,
    stage,
    h("div", { class: "r-research__live-bar" }, liveBtn, repeatSel, h("span", { class: "c-text--small c-text--muted muted" }, simId === "dev-build" ? "로컬 서버(node v3/server.mjs)에서 실행할 때만 작동합니다." : "브라우저에서 같은 커널을 계산합니다 (CPU를 몇 초간 사용).")),
    liveOut,
    changePanel,
    simId === "dev-build" && wl?.fixture
      ? h(
          "details",
          { class: "c-explain", "data-section": "workload" },
          h("summary", {}, `작업 입력 (고정): ${wl.fixture.totals.files}개 파일 · ${wl.fixture.totals.lines.toLocaleString()}줄 · TypeScript ${wl.typescript}`),
          h("p", { class: "c-text--small c-text--muted muted" }, wl.fixture.origin),
          h("ul", { class: "r-research__files c-text--mono c-text--small" }, wl.fixture.files.map((f) => h("li", {}, `${f.path} · ${f.lines}줄`))),
          h("p", { class: "c-text--small c-text--muted muted c-text--mono" }, `fixture sha256 ${wl.fixtureSha256.slice(0, 16)}… · ${wl.command}`),
        )
      : null,
    h("details", { class: "c-explain", "data-section": "evidence" }, h("summary", {}, "측정 근거와 지원 범위"), evidenceBox),
    h("p", { class: "c-fine" }, K.scope),
    h(
      "div",
      { class: "l-actions" },
      h("a", { class: "c-button", href: `#/packs/${simId}` }, "사양팩 다시 고르기"),
      h("a", { class: "c-button c-button--primary", href: `#/compare/${simId}`, "data-action": "to-compare" }, "수치와 근거 비교 →"),
    ),
  );
  compute();
  return () => lanes?.destroy();
}

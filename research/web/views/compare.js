import {
  runRenderSession,
  renderSession,
  synchronizedDevRun,
  traceProvenance,
  solveRender,
  solveDev,
  solveFrame,
  expectedPresentedMs,
  meanFrameMs,
  observedDifference,
  liveComparable,
  DEV_WORKLOAD,
  median,
  FRAME_ENGINE_VERSION,
  SIMULATIONS,
  synchronizedBlenderRun,
  evaluateBlender,
  performanceTarget,
  BLENDER_WORKLOAD,
  BLENDER_ENGINE_VERSION,
} from "../../engine/index.mjs";
import { h, evTag, fmtS, fmtMs, fmtPct, signedPct, toast, sessionLabel, qualityText, fill } from "../../../web/ui.js";
import { save } from "../../../web/store/index.js";
import { laneLabel } from "../../../web/components/frame-lanes.js";
import { targetVerdicts, differencePanel, prosConsPanel } from "./compare-intel.js";
import { experienceLink } from "../components/experience-link.js";

const linkRows = (rows) => rows.map((r) => ({ packId: r.packId, label: r.tier, value: r.completion.value, class: r.completion.class, range: r.measured ? [r.measured.min, r.measured.max] : null }));

export function renderCompare(root, ctx, [simId]) {
  const id = simId ?? ctx.state.simulation;
  if (id === "frame-experience") return compareFrame(root, ctx);
  if (id === "render-job") return compareRender(root, ctx);
  if (id === "dev-build") return compareDev(root, ctx);
  if (id === "blender-render" && SIMULATIONS["blender-render"].status === "available") return compareBlender(root, ctx);
  root.append(h("section", { class: "l-page page" }, h("h1", {}, "비교"), h("p", { class: "c-lede" }, "먼저 시뮬레이션을 실행하세요."), h("a", { class: "c-button c-button--primary", href: "#/studio/frame-experience" }, "시뮬레이션으로 이동")));
}

function provenance(ctx, ev) {
  if (!ev.evidence?.length) return h("span", { class: "c-text--muted muted" }, "—");
  const items = traceProvenance(ctx.registry, ev);
  return h(
    "details",
    { class: "c-prov" },
    h("summary", {}, "출처"),
    h(
      "ul",
      {},
      items.map((p) => {
        const r = ctx.registry.get(p.id);
        return h(
          "li",
          { "data-evidence": p.id },
          h("code", {}, p.id),
          " · ",
          p.class,
          p.source ? h("div", { class: "c-text--mono c-text--small" }, `${p.source.path}`, h("br"), `sha256 ${p.source.sha256?.slice(0, 16)}… · ${p.source.protocol ?? ""} ${p.source.scenario ?? ""}`) : null,
          r?.validation ? h("div", { class: "c-text--small" }, `검증: ${r.validation.status} · 보류 중앙 ${fmtPct(r.validation.heldOut.medianApe)} / 최대 ${fmtPct(r.validation.heldOut.maxApe)}`) : null,
          r?.environment?.identity ? h("div", { class: "c-text--small" }, r.environment.identity) : null,
          h("div", { class: "c-text--small c-text--muted muted" }, p.scope),
        );
      }),
    ),
  );
}

/** Facts that follow from Measured verdicts only (same-device contrasts etc.). */
function findingsView(s) {
  const f = (s.findings ?? []).filter((x) => x.kind === "contrast");
  return f.length ? h("div", { class: "c-findings" }, h("p", { class: "c-text--small" }, h("strong", {}, "실측으로 확인된 것")), h("ul", { class: "c-text--small" }, f.map((x) => h("li", { "data-kind": x.kind }, x.text, " ", evTag(x.class))))) : null;
}

function satisfyBlock({ title, help, min, max, step, value, unit, onInput, onSave }) {
  const out = h("output", { class: "c-text--mono" }, `${value.toFixed(2)} ${unit}`);
  return h(
    "section",
    { class: "r-research__satisfy" },
    h("h2", {}, title),
    h("p", { class: "c-text--muted muted" }, help),
    h(
      "label",
      { class: "r-research__range" },
      h("span", {}, "이 시간 이내면 충분"),
      h("input", {
        type: "range",
        min: String(min),
        max: String(max),
        step: String(step),
        value: String(value),
        "aria-label": "충분한 완료 시간",
        oninput: (e) => {
          out.textContent = `${Number(e.target.value).toFixed(2)} ${unit}`;
          onInput(Number(e.target.value));
        },
      }),
      out,
    ),
    h("div", { class: "solver-out", "aria-live": "polite" }),
    h("div", { class: "l-actions" }, h("button", { type: "button", class: "c-button c-button--primary", "data-action": "save-spec", onclick: onSave }, "이 기준을 작업과 기준에 저장"), h("a", { class: "c-button c-button--text text", href: "#/my-specs" }, "작업과 기준 보기 →")),
  );
}

function saveSpec(ctx, spec) {
  ctx.state.specs.push({ id: `spec-${Date.now()}`, createdAt: new Date().toISOString(), ...spec });
  save();
  toast("작업과 기준에 저장했습니다.");
}

// ------------------------------------------------------------------ render job

function compareRender(root, ctx) {
  const sel = ctx.state.packSel["render-job"].filter((id) => ctx.packsById.has(id));
  const session = ctx.state.lastRender?.session ?? renderSession({ packIds: sel, condition: ctx.state.conditions["render-job"], sessions: ctx.state.sessions ?? {} });
  const run = runRenderSession(session, ctx.packsById, ctx.registry); // recomputed from the engine, never cached numbers
  const live = ctx.state.lastRender?.live;
  const cond = run.condition;
  const initial = Math.max(0.3, Number((run.rows.find((r) => r.completion.value !== null)?.completion.value ?? 1).toFixed(2)));
  let maxSeconds = initial;
  const link = experienceLink({ rows: linkRows(run.rows), goal: initial, studioHref: "#/studio/render-job" });
  const block = satisfyBlock({
    title: "나에게 충분한 시간은?",
    help: "시뮬레이션에서 본 진행을 떠올리며, 이 작업이 몇 초 안에 끝나면 충분한지 정해 보세요.",
    min: 0.3,
    max: 3,
    step: 0.05,
    value: initial,
    unit: "s",
    onInput: (v) => ((maxSeconds = v), link.setGoal(v), show()),
    onSave: () => saveSpec(ctx, { simulation: "render-job", result: show(), runFingerprint: run.runFingerprint, engine: run.engine }),
  });
  const outEl = block.querySelector(".solver-out");
  function show() {
    const s = solveRender({ criterion: { maxSeconds, ...cond }, packs: ctx.packs, registry: ctx.registry });
    fill(outEl, targetVerdicts(ctx, { simulation: "render-job", condition: cond, maxSeconds }).el, findingsView(s));
    return s;
  }
  root.append(
    h(
      "section",
      { class: "l-page page" },
      h("p", { class: "r-research__crumb" }, h("a", { href: "#/studio/render-job" }, "시뮬레이션"), " / 비교"),
      h("h1", {}, "타일 렌더 작업 비교"),
      h("p", { class: "c-lede" }, `조건: 작업 스레드 ${cond.workers}개 · 동시 작업 ${cond.background}개 · 32타일. 모든 수치는 엔진이 지금 다시 계산한 값입니다.`),
      link.el,
      block,
      h(
        "div",
        { class: "c-table-wrap" },
        h(
          "table",
          { class: "cmp-table", "data-run": run.runFingerprint },
          h("caption", {}, "완료 시간이 짧을수록 빠릅니다. 측정 범위는 같은 세션 반복의 최소–최대이며, 범위가 겹치면 차이를 확인하지 못한 것입니다."),
          h("thead", {}, h("tr", {}, ["사양팩", "완료 시간", "근거", "가장 빠른 팩 대비", "측정 범위 (n)", "출처"].map((t) => h("th", { scope: "col" }, t)))),
          h(
            "tbody",
            {},
            run.rows.map((r) =>
              h(
                "tr",
                { "data-pack": r.packId, "data-class": r.completion.class },
                h("th", { scope: "row" }, r.tier, h("div", { class: "c-text--small c-text--muted muted" }, r.headline)),
                h("td", { class: "c-num" }, r.completion.value === null ? "—" : fmtS(r.completion.value, 3)),
                h(
                  "td",
                  {},
                  evTag(r.completion.class),
                  r.completion.reason ? h("div", { class: "c-text--small c-text--muted muted" }, r.completion.reason) : null,
                  r.measured ? h("div", { class: "c-text--small c-text--muted muted" }, sessionLabel(r.measured.session), r.measured.quality ? ` · ${qualityText(r.measured.quality)}` : "") : null,
                  r.otherSessions?.length
                    ? h(
                        "details",
                        { class: "c-prov" },
                        h("summary", {}, `다른 측정 세션 ${r.otherSessions.length}개`),
                        h("ul", {}, r.otherSessions.map((o) => h("li", { "data-session": o.session }, `${sessionLabel(o.session)}: ${o.median.toFixed(3)} s (CV ${fmtPct(o.cv)}, n=${o.n}) · 표시값 대비 ${signedPct(o.deltaVsShown)}`, o.quality ? ` · ${qualityText(o.quality)}` : ""))),
                        h("p", { class: "c-text--small c-text--muted muted" }, "같은 기기라도 측정 시점의 상태(동시 실행 중인 다른 프로그램 등)에 따라 결과가 달라집니다."),
                      )
                    : null,
                ),
                h("td", { class: "c-num" }, r.relativeToFastest ? `${r.relativeToFastest.toFixed(2)}×` : "—"),
                h("td", { class: "c-num" }, r.measured ? `${r.measured.min.toFixed(3)}–${r.measured.max.toFixed(3)} (${r.measured.n})` : "—"),
                h("td", {}, provenance(ctx, r.completion)),
              ),
            ),
            live
              ? h(
                  "tr",
                  { "data-pack": "this-device", "data-class": "Measured" },
                  h("th", { scope: "row" }, "이 기기", h("div", { class: "c-text--small c-text--muted muted" }, `브라우저 실제 실행 · 논리 코어 ${live.hardwareConcurrency ?? "?"}`)),
                  h("td", { class: "c-num" }, fmtS(live.jobSeconds, 3)),
                  h("td", {}, evTag("Measured", "이 기기 1회")),
                  h("td", { class: "c-num" }, "—"),
                  h("td", { class: "c-num" }, "n=1"),
                  h("td", { class: "c-text--small c-text--muted muted" }, live.checksumOk ? live.scope : "검증값 불일치 — 비교 제외"),
                )
              : null,
          ),
        ),
      ),
      modelPanel(ctx, run.rows),
      differencePanel(ctx, { simulation: "render-job", condition: cond, packIds: sel, maxSeconds }),
      prosConsPanel(ctx, { simulation: "render-job", condition: cond }),
    ),
  );
  show();
}

/** Model estimates and their validation history, kept out of the main table (expert detail, collapsed). */
function modelPanel(ctx, rows) {
  const withModel = rows.filter((r) => r.model);
  if (!withModel.length) return null;
  return h(
    "details",
    { class: "c-explain", "data-section": "model" },
    h("summary", {}, "모델 추정과 검증 이력"),
    h(
      "ul",
      { class: "c-text--small" },
      withModel.map((r) =>
        h(
          "li",
          { "data-pack": r.packId },
          h("strong", {}, r.tier),
          r.model.class === "Unknown"
            ? ` — 미검증${ctx.state.expert ? ` (${fmtS(r.model.seconds, 3)})` : ""}: ${r.model.classReason ?? (r.model.status === "preregistered-fail" ? "사전 등록 검증 실패 (G5)" : "검증되지 않은 모델")}`
            : [` — 모델 추정 ${fmtS(r.model.seconds, 3)} `, evTag(r.model.class), r.modelError === null ? "" : ` · 실측 대비 ${signedPct(r.modelError)}`],
          r.model.class !== "Unknown" && /EVP-2 V1 PASS/.test(r.model.classReason ?? "") ? h("div", { class: "c-text--muted muted", "data-section": "model-history" }, "검증 이력: 1차 검증(EVP-1)에서 재현 실패, 2차 검증(EVP-2)에서 재현 통과. 두 결과 모두 기록에 남아 있습니다.") : null,
        ),
      ),
    ),
  );
}

// ------------------------------------------------------------------ Blender (real program, BLD-1)

function compareBlender(root, ctx) {
  const C = BLENDER_WORKLOAD.conditions;
  const allowed = ctx.validation?.["blender.activation"]?.presets ?? [];
  const last = ctx.state.lastBlender ?? {};
  const cond = { preset: allowed.includes(last.preset) ? last.preset : allowed[0], background: last.mode === "packs" ? last.background ?? 0 : 0 };
  const run = synchronizedBlenderRun({ packs: ctx.packs, condition: cond, registry: ctx.registry });
  const r1 = ctx.packs.find((p) => p.anchor?.device === "R1" && p.profiles?.["blender-scene"]);
  const contrast = r1 ? C.background.values.map((b) => evaluateBlender(r1, { preset: cond.preset, background: b }, ctx.registry)) : [];
  const diff = contrast.length === 2 && contrast.every((x) => x.completion.class === "Measured") ? observedDifference(contrast[0].completion, contrast[1].completion) : null;
  const measured = run.rows.filter((r) => r.completion.class === "Measured");
  const initial = Number((measured[0]?.completion.value ?? 30).toFixed(1));
  let maxSeconds = initial;
  const link = experienceLink({ rows: linkRows(run.rows), goal: initial, studioHref: "#/studio/blender-render", unitWord: "렌더" });
  const block = satisfyBlock({
    title: "나에게 충분한 렌더 시간은?",
    help: "이 장면 한 장이 몇 초 안에 끝나면 충분한지 정해 보세요. 시뮬레이션에서 본 재생을 떠올려 보세요.",
    min: Math.max(1, Math.floor(initial / 4)),
    max: Math.ceil(initial * 3),
    step: 0.5,
    value: initial,
    unit: "s",
    onInput: (v) => ((maxSeconds = v), link.setGoal(v), show()),
    onSave: () => {
      const t = performanceTarget({ simulation: "blender-render", maxSeconds, condition: cond });
      saveSpec(ctx, { simulation: "blender-render", result: { requirement: { maxSeconds, condition: t.condition, statement: t.statement } }, runFingerprint: run.runFingerprint, engine: BLENDER_ENGINE_VERSION });
    },
  });
  const outEl = block.querySelector(".solver-out");
  function show() {
    fill(outEl, targetVerdicts(ctx, { simulation: "blender-render", condition: cond, maxSeconds }).el);
  }
  root.append(
    h(
      "section",
      { class: "l-page page" },
      h("p", { class: "r-research__crumb" }, h("a", { href: "#/studio/blender-render" }, "시뮬레이션"), " / 비교"),
      h("h1", {}, "Blender 렌더 비교"),
      h("p", { class: "c-lede" }, `Blender 4.5.17 · Cycles CPU · Simbly 절차 생성 장면 · ${C.preset.names[cond.preset]} · 동시 작업 ${C.background.names[cond.background]}`),
      diff
        ? h("p", { class: "c-notice", "data-section": "same-device-contrast" }, diff.observed ? `같은 기기(R1)에서 동시 작업 ‘보통’일 때 ${((diff.ratio - 1) * 100).toFixed(0)}% ${diff.faster === "a" ? "느려졌습니다" : "빨라졌습니다"} (측정 범위가 겹치지 않음).` : `같은 기기(R1)에서 동시 작업 유무의 차이는 확인되지 않았습니다: ${diff.reason}`)
        : null,
      link.el,
      block,
      h(
        "div",
        { class: "c-table-wrap" },
        h(
          "table",
          { class: "cmp-table", "data-run": run.runFingerprint },
          h("caption", {}, "렌더 시간 = Blender 실행 시작부터 이미지 저장·종료까지(실측 중앙값). 측정 범위가 겹치면 차이를 확인하지 못한 것입니다."),
          h("thead", {}, h("tr", {}, ["사양팩", "렌더 시간", "근거", "측정 범위 (n)", "출처"].map((t) => h("th", { scope: "col" }, t)))),
          h(
            "tbody",
            {},
            run.rows.map((r) =>
              h(
                "tr",
                { "data-pack": r.packId, "data-class": r.completion.class },
                h("th", { scope: "row" }, r.tier, h("div", { class: "c-text--small c-text--muted muted" }, r.headline)),
                h("td", { class: "c-num" }, r.completion.value === null ? "—" : fmtS(r.completion.value, 2)),
                h("td", {}, evTag(r.completion.class), r.completion.reason ? h("div", { class: "c-text--small c-text--muted muted" }, r.completion.reason) : null),
                h("td", { class: "c-num" }, r.measured ? `${r.measured.min.toFixed(2)}–${r.measured.max.toFixed(2)} (${r.measured.n})` : "—"),
                h("td", {}, provenance(ctx, r.completion)),
              ),
            ),
          ),
        ),
      ),
      h("p", { class: "c-text--small c-text--muted muted" }, "다른 장면·다른 Blender 버전·GPU·Eevee·뷰포트 반응으로 일반화하지 않습니다. 다른 기기(R2 등)는 기록이 생기고 이미지 비교 기준(BLD-1 B5)을 통과해야 같은 작업으로 비교합니다."),
      measured.length >= 2 ? differencePanel(ctx, { simulation: "blender-render", condition: cond, packIds: measured.map((r) => r.packId), maxSeconds }) : null,
    ),
  );
  show();
}

// ------------------------------------------------------------------ dev build

function compareDev(root, ctx) {
  const sel = (ctx.state.lastDev?.packIds ?? ctx.state.packSel["dev-build"]).filter((id) => ctx.packsById.has(id));
  const cond = ctx.state.lastDev?.condition ?? ctx.state.conditions["dev-build"];
  if (sel.length < 1) return root.append(h("section", { class: "l-page page" }, h("h1", {}, "TypeScript 빌드 비교"), h("a", { class: "c-button c-button--primary", href: "#/studio/dev-build" }, "시뮬레이션으로 이동")));
  const run = synchronizedDevRun({ packs: sel.map((id) => ctx.packsById.get(id)), condition: cond, registry: ctx.registry });
  const wl = ctx.registry.doc.workloads?.["dev-tsc"];
  const live = (ctx.state.liveDev ?? []).filter((r) => r.scenario === cond.scenario && r.background === cond.background);
  const phases = ["startup", "program", "bind", "check", "emit"];
  const PH = { startup: "시작", program: "읽기·구문", bind: "기호 연결", check: "타입 검사", emit: "출력" };
  const measured = run.rows.filter((r) => r.completion.class === "Measured");
  const pair = measured.length >= 2 ? observedDifference(measured[0].completion, measured[1].completion) : null;
  const initial = Math.max(0.5, Number((measured[0]?.completion.value ?? 1).toFixed(2)));
  let maxSeconds = initial;
  const link = experienceLink({ rows: linkRows(run.rows), goal: initial, studioHref: "#/studio/dev-build", unitWord: "빌드" });
  const block = satisfyBlock({
    title: "나에게 충분한 빌드 시간은?",
    help: "코드를 고치고 결과를 확인할 때까지 기다릴 수 있는 시간을 정해 보세요. 시뮬레이션에서 본 진행을 떠올려 보세요.",
    min: 0.5,
    max: 5,
    step: 0.05,
    value: initial,
    unit: "s",
    onInput: (v) => ((maxSeconds = v), link.setGoal(v), show()),
    onSave: () => saveSpec(ctx, { simulation: "dev-build", result: show(), runFingerprint: run.runFingerprint, engine: run.engine }),
  });
  const outEl = block.querySelector(".solver-out");
  function show() {
    const s = solveDev({ criterion: { maxSeconds, ...cond }, packs: ctx.packs, registry: ctx.registry });
    fill(outEl, targetVerdicts(ctx, { simulation: "dev-build", condition: cond, maxSeconds }).el, findingsView(s));
    return s;
  }
  const liveCmp = live.length && wl ? liveComparable({ fixtureSha256: live[0].fixtureSha256, typescript: live[0].typescript, scenario: cond.scenario, background: cond.background }, { fixtureSha256: wl.fixtureSha256, typescript: wl.typescript, scenario: cond.scenario, background: cond.background }) : null;
  root.append(
    h(
      "section",
      { class: "l-page page" },
      h("p", { class: "r-research__crumb" }, h("a", { href: "#/studio/dev-build" }, "시뮬레이션"), " / 비교"),
      h("h1", {}, "TypeScript 빌드 비교"),
      h("p", { class: "c-lede" }, `작업: ${DEV_WORKLOAD.conditions.scenario.names[cond.scenario]} · 동시 작업 ${DEV_WORKLOAD.conditions.background.names[cond.background]} · ${wl ? `TypeScript ${wl.typescript} · 코드 ${wl.fixture?.totals.lines.toLocaleString() ?? "?"}줄 (고정)` : "기록 없음"}`),
      pair ? h("p", { class: "c-notice" }, pair.observed ? `실측 범위가 겹치지 않아 차이가 확인되었습니다: ${pair.faster === "a" ? measured[0].tier : measured[1].tier}이(가) ${((pair.ratio - 1) * 100).toFixed(0)}% 빠름 (같은 기기 R1, 이 작업에서만).` : `차이가 확인되지 않았습니다: ${pair.reason}`) : null,
      link.el,
      block,
      h(
        "div",
        { class: "c-table-wrap" },
        h(
          "table",
          { class: "cmp-table", "data-run": run.runFingerprint },
          h("caption", {}, "빌드 시간 = tsc 프로세스 시작부터 종료까지(실측 중앙값). 단계별 시간은 tsc 자체 타이머의 반복 중앙값입니다."),
          h("thead", {}, h("tr", {}, ["사양팩", "빌드 시간", "근거", "측정 범위 (n)", "반복성", "출처"].map((t) => h("th", { scope: "col" }, t)))),
          h(
            "tbody",
            {},
            run.rows.map((r) =>
              h(
                "tr",
                { "data-pack": r.packId, "data-class": r.completion.class },
                h("th", { scope: "row" }, r.tier, h("div", { class: "c-text--small c-text--muted muted" }, r.headline)),
                h("td", { class: "c-num" }, r.completion.value === null ? "—" : fmtS(r.completion.value, 3)),
                h("td", {}, evTag(r.completion.class), r.completion.reason ? h("div", { class: "c-text--small c-text--muted muted" }, r.completion.reason) : null, r.measured ? h("div", { class: "c-text--small c-text--muted muted" }, sessionLabel(r.measured.session)) : null),
                h("td", { class: "c-num" }, r.measured ? `${r.measured.min.toFixed(3)}–${r.measured.max.toFixed(3)} (${r.measured.n})` : "—"),
                h("td", { class: "c-text--small" }, r.measured ? `CV ${fmtPct(r.measured.cv)}${r.measured.quality ? " · " + qualityText(r.measured.quality) : ""}` : "—"),
                h("td", {}, provenance(ctx, r.completion)),
              ),
            ),
            live.length
              ? h(
                  "tr",
                  { "data-pack": "this-device", "data-class": "Measured" },
                  h("th", { scope: "row" }, "이 기기", h("div", { class: "c-text--small c-text--muted muted" }, "로컬 서버 실제 실행")),
                  h("td", { class: "c-num" }, fmtS(median(live.map((x) => x.wallSeconds)), 3)),
                  h("td", {}, evTag("Measured", `이 기기 ${live.length}회`)),
                  h("td", { class: "c-num" }, `${Math.min(...live.map((x) => x.wallSeconds)).toFixed(3)}–${Math.max(...live.map((x) => x.wallSeconds)).toFixed(3)} (${live.length})`),
                  h("td", { class: "c-text--small c-text--muted muted" }, liveCmp?.comparable ? "기록과 같은 작업" : `비교 불가: ${liveCmp?.reasons.join(", ") ?? "기록 없음"}`),
                  h("td", { class: "c-text--small c-text--muted muted" }, "다른 프로그램 영향 통제 안 됨 · 기록과 합치지 않음"),
                )
              : null,
          ),
        ),
      ),
      h(
        "details",
        { class: "c-explain", "data-section": "phases" },
        h("summary", {}, "단계별 시간 (tsc 자체 타이머)"),
        h(
          "div",
          { class: "c-table-wrap" },
          h(
            "table",
            { class: "phase-table" },
            h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "사양팩"), phases.map((p) => h("th", { scope: "col" }, PH[p])))),
            h(
              "tbody",
              {},
              run.rows.map((r) => h("tr", { "data-pack": r.packId }, h("th", { scope: "row" }, r.tier), phases.map((p) => h("td", { class: "c-num" }, r.measured?.phaseMedians ? fmtS(r.measured.phaseMedians[p]) : "—")))),
              live.length
                ? h(
                    "tr",
                    { "data-pack": "this-device" },
                    h("th", { scope: "row" }, "이 기기"),
                    phases.map((p) => {
                      const ph = live.at(-1).phases.find((x) => x.id === p);
                      return h("td", { class: "c-num" }, ph ? fmtS(ph.end - ph.start) : "—");
                    }),
                  )
                : null,
            ),
          ),
        ),
      ),
      h("p", { class: "c-text--small c-text--muted muted" }, "다른 프로젝트·다른 TypeScript 버전·에디터 반응 속도로 일반화하지 않습니다. 기록이 없는 구성은 값을 만들지 않습니다."),
      differencePanel(ctx, { simulation: "dev-build", condition: cond, packIds: sel, maxSeconds }),
      prosConsPanel(ctx, { simulation: "dev-build", condition: cond }),
    ),
  );
  show();
}

// ------------------------------------------------------------------ frame experience

function compareFrame(root, ctx) {
  const last = ctx.state.lastFrame;
  if (!last) {
    root.append(h("section", { class: "l-page page" }, h("h1", {}, "프레임 체험 비교"), h("p", { class: "c-lede" }, "시뮬레이션에서 장면을 몇 초간 움직인 뒤 다시 오세요."), h("a", { class: "c-button c-button--primary", href: "#/studio/frame-experience" }, "시뮬레이션으로 이동")));
    return;
  }
  const s = last.stats;
  const D = s.display?.intervalMs ?? null;
  const latencyOk = ctx.validation["frame.inputLatency"]?.status === "pass";
  let chosen = null;
  root.append(
    h(
      "section",
      { class: "l-page page" },
      h("p", { class: "r-research__crumb" }, h("a", { href: "#/studio/frame-experience" }, "시뮬레이션"), " / 비교"),
      h("h1", {}, "프레임 체험 비교"),
      h("p", { class: "c-lede" }, `측정 화면 갱신: ${s.display ? `약 ${Math.round(s.display.hz)} Hz` : "미측정"} · 입력 ${s.inputEvents}개 · 같은 입력 로그 (${s.inputFingerprint.slice(0, 8)}) · ${last.view === "sequential" ? "하나씩 보기 (마지막 조건)" : "나란히 비교"}`),
      s.browser?.degraded ? h("p", { class: "c-notice c-warn" }, s.browser.message) : null,
      s.selfLoadWarning ? h("p", { class: "c-notice c-warn" }, s.selfLoadWarning) : null,
      h(
        "div",
        { class: "c-table-wrap" },
        h(
          "table",
          { class: "cmp-table" },
          h("caption", {}, "조건은 예시, 표시 간격·간격 편차·반복 표시는 이 브라우저에서 측정한 값입니다. 실제 입력→빛 지연은 측정 장비가 없어 미확인입니다."),
          h("thead", {}, h("tr", {}, ["조건", "목표 간격", "예상 표시 간격", "측정 표시 간격 (중앙 / p95)", "간격 편차", "반복 표시", "브라우저 입력→화면 갱신", "실제 입력→빛", "표현 가능", "충분해요"].map((t) => h("th", { scope: "col" }, t)))),
          h(
            "tbody",
            {},
            s.lanes.map((l, i) =>
              h(
                "tr",
                { "data-lane": String(i) },
                h("th", { scope: "row" }, laneLabel(l.condition), " ", evTag("Illustrative")),
                h("td", { class: "c-num" }, fmtMs(1000 / l.condition.targetFps)),
                h("td", { class: "c-num" }, D ? fmtMs(expectedPresentedMs(l.condition, D)) : "—"),
                h("td", { class: "c-num" }, `${fmtMs(l.stats.presentedIntervalMedianMs)} / ${fmtMs(l.stats.presentedIntervalP95Ms)} `, evTag("Measured")),
                h("td", { class: "c-num" }, fmtMs(l.stats.presentedIntervalSdMs)),
                h("td", { class: "c-num" }, fmtPct(l.stats.repeatFraction, 0)),
                h(
                  "td",
                  { class: "c-num" },
                  l.stats.inputLatencySamples ? `${fmtMs(l.stats.inputLatencyMedianMs, 0)} (n=${l.stats.inputLatencySamples}) ` : "입력 없음 ",
                  latencyOk ? evTag("Measured") : evTag("Unknown", "미검증"),
                  h("div", { class: "c-text--small c-text--muted muted" }, `설정 지연 +${l.condition.latencyMs} ms `, evTag("Illustrative")),
                ),
                h("td", {}, evTag("Unknown", "장비 없음")),
                h("td", {}, l.representability ? (l.representability.representable ? "예" : h("span", { class: "c-warn-text" }, "아니요 — 화면 한계")) : "—"),
                h("td", {}, h("input", { type: "radio", name: "enough", "aria-label": `${laneLabel(l.condition)} 충분`, onchange: () => (chosen = l.condition) })),
              ),
            ),
          ),
        ),
      ),
      h(
        "p",
        { class: "c-text--small c-text--muted muted" },
        "예상 표시 간격 = max(조건의 평균 프레임 간격, 화면 갱신 간격). 간격 편차가 크면 평균 프레임 수가 같아도 움직임이 고르지 않게 보입니다 (예: ‘고르지 않은 간격’ 조건의 평균은 ",
        fmtMs(meanFrameMs(last.conditions.find((c) => c.pacing) ?? last.conditions[0])),
        "). 모니터 내부 지연은 측정하지 못합니다.",
        latencyOk ? "" : " 브라우저 입력→화면 갱신 측정은 EVP-1 V6 기준을 통과하지 못해 검증된 값으로 쓰지 않습니다.",
      ),
      h(
        "section",
        { class: "r-research__satisfy" },
        h("h2", {}, "어느 조건부터 충분했나요?"),
        h("p", { class: "c-text--muted muted" }, "표의 ‘충분해요’에서 직접 움직여 봤을 때 만족스러웠던 가장 낮은 조건을 고르세요."),
        h(
          "div",
          { class: "l-actions" },
          h(
            "button",
            {
              type: "button",
              class: "c-button c-button--primary",
              "data-action": "save-spec",
              onclick: () => {
                if (!chosen) return toast("충분하다고 느낀 조건을 하나 고르세요.");
                saveSpec(ctx, { simulation: "frame-experience", result: solveFrame({ chosen, packs: ctx.packs, display: s.display }), display: s.display, engine: FRAME_ENGINE_VERSION });
              },
            },
            "이 기준을 작업과 기준에 저장",
          ),
          h("a", { class: "c-button c-button--text text", href: "#/my-specs" }, "작업과 기준 보기 →"),
        ),
      ),
    ),
  );
}

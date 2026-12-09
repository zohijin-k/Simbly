import {
  profileLabel,
  selectionProfile,
  createWorkProfile,
} from "../components/service/work-profile.js";
import { personalSpecificationBlock } from "../components/service/personal-specification.js?v=20261209-workload";
import {
  confirmArchive,
} from "../components/service/configuration-history.js";
import { configurationState } from "../components/service/configuration-editor.js";
import {
  targetsFromSpecs,
  exploreSpecs,
  taskInfo,
  CATEGORIES,
  SIMULATIONS,
  EXPERIENCE_ENGINE_VERSION,
  DEV_ENGINE_VERSION,
  FRAME_ENGINE_VERSION,
  BLENDER_ENGINE_VERSION,
  SPEC_INTEL_VERSION,
} from "../../engine/index.mjs";
import { h, evTag, fmtS, download, toast } from "../ui.js";
import { save } from "../store.js";
import { VERDICT_TEXT } from "./compare-intel.js";
import { summaryBlock as demoSummaryBlock } from "./service/compare.js";

const SIM_LABEL = {
  "render-job": "3D 렌더링 · 타일 렌더 작업",
  "dev-build": "개발 · TypeScript 빌드",
  "blender-render": "3D 렌더링 · Blender 렌더",
  "frame-experience": "게임 · 프레임 체험",
};
const CURRENT_ENGINE = {
  "render-job": EXPERIENCE_ENGINE_VERSION,
  "dev-build": DEV_ENGINE_VERSION,
  "blender-render": BLENDER_ENGINE_VERSION,
  "frame-experience": FRAME_ENGINE_VERSION,
};
const OVERALL = {
  "meets-all": "모든 목표 충족",
  uncertain: "불확실한 목표 있음",
  "insufficient-evidence": "근거 부족",
  fails: "충족하지 못한 목표 있음",
};

const KIND_OF = {
  "render-job": "자체 제작 작업",
  "dev-build": "실제 프로그램",
  "blender-render": "실제 프로그램",
  "frame-experience": "가상 체험",
};
const VERDICT_PLAIN = {
  meets: "충족",
  "does-not-meet": "미충족",
  uncertain: "불확실 (목표가 측정 범위 안)",
};

/**
 * Phase 5 §7/§8: one plain block per goal, split into what can and cannot be judged:
 *   내 목표 · 실측된 참조 기기 · 검증된 모델의 적용 범위 · 실제 구매 가능한 사양 요구조건 · 확인할 수 없는 항목.
 * Every line is derived from the same exploreSpecs() result as the detailed document below.
 */
function summaryBlock(ctx, x, t, k) {
  const cells = x.matrix.map((m) => ({ m, c: m.cells[k] }));
  const measured = cells.filter(
    ({ c }) => c.profile.class === "Measured" && VERDICT_PLAIN[c.verdict],
  );
  const modeled = cells.filter(
    ({ c }) => c.profile.class === "Modeled" && c.profile.value !== null,
  );
  const range = (c) =>
    c.profile.range
      ? ` (${c.profile.range[0].toFixed(2)}–${c.profile.range[1].toFixed(2)} s)`
      : "";
  const req = x.hardware.requirements.filter((r) => r.targetId === t.id);
  const unknown = x.hardware.unverified.map((u) => u.item);
  const row = (key, label, ...content) =>
    h(
      "div",
      { class: "sum-row", "data-summary": key },
      h("dt", {}, label),
      h("dd", {}, ...content),
    );
  return h(
    "section",
    { class: "sum-target", "data-target": t.id },
    h(
      "h3",
      {},
      SIM_LABEL[t.simulation] ?? t.simulation,
      " ",
      h("span", { class: "chip" }, KIND_OF[t.simulation] ?? ""),
    ),
    h(
      "dl",
      { class: "sum-list" },
      row("goal", "내 목표", t.statement),
      row(
        "reference",
        "실측된 참조 기기",
        measured.length
          ? h(
              "ul",
              {},
              measured.map(({ m, c }) =>
                h(
                  "li",
                  { "data-verdict": c.verdict },
                  `${m.tier} (기준 기기 ${m.device}): `,
                  h("strong", {}, VERDICT_PLAIN[c.verdict]),
                  range(c),
                ),
              ),
            )
          : t.metric === "frame"
            ? "판정할 수 없습니다. 그래픽 처리 성능을 측정한 기기가 없습니다. 체험한 조건만 목표로 남습니다."
            : "이 목표를 판정할 실측 기록이 없습니다.",
      ),
      row(
        "model",
        "검증된 모델의 적용 범위",
        modeled.length
          ? [
              h(
                "ul",
                {},
                modeled.map(({ m, c }) =>
                  h(
                    "li",
                    {},
                    `${m.tier}: 모델 추정 ${fmtS(c.profile.value)}`,
                    c.profile.errorBand?.heldOutMaxApe >= 0
                      ? ` (검증 오차 최대 ±${(c.profile.errorBand.heldOutMaxApe * 100).toFixed(1)}%)`
                      : "",
                    ` → ${VERDICT_TEXT[c.verdict]}`,
                  ),
                ),
              ),
              h(
                "p",
                { class: "small muted" },
                "모델은 측정한 기준 기기와 측정한 조건 범위 안에서만 씁니다. 다른 기기로 옮기는 검증은 실패했습니다.",
              ),
            ]
          : measured.length
            ? "이 조건은 실측값이 있어 모델 추정을 쓰지 않았습니다. 모델은 측정한 기준 기기의 측정하지 않은 조건에만 쓰고, 다른 기기로 옮기지 않습니다."
            : "이 목표에 쓸 검증된 모델이 없습니다.",
      ),
      row(
        "hardware",
        "실제 구매 가능한 사양 요구조건",
        req.length
          ? h(
              "ul",
              {},
              req.map((r) => h("li", {}, r.statement)),
            )
          : "없음. 실측 기기 2대의 결과를 다른 컴퓨터로 옮길 근거가 아직 없어, 구매할 부품·제품 사양으로 바꾸지 않습니다.",
      ),
      row("unknown", "확인할 수 없는 항목", unknown.join(" · ")),
    ),
  );
}

const programOf = (sim) =>
  CATEGORIES.find((c) => c.simulation === sim && !c.preset)?.program ??
  taskInfo(sim)?.program ??
  sim;

export function renderMySpecs(root, ctx) {
  const body = h("div", { class: "spec-doc-wrap" });
  function draw() {
    body.replaceChildren();
    if (!ctx.state.specs.length) {
      body.append(
        h(
          "p",
          { class: "empty" },
          "아직 저장한 기준이 없습니다. Studio에서 체험한 뒤 Compare에서 ‘충분하다’고 느낀 기준을 저장하세요.",
        ),
        h("a", { class: "btn primary", href: "#/" }, "Starter에서 시작하기"),
      );
      return;
    }
    const targets = targetsFromSpecs(ctx.state.specs);
    const x = exploreSpecs({
      targets,
      packs: ctx.packs,
      registry: ctx.registry,
      scopes: ctx.scopes,
    });
    const purchaseGrade = x.recommendation.mode === "limited";
    const sims = [...new Set(targets.map((t) => t.simulation))];
    const experienced = [
      ...new Set([
        ...ctx.state.experienced,
        ...ctx.state.specs.map((s) => s.simulation),
      ]),
    ];
    const tById = new Map(targets.map((t) => [t.id, t]));
    const evidence = [
      ...new Set(
        x.matrix.flatMap((m) =>
          m.cells
            .filter((c) => c.profile.validated)
            .flatMap((c) => c.profile.evidence),
        ),
      ),
    ].sort();

    body.append(
      h(
        "section",
        { class: "spec-summary", "data-section": "summary" },
        h(
          "p",
          { class: "notice" },
          purchaseGrade
            ? "승인된 지원 범위에 해당하는 목표에만 사양 요구조건을 적었습니다."
            : "구매용 사양 명세서가 아닙니다. 내가 정한 목표를, 실제로 측정한 기기에서 확인할 수 있는 것과 없는 것으로 나눠 보여 줍니다.",
        ),
        targets.map((t, k) => summaryBlock(ctx, x, t, k)),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              type: "button",
              class: "btn",
              "data-action": "export",
              onclick: () =>
                download(
                  "simbly-performance-target.json",
                  JSON.stringify(
                    {
                      kind: purchaseGrade
                        ? "limited-requirement"
                        : "personal-performance-target",
                      notPurchaseSpec: !purchaseGrade,
                      exploration: x,
                      criteria: ctx.state.specs,
                      exportedAt: new Date().toISOString(),
                    },
                    null,
                    2,
                  ),
                ),
            },
            "JSON으로 내보내기",
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn",
              "data-action": "print",
              onclick: () => window.print(),
            },
            "인쇄",
          ),
        ),
      ),
      h(
        "details",
        { class: "explain spec-doc-details", "data-section": "detail-doc" },
        h("summary", {}, "자세한 명세서 (판정표 · 근거 · 출처)"),
        h(
          "article",
          {
            class: "spec-doc",
            "data-kind": purchaseGrade
              ? "limited-requirement"
              : "personal-performance-target",
          },
          h(
            "header",
            {},
            h(
              "h2",
              {},
              purchaseGrade
                ? "성능 목표 및 제한적 사양 요구조건"
                : "개인 성능 목표 명세서",
            ),
            h(
              "p",
              { class: "notice", "data-section": "status" },
              purchaseGrade
                ? "승인된 지원 범위에 해당하는 목표에만 하드웨어 요구조건을 적었습니다. 나머지는 성능 목표입니다."
                : "구매용 사양 명세서가 아닙니다. ",
              x.recommendation.reasons.join(" "),
            ),
            h(
              "p",
              { class: "small muted" },
              `작성: 엔진 ${SPEC_INTEL_VERSION}가 지금 근거로 다시 계산 · 목표 ${targets.length}개 · 작업 ${sims.length}개`,
            ),
          ),
          section(
            "1. 사용할 프로그램 및 작업",
            h(
              "ul",
              { "data-section": "programs" },
              sims.map((sim) =>
                h(
                  "li",
                  {},
                  h("strong", {}, SIM_LABEL[sim] ?? sim),
                  " — ",
                  programOf(sim),
                ),
              ),
            ),
          ),
          section(
            "2. 체험한 시뮬레이션",
            h(
              "ul",
              { "data-section": "experienced" },
              experienced.map((sim) =>
                h(
                  "li",
                  {},
                  SIMULATIONS[sim]?.label ?? sim,
                  ctx.state.specs.some((s) => s.simulation === sim)
                    ? h("span", { class: "chip" }, "기준 저장함")
                    : h("span", { class: "muted small" }, " (기준 저장 안 함)"),
                ),
              ),
            ),
          ),
          section(
            "3. 선택한 만족 기준과 작업별 성능 목표",
            h(
              "ul",
              { "data-section": "targets" },
              targets.map((t) =>
                h(
                  "li",
                  { "data-target": t.id },
                  h("strong", {}, SIM_LABEL[t.simulation]),
                  " — ",
                  t.statement,
                  " ",
                  h("span", { class: "chip" }, "내가 정한 목표"),
                  t.metric === "frame"
                    ? [" ", evTag("Illustrative", "체험한 조건")]
                    : null,
                ),
              ),
            ),
            h(
              "p",
              { class: "small muted" },
              "성능 목표는 체험하며 고른 기준입니다. 측정값도 하드웨어 사양도 아닙니다. 같은 작업·조건의 기준은 마지막에 저장한 것만 씁니다.",
            ),
          ),
          section(
            "4. 목표를 충족하는 검증된 참조 프로파일",
            h(
              "div",
              { class: "table-wrap" },
              h(
                "table",
                { class: "spec-matrix", "data-section": "profiles" },
                h(
                  "caption",
                  {},
                  "실측(또는 검증된 모델)만 판정합니다. 예시 구성은 값을 보여도 판정하지 않고, 근거가 없으면 판단 불가로 둡니다.",
                ),
                h(
                  "thead",
                  {},
                  h(
                    "tr",
                    {},
                    h("th", { scope: "col" }, "사양팩"),
                    targets.map((t) =>
                      h(
                        "th",
                        { scope: "col" },
                        SIM_LABEL[t.simulation]?.split(" · ")[1] ??
                          t.simulation,
                        h(
                          "div",
                          { class: "small muted" },
                          t.metric === "frame"
                            ? t.statement.split(" · ")[0]
                            : `≤ ${fmtS(t.limit)}`,
                        ),
                      ),
                    ),
                    h("th", { scope: "col" }, "종합"),
                  ),
                ),
                h(
                  "tbody",
                  {},
                  x.matrix.map((m) =>
                    h(
                      "tr",
                      { "data-pack": m.packId, "data-overall": m.overall },
                      h(
                        "th",
                        { scope: "row" },
                        m.tier,
                        h(
                          "div",
                          { class: "small muted" },
                          m.kind === "reference"
                            ? `실측 참조 기기 ${m.device}`
                            : "가상 사양팩",
                        ),
                      ),
                      m.cells.map((c) =>
                        h(
                          "td",
                          { "data-verdict": c.verdict },
                          h(
                            "span",
                            { class: `verdict v-${c.verdict}` },
                            VERDICT_TEXT[c.verdict],
                          ),
                          c.profile.value !== null
                            ? h(
                                "div",
                                { class: "small" },
                                fmtS(c.profile.value),
                                " ",
                                evTag(c.profile.class),
                              )
                            : null,
                        ),
                      ),
                      h("td", {}, OVERALL[m.overall]),
                    ),
                  ),
                ),
              ),
            ),
            x.candidates.length
              ? h(
                  "p",
                  { "data-section": "candidates" },
                  h(
                    "strong",
                    {},
                    "모든 목표를 검증된 근거로 충족한 참조 프로파일: ",
                  ),
                  x.candidates
                    .map((id) => ctx.packsById.get(id)?.tier ?? id)
                    .join(", "),
                  h(
                    "span",
                    { class: "small muted" },
                    " — 기준 기기의 실행 결과이며 제품 추천이 아닙니다.",
                  ),
                )
              : h(
                  "p",
                  { class: "notice", "data-section": "candidates" },
                  "모든 목표를 검증된 근거로 충족한 참조 프로파일이 없습니다.",
                ),
            x.gaps.length
              ? h(
                  "ul",
                  { class: "small", "data-section": "gaps" },
                  x.gaps.map((g) =>
                    h(
                      "li",
                      { "data-kind": g.kind },
                      `${SIM_LABEL[tById.get(g.targetId)?.simulation] ?? ""}: ${g.text}`,
                    ),
                  ),
                )
              : null,
            x.tradeoffs.length
              ? h(
                  "div",
                  { "data-section": "tradeoffs" },
                  h(
                    "p",
                    { class: "small" },
                    h("strong", {}, "작업별 상충 관계"),
                  ),
                  h(
                    "ul",
                    { class: "small" },
                    x.tradeoffs.map((t) =>
                      h(
                        "li",
                        {},
                        `${ctx.packsById.get(t.a).tier}은(는) ${t.aBetterOn.map((w) => SIM_LABEL[tById.get(w.targetId).simulation]).join(", ")}에서, ${ctx.packsById.get(t.b).tier}은(는) ${t.bBetterOn.map((w) => SIM_LABEL[tById.get(w.targetId).simulation]).join(", ")}에서 실측으로 더 빨랐습니다.`,
                      ),
                    ),
                  ),
                )
              : null,
          ),
          section(
            "5. 실제 근거가 확보된 하드웨어 요구조건",
            h(
              "p",
              { "data-section": "hardware", "data-status": x.hardware.status },
              x.hardware.statusText,
            ),
            x.hardware.requirements.length
              ? h(
                  "ul",
                  {},
                  x.hardware.requirements.map((r) =>
                    h("li", {}, r.statement, " ", evTag(r.class)),
                  ),
                )
              : null,
            x.hardware.referenceObservations.length
              ? h(
                  "details",
                  { class: "explain", open: true },
                  h(
                    "summary",
                    {},
                    "기준 기기에서의 관찰 (최소·권장 사양 아님)",
                  ),
                  h(
                    "ul",
                    { class: "small", "data-section": "observations" },
                    x.hardware.referenceObservations.map((o) =>
                      h(
                        "li",
                        { "data-verdict": o.verdict },
                        `${SIM_LABEL[tById.get(o.targetId)?.simulation] ?? ""} · ${o.text} `,
                        evTag(o.class),
                      ),
                    ),
                  ),
                  h(
                    "p",
                    { class: "small muted" },
                    x.hardware.referenceObservations[0].scopeNote,
                  ),
                )
              : null,
            x.hardware.sameDeviceContrasts.length
              ? h(
                  "ul",
                  { class: "small" },
                  x.hardware.sameDeviceContrasts.map((c) =>
                    h(
                      "li",
                      {},
                      c.text,
                      " ",
                      evTag(c.class),
                      h("div", { class: "muted" }, c.scopeNote),
                    ),
                  ),
                )
              : null,
          ),
          section(
            "6. 확인하지 못한 사양 항목",
            h(
              "ul",
              { "data-section": "undeterminable" },
              x.hardware.unverified.map((u) =>
                h(
                  "li",
                  {},
                  h("strong", {}, u.item),
                  " — ",
                  u.reason,
                  " ",
                  evTag("Unknown"),
                ),
              ),
            ),
          ),
          section(
            "7. 데이터 출처 및 적용 범위",
            h(
              "p",
              { class: "small mono", "data-section": "evidence" },
              evidence.length
                ? evidence.join(" · ")
                : "판정에 쓴 실측 근거 없음",
            ),
            h(
              "ul",
              { class: "small muted" },
              sims.map((sim) =>
                h(
                  "li",
                  {},
                  h("strong", {}, SIM_LABEL[sim]),
                  ": ",
                  SIMULATIONS[sim]?.evidenceSummary ?? "",
                  " 지원하지 않음: ",
                  (SIMULATIONS[sim]?.unsupported ?? []).join(", "),
                ),
              ),
            ),
            h(
              "p",
              { class: "small muted" },
              "출처 파일·SHA256·측정 조건은 Compare의 ‘출처’에서 확인할 수 있습니다. 예시 값은 근거로 쓰지 않습니다.",
            ),
          ),
        ),
      ),
      h("h2", { class: "section-title" }, "저장한 기준"),
      h(
        "div",
        { class: "spec-list" },
        [...ctx.state.specs].reverse().map((spec) => {
          const r = spec.result;
          const stale =
            spec.engine &&
            CURRENT_ENGINE[spec.simulation] &&
            spec.engine !== CURRENT_ENGINE[spec.simulation];
          return h(
            "article",
            { class: "spec", "data-spec": spec.id },
            h(
              "header",
              {},
              h("h3", {}, SIM_LABEL[spec.simulation]),
              h(
                "span",
                { class: "muted small" },
                new Date(spec.createdAt).toLocaleString("ko-KR"),
              ),
            ),
            stale
              ? h(
                  "p",
                  { class: "notice warn" },
                  `저장할 때의 엔진(${spec.engine})과 지금 엔진(${CURRENT_ENGINE[spec.simulation]})이 다릅니다. 위 명세서는 지금 엔진으로 다시 계산했습니다.`,
                )
              : null,
            h("p", {}, h("strong", {}, "기준: "), r.requirement.statement),
            h(
              "div",
              { class: "actions" },
              h(
                "button",
                {
                  type: "button",
                  class: "btn text danger",
                  onclick: () => {
                    confirmArchive({
                      title: "이 연구 체험 기록을 보관할까요?",
                      onConfirm: () => {
                        configurationState(ctx).archive.push({
                          id: crypto.randomUUID(),
                          kind: "research-spec",
                          archivedAt: new Date().toISOString(),
                          snapshot: structuredClone(spec),
                        });
                        ctx.state.specs = ctx.state.specs.filter(
                          (x) => x.id !== spec.id,
                        );
                        save();
                        dispatchEvent(new Event("hashchange"));
                      },
                    });
                  },
                },
                "삭제",
              ),
            ),
          );
        }),
      ),
    );
  }
  // The work card answers its own question: with no app chosen, choosing one is the main action here.
  const workName = h("p", { class: "records-work-name" });
  const fileNote = h("p", { class: "records-file-note" });
  const work = createWorkProfile(ctx, { onApply: () => drawWork() });
  function drawWork() {
    const p = selectionProfile(ctx);
    const chosen = Boolean(p.apps.length || p.otherApp);
    workName.textContent = profileLabel(ctx);
    fileNote.textContent =
      p.filesGb === null
        ? chosen
          ? "보관할 파일 용량 미입력"
          : "쓰는 app을 고르면 공식 최소·권장 메모리와 대조합니다"
        : `직접 입력한 파일 ${p.filesGb}GB`;
    work.button.className = `btn ${chosen ? "text" : "primary"} work-profile-button`;
  }
  root.append(
    h(
      "section",
      { class: "page records-page" },
      h(
        "header",
        { class: "records-heading" },
        h("h1", {}, "작업과 기준"),
        h(
          "p",
          { class: "lede" },
          "체험에서 정한 기준과 내 작업을 다시 확인합니다.",
        ),
      ),
      h(
        "div",
        { class: "records-overview" },
        h(
          "section",
          { class: "purchase-profile-record" },
          h("h2", {}, "내 작업"),
          workName,
          fileNote,
          h(
            "div",
            { class: "records-profile-actions" },
            work.button,
          ),
          h(
            "p",
            { class: "records-local-note" },
            "이 브라우저에 저장된 기록입니다.",
          ),
        ),
        personalSpecificationBlock(ctx),
      ),
      h(
        "div",
        { class: "svc-myspecs", "data-section": "demo1" },
        demoSummaryBlock(ctx, { currentPage: "my-specs" }),
      ),
      h(
        "details",
        { class: "tool-advanced research-goals" },
        h("summary", {}, "연구 시뮬레이션 기록"),
        h(
          "p",
          { class: "small muted" },
          "실측 기반 연구 기록입니다. 위의 가상 체험 기준과 별도로 보관됩니다.",
        ),
        body,
      ),
    ),
  );
  root.querySelector(".records-page").append(work.dialog);
  drawWork();
  draw();
}

function section(title, ...children) {
  return h("section", { class: "spec-sec" }, h("h3", {}, title), ...children);
}

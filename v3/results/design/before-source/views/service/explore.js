// Explore: read a spec sheet term → see the difference it makes → open the full experience.
// One part at a time; the right side is a live preview running the real engine.
import { EXPERIENCES } from "../../../engine/index.mjs";
import { h, evTag } from "../../ui.js";
import { EXP } from "./common.js";
import { PREVIEWS } from "./previews.js";

const TERMS = {
  cpu: {
    sheet: ["10코어 CPU", "성능 코어 · 효율 코어"],
    feel: "사진 보정, 영상 내보내기, 코드 빌드처럼 계산이 많은 작업이 끝나기까지 기다리는 시간.",
    not: "웹 서핑·문서 작업처럼 가벼운 일에서는 차이가 잘 느껴지지 않을 수 있습니다. 코어 수가 2배라고 모든 작업이 2배 빨라지지는 않습니다.",
    try: "같은 이미지를 1.0x · 1.5x · 2.0x 처리량에서 동시에 렌더링하고 완료 시간을 비교합니다.",
  },
  gpu: {
    sheet: ["8코어 GPU · 10코어 GPU", "주사율 (Hz)"],
    feel: "게임·3D·영상 편집 화면이 얼마나 부드럽게 움직이고, 조작이 화면에 얼마나 빨리 반영되는지.",
    not: "fps는 GPU만이 아니라 프로그램·설정·화면 해상도에 따라 달라집니다. 화면 주사율보다 높은 프레임은 볼 수 없습니다.",
    try: "같은 장면을 같은 입력으로 30 · 45 · 60 fps, 추가 지연 0 · 60 · 150 ms, 일정 · 불규칙 간격에서 비교합니다.",
  },
  memory: {
    sheet: ["16GB 통합 메모리", "24GB · 32GB로 구성 가능"],
    feel: "브라우저 탭, 메신저, 사진·영상 편집을 동시에 열어 둘 수 있는 여유.",
    not: "메모리가 크다고 프로그램 하나가 더 빨라지지는 않습니다. 부족할 때 얼마나 느려지는지는 운영체제와 작업에 따라 달라 이 체험에서 예측하지 않습니다.",
    try: "프로그램을 실행하고 작업 데이터를 열면서 같은 조합이 16GB · 24GB · 32GB에 들어가는지 봅니다.",
  },
  storage: {
    sheet: ["512GB SSD", "1TB · 2TB · 4TB로 구성 가능"],
    feel: "앱·사진·영상·게임을 얼마나 많이 보관할 수 있는지. 전송 속도는 별개로, 파일을 옮기는 시간을 정합니다.",
    not: "용량이 크다고 복사가 빨라지는 것은 아닙니다. 상자에 적힌 용량(10진)과 컴퓨터에 보이는 숫자, 시스템이 쓰는 공간은 다릅니다.",
    try: "같은 파일을 512GB · 1TB · 2TB에 넣어 보고, 같은 파일을 500 · 1,500 · 3,000 MB/s로 옮겨 봅니다.",
  },
};

export function renderExplore(root, ctx, [initial]) {
  let cur = EXPERIENCES.includes(initial) ? initial : "cpu";
  let destroy = null;
  const list = h("nav", { class: "ex-list", "aria-label": "사양 항목" });
  const detail = h("div", { class: "ex-detail", "aria-live": "polite" });

  function draw() {
    destroy?.();
    list.replaceChildren(
      ...EXPERIENCES.map((id) =>
        h(
          "button",
          { type: "button", class: `ex-item${id === cur ? " on" : ""}`, "aria-pressed": String(id === cur), "data-exp": id, onclick: () => ((cur = id), draw()) },
          h("span", { class: "ex-k" }, EXP[id].label),
          h("span", { class: "ex-t" }, EXP[id].title),
          h("span", { class: "ex-q small muted" }, EXP[id].q),
        ),
      ),
    );
    const t = TERMS[cur];
    const pv = h("div", { class: "ex-preview" });
    detail.replaceChildren(
      h("h2", {}, `${EXP[cur].label} · ${EXP[cur].title}`),
      h(
        "dl",
        { class: "ex-terms" },
        h("div", {}, h("dt", {}, "사양표에서 보는 말"), h("dd", {}, t.sheet.map((s) => h("span", { class: "chip" }, s)))),
        h("div", {}, h("dt", {}, "경험하게 되는 차이"), h("dd", {}, t.feel)),
        h("div", {}, h("dt", {}, "뜻하지 않는 것"), h("dd", {}, t.not)),
      ),
      pv,
      h("p", { class: "small muted" }, evTag("Illustrative"), " ", t.try),
      h("div", { class: "actions" }, h("a", { class: "btn primary", href: `#/studio/${cur}`, "data-action": "ex-open" }, `${EXP[cur].label} 체험 시작`), h("a", { class: "btn", href: "#/mac" }, "MacBook 구성에서 이 항목 보기")),
    );
    destroy = PREVIEWS[cur](pv, ctx);
  }

  root.append(
    h(
      "section",
      { class: "page svc-explore" },
      h("div", { class: "studio-head" }, h("h1", {}, "Explore · 사양표 읽기"), h("p", { class: "lede" }, "사양표의 네 가지 항목이 각각 어떤 차이를 만드는지, 짧게 움직여 보며 확인하세요.")),
      h("div", { class: "ex-wrap" }, list, detail),
      h(
        "p",
        { class: "small muted" },
        "실측 기록이 있는 연구용 시뮬레이션(실제 TypeScript 빌드, 자체 제작 타일 렌더, 프레임 체험)은 ",
        h("a", { href: "#/simulations" }, "연구 시뮬레이션·지원 범위"),
        "에 있습니다.",
      ),
    ),
  );
  draw();
  return () => destroy?.();
}

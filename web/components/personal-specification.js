import { h } from "../ui.js";
import { personalSpecification } from "../../engine/configuration/demand.mjs";
import { configurationState } from "./configuration-editor.js";
export function personalSpecificationBlock(ctx) {
  const state = configurationState(ctx),
    service = ctx.state.service,
    selection = { modelId: service.mac.modelId, picks: service.mac.picks };
  const spec = personalSpecification(ctx.svc, service, selection);
  // A goal of 0GB reads as an error; an unset goal says "없음" in the muted value style instead.
  const metric = (label, value, note, empty = false) =>
    h(
      "div",
      {},
      h("h3", {}, label),
      h("strong", { "data-empty": empty ? "true" : null }, value),
      h("p", {}, note),
    );
  const exampleReserve = ctx.svc.storage.systemReserveGb;
  // The experience criteria (time, motion, memory, storage) are listed once, in 체험에서 남긴 기준 below;
  // this card keeps the capacity goals the configuration is checked against.
  const capabilities = h(
    "details",
    { class: "s-my-specs__personal-scope" },
    h("summary", {}, "확인한 것과 아직 모르는 것"),
    h(
      "p",
      { class: "c-text--small c-text--muted muted" },
      "개인 성능 목표와 가상 용량 조건입니다. 실제 제품의 성능 판정이 아닙니다.",
    ),
    h(
      "dl",
      {},
      h(
        "div",
        {},
        h("dt", {}, "작업 수요"),
        h(
          "dd",
          {},
          "프로그램·파일·시스템 공간은 가상 예시 또는 직접 설정한 값입니다.",
        ),
      ),
      h(
        "div",
        {},
        h("dt", {}, "실측과 검증 모델"),
        h(
          "dd",
          {},
          "실제 노트북의 실행 성능은 미확인입니다. 기존 연구 기록의 측정과 모델 범위는 아래에서 별도로 확인합니다.",
        ),
      ),
      h(
        "div",
        {},
        h("dt", {}, "구매 판단"),
        h("dd", {}, "용량 조건을 충족해도 실제 구매 추천으로 바꾸지 않습니다."),
      ),
    ),
  );
  return h(
    "section",
    { class: "s-my-specs__personal-specification", "aria-label": "개인 작업과 성능 목표" },
    h("h2", {}, "체험 중인 작업량"),
    state.preferences.purpose
      ? h("p", { class: "s-my-specs__personal-purpose" }, state.preferences.purpose)
      : null,
    h(
      "div",
      { class: "s-my-specs__personal-capacity-goals" },
      metric(
        "작업 메모리",
        `${spec.capacity.memoryDemandGb}GB`,
        spec.capacity.memoryHeadroomGb > 0
          ? `남겨 둘 여유 목표 ${spec.capacity.memoryHeadroomGb}GB`
          : "남겨 둘 여유 목표 없음",
      ),
      metric(
        "내 파일",
        `${spec.capacity.filesGb}GB`,
        spec.capacity.reserveGb === null
          ? `시스템 ${exampleReserve}GB(예시)는 별도`
          : `시스템 ${spec.capacity.reserveGb}GB(직접 설정)는 별도`,
      ),
      metric(
        "저장 공간 여유",
        spec.capacity.storageHeadroomGb > 0 ? `${spec.capacity.storageHeadroomGb}GB` : "없음",
        "파일과 시스템 외에 남길 목표",
        !(spec.capacity.storageHeadroomGb > 0),
      ),
    ),
    h(
      "div",
      { class: "s-my-specs__personal-specification-footer" },
      h(
        "a",
        { class: "c-button c-button--text text", href: "#/studio/memory" },
        "메모리 체험 다시 열기",
      ),
      capabilities,
    ),
  );
}

import { h } from "../ui.js";
const TERMS = {
  cpu: {
    name: "처리 속도",
    benefit: "작업이 끝나는 속도",
    term: "CPU",
    definition:
      "계산과 작업 처리를 맡는 부분입니다. 코어는 일을 나누어 맡는 처리 단위입니다.",
    example: "10코어 CPU는 처리 단위가 10개라는 뜻입니다.",
    detail:
      "코어 수가 두 배여도 모든 작업이 두 배 빨라지지는 않습니다. 프로그램이 일을 나누는 방식과 코어 자체의 성능에 따라 다릅니다.",
  },
  gpu: {
    name: "화면 움직임",
    benefit: "화면이 움직이는 부드러움",
    term: "GPU",
    definition:
      "화면에 표시할 그래픽을 그리는 부분입니다. 게임, 3D 작업, 영상 효과 등에 쓰입니다.",
    example: "8코어 GPU는 그래픽 처리를 맡는 단위가 8개라는 뜻입니다.",
    detail:
      "GPU 코어 수와 화면에 표시되는 프레임 수는 같은 숫자가 아닙니다. 프로그램, 작업과 화면의 조건도 영향을 줍니다.",
  },
  memory: {
    name: "메모리",
    benefit: "여러 작업을 함께 쓰는 여유",
    term: "GB",
    definition:
      "프로그램과 열어 둔 작업이 사용하는 공간입니다. 여러 작업을 함께 열수록 더 많은 공간을 씁니다.",
    example: "16GB·24GB·32GB는 메모리의 용량입니다.",
    detail:
      "이 비교에서는 용량 안에 작업이 들어가는지 계산합니다. 용량 초과 때의 실제 지연이나 앱 실행 속도는 예측하지 않습니다.",
  },
  storage: {
    name: "저장 공간",
    benefit: "파일과 프로그램을 담는 공간",
    term: "SSD",
    definition:
      "앱, 사진, 영상과 파일을 보관하는 공간입니다. 전원을 꺼도 파일이 남습니다.",
    example: "512GB·1TB·2TB는 저장할 수 있는 용량입니다.",
    detail:
      "파일을 얼마나 담는지와 얼마나 빨리 옮기는지는 서로 다른 조건입니다. 용량을 늘렸다고 복사 속도가 자동으로 빨라지지는 않습니다.",
  },
};
export function specGuide(id, { inline = false } = {}) {
  const t = TERMS[id];
  return h(
    inline ? "section" : "details",
    { class: inline ? "c-experience-spec-guide" : "l-work-card-info l-work-card-guide" },
    h(inline ? "h3" : "summary", {}, "사양 설명"),
    h("p", {}, t.definition),
    h("p", { class: "c-text--small c-text--muted muted" }, t.example),
    inline ? h("p", {}, t.detail)
      : h("details", {}, h("summary", {}, "자세히"), h("p", {}, t.detail)),
  );
}

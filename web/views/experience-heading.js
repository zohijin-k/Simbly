import { h } from "../ui.js";

const HEADINGS = {
  memory: [
    "메모리",
    "앱을 더 열수록 메모리가 빠듯해지고, 부족하면 뒤에 둔 앱을 다시 불러오느라 느려집니다.",
  ],
  storage: [
    "저장 공간",
    "저장 공간이 크면 파일을 더 담을 수 있고, 파일을 옮기는 시간은 전송 속도에 따라 달라집니다.",
  ],
  cpu: [
    "CPU",
    "같은 사진 32장을 보정해 내보내도 CPU 처리 속도에 따라 기다리는 시간이 달라집니다.",
  ],
  gpu: [
    "GPU",
    "장면을 좌우로 움직여 얼마나 부드럽게 따라오는지, 얼마나 빨리 반응하는지, 중간에 끊기는지 비교해 보세요.",
  ],
};

export function experienceHeading(id) {
  const [title, description] = HEADINGS[id];
  return h(
    "header",
    { class: "l-studio-head c-experience-heading" },
    h("h1", { class: "c-experience-title" }, title),
    h("p", { class: "c-experience-description" }, description),
  );
}

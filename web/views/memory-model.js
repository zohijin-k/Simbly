import { memoryPresetSelection } from "../components/memory-presets.js";

export const FILE_NAMES = {
  tabs10: "브라우저 탭 10개",
  photos50: "고해상도 사진 50장",
  clip4k: "4K 영상 10분",
  bigproject: "대형 프로젝트",
};
export const NAMES = {
  browser: "웹 브라우저",
  messenger: "메신저",
  docs: "문서 작업",
  music: "음악",
  photo: "사진 편집",
  code: "코딩 도구",
  video: "영상 편집",
  game: "게임",
  vm: "가상 머신",
};
// Memory pressure, a virtual illustration: the share of the chosen capacity the example usage takes.
// When memory runs short a computer compresses memory and moves some of it to storage (swap); the
// pauses below only show that effect. They are not a measurement or prediction of any real delay.
export const PRESSURE = {
  fine: {
    label: "여유",
    delayMs: 0,
    caption: "가상 예시 · 여유가 있으면 뒤 창도 바로 앞으로 옵니다.",
  },
  tight: {
    label: "빠듯함",
    delayMs: 450,
    caption:
      "가상 예시 · 압축이 시작돼 창을 바꿀 때 잠깐 멈출 수 있습니다. 뒤 창을 눌러 보세요.",
  },
  short: {
    label: "부족",
    delayMs: 1100,
    caption:
      "가상 예시 · 일부를 저장 장치로 옮겨(스왑) 다시 불러옵니다. 뒤 창을 눌러 보세요.",
  },
};
export const pressureOf = (totalGb, capacityGb) => {
  const share = totalGb / capacityGb;
  return share > 1 ? "short" : share > 0.8 ? "tight" : "fine";
};
export function signature(ws) {
  const { ids, addedOpen, addedData } = memoryPresetSelection(ws);
  return JSON.stringify({
    open: [...ws.open].sort(),
    data: [...ws.data].sort(),
    overrides: Object.entries(ws.overrides ?? {}).sort(([a], [b]) =>
      a.localeCompare(b),
    ),
    presetIds: ids.sort(),
    addedOpen: addedOpen.sort(),
    addedData: addedData.sort(),
  });
}

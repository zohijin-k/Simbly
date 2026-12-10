// Educational role examples. These are not workload measurements or upgrade recommendations.
/** @param {string} publisher @param {string} url @param {string} section */
const source = (publisher, url, section) => ({
  publisher,
  url,
  section,
  checkedAt: "2026-12-07",
});
const chromeSource = source(
  "Google",
  "https://developer.chrome.com/docs/chromium/renderingng-architecture",
  "Main thread / GPU process / rendering pipeline",
);
const vsSource = source(
  "Microsoft",
  "https://code.visualstudio.com/docs/terminal/appearance#_gpu-acceleration",
  "GPU acceleration · terminal renderer",
);
const androidSource = source(
  "Google",
  "https://developer.android.com/studio/run/emulator-acceleration",
  "VM acceleration / graphics acceleration",
);
const adobeSource = source(
  "Adobe",
  "https://helpx.adobe.com/photoshop/desktop/get-started/settings-and-preferences/configure-photoshop-performance-preferences.html",
  "Multithreaded compositing / Use Graphics Processor",
);

/** @typedef {{id:string,label:string,app:string,scene:string,note:string,sources:ReturnType<typeof source>[]} & ({unsupported:true,cpu?:never,gpu?:never}|{unsupported?:false,cpu:{label:string,detail:string},gpu:{label:string,detail:string}})} ChipWork */
/** @type {Record<string,ChipWork>} */
export const CHIP_WORK = {
  chrome: {
    id: "chrome",
    label: "웹·문서",
    app: "Chrome",
    scene: "web",
    cpu: {
      label: "페이지 코드 실행",
      detail: "페이지의 코드와 입력 처리를 CPU가 실행합니다.",
    },
    gpu: {
      label: "페이지 화면 합성",
      detail: "GPU는 가속이 적용된 페이지 레이어를 화면으로 합성합니다.",
    },
    note: "웹페이지 종류와 가속 설정에 따라 분담이 달라집니다.",
    sources: [chromeSource],
  },
  vscode: {
    id: "vscode",
    label: "코딩",
    app: "Visual Studio Code",
    scene: "code",
    cpu: {
      label: "파일 선택 코드 실행",
      detail: "CPU는 예제 코드의 조건에 맞는 파일을 선택합니다.",
    },
    gpu: {
      label: "실행 결과 화면 표시",
      detail: "GPU 가속을 켠 터미널은 GPU로 글자를 화면에 그립니다.",
    },
    note: "GPU가 늘어도 모든 코드 실행이 빨라지는 것은 아닙니다.",
    sources: [
      source(
        "Microsoft",
        "https://code.visualstudio.com/docs/cpp/cpp-debug",
        "CPU registers / program execution",
      ),
      vsSource,
    ],
  },
  "android-emulator": {
    id: "android-emulator",
    label: "Android 개발",
    app: "Android Studio + 에뮬레이터",
    scene: "phone",
    cpu: {
      label: "가상 기기 실행",
      detail: "CPU는 가상 기기 안의 프로그램을 실행합니다.",
    },
    gpu: {
      label: "가상 폰 화면 그리기",
      detail: "하드웨어 그래픽 가속 시 GPU가 가상 폰 화면을 그립니다.",
    },
    note: "가상 기기 설정과 그래픽 가속 방식에 따라 달라집니다.",
    sources: [androidSource],
  },
  photoshop27: {
    id: "photoshop27",
    label: "사진 편집",
    app: "Photoshop",
    scene: "photo",
    cpu: {
      label: "보정값 계산",
      detail: "이 웹 예시에서는 CPU가 밝기·대비·색온도 보정값을 계산합니다.",
    },
    gpu: {
      label: "편집 화면 표시",
      detail: "GPU는 화면 다시 그리기와 지원되는 효과 처리를 돕습니다.",
    },
    note: "CPU와 GPU가 함께 쓰이며 기능별 분담은 다릅니다.",
    sources: [adobeSource],
  },
  valorant: {
    id: "valorant",
    label: "VALORANT",
    app: "VALORANT",
    scene: "unsupported",
    unsupported: true,
    note: "Apple Silicon MacBook은 공식 지원 실행 환경이 아닙니다.",
    sources: [
      source(
        "Riot Games",
        "https://support.riotgames.com/en-us/valorant/support-tools/minimum-recommended-pc-specs",
        "ARM not supported / Windows requirements",
      ),
    ],
  },
};

/** Keep unknown tools distinct from a documented personal task. Never persist examples. */
/** @param {Pick<import("./app-requirements.mjs").SelectionProfile,"apps"|"otherApp">} profile */
export function chipWorkChoices(profile) {
  const known = profile.apps.filter((id) => Object.hasOwn(CHIP_WORK, id));
  const unknown =
    profile.apps.some((id) => !Object.hasOwn(CHIP_WORK, id)) ||
    !!profile.otherApp.trim();
  const examples = [
    "android-emulator",
    "photoshop27",
    "vscode",
    "chrome",
  ].filter((id) => !known.includes(id));
  return {
    mode: known.length ? "personal" : "example",
    unknown,
    choices: [
      ...known.map((id) => ({ ...CHIP_WORK[id], example: false })),
      ...examples.map((id) => ({ ...CHIP_WORK[id], example: true })),
    ],
  };
}

/** @param {{cpu:number,gpu:number}} delta */
export function chipRoleFocus(delta, current = "cpu") {
  if (delta.cpu !== 0 && delta.gpu === 0) return "cpu";
  if (delta.gpu !== 0 && delta.cpu === 0) return "gpu";
  return current;
}

/** @param {{delta:{cpu:number,gpu:number},base:{cpu:number,gpu:number},selected:{cpu:number,gpu:number}}} chip @param {ChipWork} task */
export function chipRoleChange(chip, task) {
  if (task.unsupported)
    return "코어를 늘려도 실행 환경 차이는 해결되지 않습니다.";
  const cpu = chip.delta.cpu !== 0,
    gpu = chip.delta.gpu !== 0;
  if (gpu && !cpu)
    return `${task.gpu.label} 쪽 GPU ${chip.base.gpu}→${chip.selected.gpu}코어 · CPU 그대로`;
  if (cpu && !gpu)
    return `${task.cpu.label} 쪽 CPU ${chip.base.cpu}→${chip.selected.cpu}코어 · GPU 그대로`;
  if (cpu && gpu)
    return `CPU ${chip.base.cpu}→${chip.selected.cpu} · GPU ${chip.base.gpu}→${chip.selected.gpu}코어`;
  return "CPU·GPU 코어 구성은 기본과 같습니다.";
}

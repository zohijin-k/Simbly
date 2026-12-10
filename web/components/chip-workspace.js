import { h } from "../../ui.js";
import {
  selectExampleFiles,
  correctPhotoPixels,
} from "../../../engine/configuration/work-scene.mjs";
import { createWorkRenderer } from "./work-preview-renderer.js";

const PHOTO = new URL(
  "../../assets/work-scenes/mountain-lake.jpg",
  import.meta.url,
).href;
const role = (part, text) =>
  h(
    "span",
    { class: `work-role work-role-${part}` },
    h("strong", {}, part.toUpperCase()),
    ` · ${text}`,
  );

export function createTaskWorkspace(task, { announce, onActionChange }) {
  return task.scene === "photo"
    ? photoWorkspace(announce, onActionChange)
    : codeWorkspace(task, announce, onActionChange);
}

function codeWorkspace(task, announce, onActionChange) {
  const phone = task.scene === "phone",
    web = task.scene === "web";
  let disposed = false,
    last = selectExampleFiles(".jpg"),
    image = null;
  const renderer = createWorkRenderer(
    phone ? "사진 앨범 미리보기" : "실행 결과 미리보기",
  );
  const state = h("span", { class: "work-editor-state" }, "실행 완료");
  const extension = h("input", {
    class: "work-code-input",
    value: ".jpg",
    maxlength: 9,
    spellcheck: "false",
    "aria-label": web ? "파일 확장자 조건" : "코드에서 고를 파일 확장자",
    oninput: () => {
      state.textContent = "수정됨 · 실행하면 반영";
    },
  });
  const code = h(
    "pre",
    { class: "work-code" },
    h("span", { class: "code-comment" }, "// .jpg를 .png로 바꿔 보세요\n"),
    h("span", { class: "code-keyword" }, "const "),
    "files = [\n",
    '  "mountain.jpg", "poster.png",\n  "lake.jpg", "notes.txt"\n];\n',
    h("span", { class: "code-keyword" }, "const "),
    "photos = files.filter(\n  file => file.endsWith(",
    h("span", { class: "code-string" }, '"', extension, '"'),
    ")\n);\nconsole.log(photos);",
  );
  const cpu = role(
    "cpu",
    web ? "조건에 맞는 파일 선택" : "파일 선택 코드 실행",
  );
  const shortExtension = h("span", { class: "code-string" }, '".jpg"');
  const shortCode = h(
    "pre",
    { class: "work-short-code" },
    h("span", { class: "code-keyword" }, "const "),
    "photos = files.filter(\n  file => file.endsWith(",
    shortExtension,
    ")\n);\n\nconsole.log(photos);",
  );
  const codeDetails = h(
    "details",
    {
      class: "work-code-details",
      ontoggle: () => {
        element.dataset.advanced = String(codeDetails.open);
        onActionChange();
      },
    },
    h("summary", {}, web ? "필터 직접 바꾸기" : "전체 코드 보기"),
    web
      ? h("label", { class: "work-web-filter" }, "사진 형식", extension)
      : code,
  );
  const editor = h(
    "section",
    { class: "work-editor", "aria-label": "사진 목록 예제 코드 편집기" },
    h(
      "div",
      { class: "work-pane-head" },
      h(
        "strong",
        {},
        phone ? "GalleryScreen.js" : web ? "사진 형식" : "photos.js",
      ),
      state,
    ),
    shortCode,
    codeDetails,
    h("div", { class: "work-cpu-line" }, cpu),
  );
  const output = h("output", {
    class: "work-code-output sr",
    "aria-live": "polite",
  });
  const gpu = role(
    "gpu",
    phone ? "앨범 화면 그리기" : web ? "목록 화면 합성" : "실행 결과 화면 표시",
  );
  if (renderer.mode === "2d") gpu.append(" · 일반 미리보기");
  const preview = h(
    "section",
    {
      class: "work-run-preview",
      "aria-label": phone ? "가상 폰의 사진 앨범" : "실행 결과",
    },
    h(
      "div",
      { class: "work-pane-head" },
      h(
        "strong",
        {},
        phone ? "가상 폰 · 사진 앨범" : web ? "사진 보관함" : "터미널",
      ),
    ),
    h(
      "div",
      { class: phone ? "work-phone-screen" : "work-result-screen" },
      renderer.canvas,
    ),
    output,
    gpu,
  );
  const element = h(
    "div",
    {
      class: `work-app work-app-${phone ? "phone" : web ? "web" : "code"}`,
      "data-started": "false",
      "data-advanced": "false",
    },
    editor,
    preview,
  );
  function paint() {
    if (disposed) return;
    const source = document.createElement("canvas");
    source.width = phone ? 300 : web ? 600 : 360;
    source.height = phone ? 360 : web ? 240 : 160;
    const c = source.getContext("2d");
    c.fillStyle = phone || web ? "#f4f5f6" : "#171c24";
    c.fillRect(0, 0, source.width, source.height);
    if (phone || web) {
      c.fillStyle = "#192a2e";
      c.font = "600 22px system-ui";
      c.fillText("내 사진", 18, 34);
      last.files.forEach((file, i) => {
        const x = phone ? 18 + (i % 2) * 140 : 18 + i * 180,
          y = phone ? 54 + Math.floor(i / 2) * 150 : 54,
          w = phone ? 124 : 160;
        if (image && file.endsWith(".jpg"))
          c.drawImage(
            image,
            0,
            0,
            image.naturalWidth,
            image.naturalHeight,
            x,
            y,
            w,
            92,
          );
        else {
          c.fillStyle = file.endsWith(".png") ? "#087f83" : "#c8dedb";
          c.fillRect(x, y, w, 92);
          c.fillStyle = "#efffff";
          c.font = "600 20px system-ui";
          c.fillText(file.endsWith(".png") ? "TRAVEL" : "TEXT", x + 12, y + 44);
          c.fillRect(x + 12, y + 60, w - 24, 3);
        }
        c.fillStyle = "#243338";
        c.font = "14px system-ui";
        c.fillText(file, x, y + 115);
      });
      if (!last.files.length) {
        c.fillStyle = "#4b5c62";
        c.font = "18px system-ui";
        c.fillText("일치하는 사진이 없습니다.", 18, 90);
      }
    } else {
      c.fillStyle = "#82dcd2";
      c.font = "24px monospace";
      c.fillText("> console.log(photos)", 20, 32);
      c.fillStyle = "#eef1f4";
      c.font = "26px monospace";
      last.files.forEach((file, i) => c.fillText(`  ${file}`, 20, 64 + i * 30));
      if (!last.files.length) c.fillText("  []", 20, 64);
    }
    renderer.draw(source);
    renderer.canvas.setAttribute(
      "aria-label",
      `${phone ? "사진 앨범" : "실행 결과"}: ${last.files.join(", ") || "일치하는 파일 없음"}`,
    );
    output.textContent = `${last.files.length}개 선택 · ${last.files.join(" · ") || "일치하는 파일 없음"}`;
    element.dataset.result = last.files.join(",");
    element.dataset.renderer = renderer.mode;
  }
  function run() {
    if (!codeDetails.open)
      extension.value = last.extension === ".png" ? ".jpg" : ".png";
    const result = selectExampleFiles(extension.value);
    if (result.error) {
      state.textContent = result.error;
      extension.setAttribute("aria-invalid", "true");
      announce(result.error);
      return;
    }
    extension.removeAttribute("aria-invalid");
    extension.value = result.extension;
    last = result;
    state.textContent = "실행 완료";
    element.dataset.started = "true";
    shortExtension.textContent = `"${last.extension}"`;
    paint();
    onActionChange();
    announce(
      last.files.length
        ? `${last.extension} 조건에 맞는 파일 ${last.files.length}개를 골라 화면에 표시합니다.`
        : `${last.extension} 조건에 맞는 파일이 없습니다.`,
    );
  }
  extension.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      run();
    }
  });
  paint();
  if (phone || web) {
    image = new Image();
    image.onload = paint;
    image.src = PHOTO;
  }
  return {
    element,
    run,
    get action() {
      return codeDetails.open
        ? web
          ? "필터 적용"
          : "코드 실행"
        : last.extension === ".png"
          ? "풍경 사진으로 바꾸기"
          : "포스터만 골라보기";
    },
    destroy() {
      disposed = true;
      if (image) image.onload = null;
      renderer.destroy();
    },
  };
}

function photoWorkspace(announce, onActionChange) {
  let disposed = false,
    original = null,
    corrected = null,
    showOriginal = false,
    zoom = 1,
    started = false;
  const settings = { brightness: 0, contrast: 0, warmth: 0 },
    sliders = new Map();
  const renderer = createWorkRenderer(
    "밝기·대비·색온도를 조절하는 풍경 사진 미리보기",
  );
  const photoState = h(
    "span",
    { class: "work-photo-state", role: "status" },
    "사진 불러오는 중",
  );
  const originalButton = h(
    "button",
    {
      type: "button",
      class: "work-subtle-button",
      "aria-pressed": "false",
      onclick: () => {
        showOriginal = !showOriginal;
        draw();
      },
    },
    "원본 보기",
  );
  const zoomButton = h(
    "button",
    {
      type: "button",
      class: "work-subtle-button",
      "aria-pressed": "false",
      onclick: () => {
        zoom = zoom === 1 ? 1.5 : 1;
        draw();
      },
    },
    "확대",
  );
  const photo = h(
    "section",
    { class: "work-photo-preview", "aria-label": "사진 보정 미리보기" },
    h(
      "div",
      { class: "work-pane-head" },
      h("strong", {}, "mountain.jpg"),
      h("div", {}, originalButton, zoomButton),
    ),
    h("div", { class: "work-photo-canvas" }, renderer.canvas),
    h(
      "div",
      { class: "work-photo-footer" },
      h(
        "span",
        { class: "work-role work-role-summary" },
        h("strong", {}, "CPU"),
        " 보정 계산 · ",
        h("strong", {}, "GPU"),
        " 사진 표시",
      ),
      photoState,
    ),
  );
  const controls = h(
    "section",
    { class: "work-photo-controls", "aria-label": "사진 보정값" },
    h("div", { class: "work-pane-head" }, h("strong", {}, "사진 보정")),
    role("cpu", "보정값 계산"),
  );
  for (const [id, label] of [
    ["brightness", "밝기"],
    ["contrast", "대비"],
    ["warmth", "색온도"],
  ]) {
    const value = h("output", {}, "0"),
      input = h("input", {
        type: "range",
        min: -40,
        max: 40,
        step: 1,
        value: 0,
        "aria-label": `사진 ${label}`,
        oninput: () => {
          settings[id] = Number(input.value);
          value.textContent = `${settings[id] > 0 ? "+" : ""}${settings[id]}`;
          showOriginal = false;
          apply();
        },
      });
    sliders.set(id, { input, value });
    controls.append(
      h(
        "label",
        { class: "work-photo-slider" },
        h("span", {}, label, value),
        input,
      ),
    );
  }
  const reset = h(
    "button",
    {
      class: "work-subtle-button",
      type: "button",
      onclick: () => {
        Object.keys(settings).forEach((k) => (settings[k] = 0));
        showOriginal = false;
        zoom = 1;
        sync();
        apply();
      },
    },
    "보정 초기화",
  );
  controls.append(reset);
  const adjustmentDetails = h(
    "details",
    {
      class: "work-photo-details",
      ontoggle: () => {
        element.dataset.advanced = String(adjustmentDetails.open);
      },
    },
    h("summary", {}, "직접 조절하기"),
    controls,
  );
  const element = h(
    "div",
    {
      class: "work-app work-app-photo",
      "data-started": "false",
      "data-advanced": "false",
    },
    photo,
    adjustmentDetails,
  );
  function sync() {
    for (const [k, { input, value }] of sliders) {
      input.value = String(settings[k]);
      value.textContent = `${settings[k] > 0 ? "+" : ""}${settings[k]}`;
    }
  }
  function apply() {
    if (!original || disposed) return;
    corrected = new ImageData(
      correctPhotoPixels(original.data, settings),
      original.width,
      original.height,
    );
    draw();
  }
  function draw() {
    if (!original || disposed) return;
    const source = document.createElement("canvas");
    source.width = original.width;
    source.height = original.height;
    source
      .getContext("2d")
      .putImageData(showOriginal ? original : corrected, 0, 0);
    renderer.draw(source, zoom);
    originalButton.textContent = showOriginal ? "보정본 보기" : "원본 보기";
    originalButton.setAttribute("aria-pressed", String(showOriginal));
    zoomButton.textContent = zoom === 1 ? "확대" : "전체 보기";
    zoomButton.setAttribute("aria-pressed", String(zoom !== 1));
    const changed = Object.values(settings).some((v) => v !== 0);
    photoState.textContent = `${showOriginal || !changed ? "원본" : "보정본"} · ${zoom === 1 ? "전체" : "확대"}${renderer.mode === "2d" ? " · 일반 미리보기" : ""}`;
    renderer.canvas.setAttribute(
      "aria-label",
      showOriginal
        ? `보정 전 원본 사진. ${zoom === 1 ? "전체" : "확대"} 보기`
        : `보정 사진. 밝기 ${settings.brightness}, 대비 ${settings.contrast}, 색온도 ${settings.warmth}. ${zoom === 1 ? "전체" : "확대"} 보기`,
    );
    element.dataset.adjustments = JSON.stringify(settings);
    element.dataset.original = String(showOriginal);
    element.dataset.zoom = String(zoom);
    element.dataset.renderer = renderer.mode;
    element.dataset.started = String(started);
    onActionChange();
  }
  const image = new Image();
  image.onload = () => {
    if (disposed) return;
    const source = document.createElement("canvas");
    source.width = 640;
    source.height = 360;
    const c = source.getContext("2d");
    c.drawImage(image, 0, 0, 640, 360);
    original = c.getImageData(0, 0, 640, 360);
    apply();
  };
  image.onerror = () => {
    if (!disposed)
      photoState.textContent = "사진을 불러오지 못했습니다. 새로고침해 주세요.";
  };
  image.src = PHOTO;
  function run() {
    if (!original) {
      announce("사진을 불러온 뒤 보정할 수 있습니다.");
      return;
    }
    if (!started || !Object.values(settings).some((v) => v !== 0)) {
      started = true;
      Object.assign(settings, { brightness: 22, contrast: 12, warmth: 16 });
      showOriginal = false;
      sync();
      apply();
      announce(
        "밝기·대비·색온도 조정이 보정본에 반영됐습니다.",
      );
    } else {
      showOriginal = !showOriginal;
      draw();
      announce(showOriginal ? "보정 전 원본입니다." : "보정된 사진입니다.");
    }
  }
  return {
    element,
    run,
    get action() {
      return !started || !Object.values(settings).some((v) => v !== 0)
        ? "사진 보정해 보기"
        : showOriginal
          ? "보정본 다시 보기"
          : "원본과 비교하기";
    },
    destroy() {
      disposed = true;
      image.onload = null;
      image.onerror = null;
      renderer.destroy();
    },
  };
}

import { h } from "../ui.js";
// Original, illustrative app surfaces. No user documents, game assets or real app performance.
const block = (className, ...children) =>
  h("div", { class: className }, ...children);
const text = (className, value) => h("span", { class: className }, value);
const landscape = () =>
  block(
    "s-memory__preview-landscape",
    block("s-memory__preview-sun"),
    block("s-memory__preview-mountain mountain-back"),
    block("s-memory__preview-mountain s-memory__mountain-front"),
  );
export function workWindowContent(id) {
  const body = block(`c-workspace__window-content c-app-surface s-memory__app-surface-${id}`);
  body.setAttribute("aria-hidden", "true");
  if (id === "code") {
    const lines = [
      ["const", " workspace = createWorkspace();"],
      ["const", ' apps = ["editor", "browser"];'],
      ["", ""],
      ["function", " renderWorkspace() {"],
      ["  return", " workspace.open(apps);"],
      ["", "}"],
    ];
    body.append(
      block(
        "s-memory__code-sidebar",
        text("s-memory__code-folder", "src"),
        text("code-file", "workspace.js"),
        text("code-file", "styles.css"),
        text("code-file", "index.html"),
      ),
      block(
        "s-memory__code-editor",
        block("s-memory__code-tab", text("s-memory__code-dot", "JS"), "workspace.js"),
        ...lines.map(([token, value], i) =>
          block(
            "s-memory__code-line",
            text("s-memory__code-number", String(i + 1)),
            text("s-memory__code-keyword", token),
            text("s-memory__code-value", value),
          ),
        ),
        block("s-memory__code-terminal", "› Watching for changes…"),
      ),
    );
  } else if (id === "game") {
    body.append(
      block("s-memory__game-sky"),
      block("s-memory__game-moon"),
      block("s-memory__game-ridge ridge-back"),
      block("s-memory__game-ridge s-memory__ridge-front"),
      block("s-memory__game-hud", text("s-memory__game-hearts", "♥ ♥ ♥"), text("s-memory__game-level", "01")),
      block("s-memory__game-platform s-memory__platform-one"),
      block("s-memory__game-platform s-memory__platform-two"),
      block("s-memory__game-platform s-memory__platform-three"),
      block("s-memory__game-character", block("s-memory__game-face")),
      block("s-memory__game-coin s-memory__coin-one"),
      block("s-memory__game-coin s-memory__coin-two"),
      block("s-memory__game-ground"),
    );
  } else if (id === "video") {
    body.append(
      block(
        "s-memory__video-tools",
        text("s-memory__video-project", "PROJECT"),
        text("s-memory__video-file", "여행 영상"),
      ),
      block("s-memory__video-viewer", landscape(), text("s-memory__video-timecode", "00:12:08")),
      block(
        "s-memory__video-timeline",
        block(
          "s-memory__timeline-ruler",
          text("", "00:00"),
          text("", "00:10"),
          text("", "00:20"),
        ),
        block(
          "s-memory__video-track",
          block("s-memory__video-clip clip-one"),
          block("s-memory__video-clip s-memory__clip-two"),
          block("s-memory__video-clip s-memory__clip-three"),
        ),
        block("s-memory__audio-track"),
        block("s-memory__video-playhead"),
      ),
    );
  } else if (id === "photo") {
    body.append(
      block("s-memory__photo-tools", text("", "↖"), text("", "▧"), text("", "◐")),
      block("s-memory__photo-canvas", landscape(), block("s-memory__photo-crop")),
      block(
        "s-memory__photo-adjustments",
        text("", "빛"),
        block("s-memory__photo-slider"),
        text("", "색상"),
        block("s-memory__photo-slider"),
        text("", "선명도"),
        block("s-memory__photo-slider"),
      ),
    );
  } else if (id === "browser") {
    body.append(
      block(
        "s-memory__browser-toolbar",
        text("browser-nav", "‹  ›"),
        text("s-memory__browser-address", "오늘의 발견"),
      ),
      block(
        "s-memory__browser-page",
        block(
          "s-memory__browser-hero",
          landscape(),
          block(
            "s-memory__browser-article",
            text("s-memory__browser-kicker", "WEEKEND"),
            h("strong", {}, "조금 다른 주말"),
          ),
        ),
        block(
          "s-memory__browser-tiles",
          text("", "산책"),
          text("", "전시"),
          text("", "새로운 장소"),
        ),
      ),
    );
  } else if (id === "messenger") {
    body.append(
      block(
        "c-message-sidebar",
        block("c-message-avatar"),
        block("c-message-avatar"),
        block("c-message-avatar"),
      ),
      block(
        "c-message-thread",
        block("c-message-bubble", "초안 확인"),
        block("c-message-bubble c-mine", "수정 사항 2개"),
        block("c-message-bubble", "함께 작업 중"),
        block("c-message-input", text("", "메시지"), text("", "↑")),
      ),
    );
  } else if (id === "docs") {
    body.append(
      block("s-memory__document-toolbar", "본문   ·   서식   ·   정렬"),
      block(
        "s-memory__document-paper",
        h("strong", {}, "프로젝트 제안"),
        text("s-memory__document-subtitle", "함께 만드는 다음 계획"),
        block("s-memory__document-rule"),
        block("s-memory__document-paragraph"),
        block("s-memory__document-paragraph c-short"),
        block(
          "s-memory__document-chart",
          block("c-chart-bar"),
          block("c-chart-bar"),
          block("c-chart-bar"),
        ),
      ),
    );
  } else if (id === "music") {
    body.append(
      block(
        "s-memory__music-cover",
        block("s-memory__music-orbit"),
        block("s-memory__music-orbit c-second"),
        text("s-memory__music-cover-title", "FOCUS"),
      ),
      block(
        "s-memory__music-player",
        text("s-memory__music-track", "Focus mix"),
        text("s-memory__music-artist", "작업에 집중하는 시간"),
        block("s-memory__music-progress"),
        text("s-memory__music-controls", "‹    Ⅱ    ›"),
      ),
    );
  } else if (id === "vm") {
    body.append(
      block(
        "c-vm-desktop",
        block("c-vm-grid", ...Array.from({ length: 4 }, () => block("c-vm-tile"))),
        block(
          "c-vm-console",
          block("c-vm-title", "Virtual workspace"),
          text("c-vm-prompt", "guest@workspace:~$"),
          text("vm-command", "_"),
        ),
      ),
      block(
        "c-vm-dock",
        block("c-vm-dock-icon"),
        block("c-vm-dock-icon"),
        block("c-vm-dock-icon"),
      ),
    );
  }
  return body;
}

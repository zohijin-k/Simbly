import { h } from "../../ui.js";
// Original, illustrative app surfaces. No user documents, game assets or real app performance.
const block = (className, ...children) =>
  h("div", { class: className }, ...children);
const text = (className, value) => h("span", { class: className }, value);
const landscape = () =>
  block(
    "preview-landscape",
    block("preview-sun"),
    block("preview-mountain mountain-back"),
    block("preview-mountain mountain-front"),
  );
export function workWindowContent(id) {
  const body = block(`workspace-window-content app-surface app-surface-${id}`);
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
        "code-sidebar",
        text("code-folder", "src"),
        text("code-file", "workspace.js"),
        text("code-file", "styles.css"),
        text("code-file", "index.html"),
      ),
      block(
        "code-editor",
        block("code-tab", text("code-dot", "JS"), "workspace.js"),
        ...lines.map(([token, value], i) =>
          block(
            "code-line",
            text("code-number", String(i + 1)),
            text("code-keyword", token),
            text("code-value", value),
          ),
        ),
        block("code-terminal", "› Watching for changes…"),
      ),
    );
  } else if (id === "game") {
    body.append(
      block("game-sky"),
      block("game-moon"),
      block("game-ridge ridge-back"),
      block("game-ridge ridge-front"),
      block("game-hud", text("game-hearts", "♥ ♥ ♥"), text("game-level", "01")),
      block("game-platform platform-one"),
      block("game-platform platform-two"),
      block("game-platform platform-three"),
      block("game-character", block("game-face")),
      block("game-coin coin-one"),
      block("game-coin coin-two"),
      block("game-ground"),
    );
  } else if (id === "video") {
    body.append(
      block(
        "video-tools",
        text("video-project", "PROJECT"),
        text("video-file", "여행 영상"),
      ),
      block("video-viewer", landscape(), text("video-timecode", "00:12:08")),
      block(
        "video-timeline",
        block(
          "timeline-ruler",
          text("", "00:00"),
          text("", "00:10"),
          text("", "00:20"),
        ),
        block(
          "video-track",
          block("video-clip clip-one"),
          block("video-clip clip-two"),
          block("video-clip clip-three"),
        ),
        block("audio-track"),
        block("video-playhead"),
      ),
    );
  } else if (id === "photo") {
    body.append(
      block("photo-tools", text("", "↖"), text("", "▧"), text("", "◐")),
      block("photo-canvas", landscape(), block("photo-crop")),
      block(
        "photo-adjustments",
        text("", "빛"),
        block("photo-slider"),
        text("", "색상"),
        block("photo-slider"),
        text("", "선명도"),
        block("photo-slider"),
      ),
    );
  } else if (id === "browser") {
    body.append(
      block(
        "browser-toolbar",
        text("browser-nav", "‹  ›"),
        text("browser-address", "오늘의 발견"),
      ),
      block(
        "browser-page",
        block(
          "browser-hero",
          landscape(),
          block(
            "browser-article",
            text("browser-kicker", "WEEKEND"),
            h("strong", {}, "조금 다른 주말"),
          ),
        ),
        block(
          "browser-tiles",
          text("", "산책"),
          text("", "전시"),
          text("", "새로운 장소"),
        ),
      ),
    );
  } else if (id === "messenger") {
    body.append(
      block(
        "message-sidebar",
        block("message-avatar"),
        block("message-avatar"),
        block("message-avatar"),
      ),
      block(
        "message-thread",
        block("message-bubble", "초안 확인"),
        block("message-bubble mine", "수정 사항 2개"),
        block("message-bubble", "함께 작업 중"),
        block("message-input", text("", "메시지"), text("", "↑")),
      ),
    );
  } else if (id === "docs") {
    body.append(
      block("document-toolbar", "본문   ·   서식   ·   정렬"),
      block(
        "document-paper",
        h("strong", {}, "프로젝트 제안"),
        text("document-subtitle", "함께 만드는 다음 계획"),
        block("document-rule"),
        block("document-paragraph"),
        block("document-paragraph short"),
        block(
          "document-chart",
          block("chart-bar"),
          block("chart-bar"),
          block("chart-bar"),
        ),
      ),
    );
  } else if (id === "music") {
    body.append(
      block(
        "music-cover",
        block("music-orbit"),
        block("music-orbit second"),
        text("music-cover-title", "FOCUS"),
      ),
      block(
        "music-player",
        text("music-track", "Focus mix"),
        text("music-artist", "작업에 집중하는 시간"),
        block("music-progress"),
        text("music-controls", "‹    Ⅱ    ›"),
      ),
    );
  } else if (id === "vm") {
    body.append(
      block(
        "vm-desktop",
        block("vm-grid", ...Array.from({ length: 4 }, () => block("vm-tile"))),
        block(
          "vm-console",
          block("vm-title", "Virtual workspace"),
          text("vm-prompt", "guest@workspace:~$"),
          text("vm-command", "_"),
        ),
      ),
      block(
        "vm-dock",
        block("vm-dock-icon"),
        block("vm-dock-icon"),
        block("vm-dock-icon"),
      ),
    );
  }
  return body;
}

// The first page loads only the four experiences, 작업과 기준 and their data. Research screens, the evidence
// registry, the research styles (css/research.css) and the usability pilot load when they are opened (see
// RESEARCH_VIEWS, loadResearch and loadResearchStyles below).
import {
  EXPERIENCE_ENGINE_VERSION,
  SIM_ENGINE_VERSION,
  FRAME_ENGINE_VERSION,
  SERVICE_ENGINE_VERSION,
  EXPERIENCES,
  loadServiceConfig,
} from "../engine/experience.mjs";
import { validateAppRequirements } from "../engine/configuration/app-requirements.mjs";
import { h, enhanceRadioGroups, download } from "./ui.js";
import { observeKoreanTypography } from "./typography.js";
import {
  state,
  save,
  prepareServiceState,
  storeStatus,
  preview,
  recoveryBytes,
} from "./store/index.js";
import { PREVIEW_RECORDS } from "./store/preview-records.js";
import { renderMySpecs } from "./views/my-specs.js?v=20261209-lazy";
import { renderServiceStarter } from "./views/starter.js?v=20261209-lazy";
import { renderServiceStudio } from "./views/studio.js?v=20261209-lazy";
import { renderServiceCompare } from "./views/compare.js";
import { hasLegacyRecords, legacyLoader, ensureMacModel } from "./store/legacy-records.js";

/** Research screens: [module, export], imported on first visit. */
const RESEARCH_VIEWS = {
  lab: ["../research/web/views/starter.js", "renderStarter"],
  simulations: ["../research/web/views/simulations.js", "renderSimulations"],
  packs: ["../research/web/views/packs.js", "renderPacks"],
  studio: ["../research/web/views/studio.js", "renderStudio"],
  compare: ["../research/web/views/compare.js", "renderCompare"],
  study: ["../research/web/views/study.js", "renderStudy"],
  usability: ["../research/web/views/usability.js", "renderUsability"],
};

const app = document.getElementById("app");
observeKoreanTypography(document.body);
let cleanup = null;

const getJson = (u) => fetch(new URL(u, import.meta.url)).then((r) => r.json());

async function loadData() {
  // MacBook 목록·옵션은 예전 기록이 있을 때만 불러온다(legacy-records.js).
  const [validation, svcDoc, requirementsDoc] = await Promise.all(
    [
      "../data/validation-status.json",
      "../data/service/demo1.json",
      "../data/service/app-requirements.json",
    ].map(getJson),
  );
  return {
    validation: validation.elements,
    svc: loadServiceConfig(svcDoc),
    appRequirements: validateAppRequirements(requirementsDoc),
  };
}

/** Evidence registry, spec packs and the research engines, loaded once for the research screens and records. */
function researchLoader(ctx) {
  let pending = null;
  return () =>
    (pending ??= (async () => {
      const [engine, reg, packs, traitDoc, scopes] = await Promise.all([
        import("../research/engine/index.mjs"),
        getJson("../research/data/evidence/registry.json"),
        getJson("../research/data/spec-packs.json"),
        getJson("../research/data/pack-traits.json"),
        getJson("../research/data/support-scopes.json"),
        ensureMacModel(ctx), // 연구 화면은 MacBook 목록(ctx.macCatalog)도 쓴다
      ]);
      const registry = engine.createRegistry(reg);
      const packList = engine.loadPacks(packs, registry);
      engine.applyValidation(ctx.validation);
      Object.assign(ctx, {
        registry,
        packs: packList,
        packsById: new Map(packList.map((p) => [p.id, p])),
        excluded: engine.excludedPacks(packs, registry),
        packNotice: packs.notice,
        packVersion: packs.version,
        traitDoc,
        scopes,
      });
      return engine;
    })().catch((e) => {
      pending = null;
      throw e;
    }));
}

/** Styles only the research screens use: linked when one of them first opens, after the service stylesheets. */
let researchStyles = null;
function loadResearchStyles() {
  return (researchStyles ??= new Promise((resolve, reject) => {
    const link = Object.assign(document.createElement("link"), {
      rel: "stylesheet",
      href: "/research/web/css/research.css?v=20261210",
    });
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      researchStyles = null;
      reject(new Error("연구 화면 스타일을 불러오지 못했습니다"));
    };
    document.head.append(link);
  }));
}

/** The usability pilot bar follows an active session across pages; it loads only when one can be running. */
function pilotLoader(ctx) {
  let pending = null;
  return () =>
    (pending ??= import("../research/web/components/pilot-store.js")
      .then((m) => m.installPilotBar(ctx))
      .catch((e) => {
        pending = null;
        throw e;
      }));
}

function pilotActive() {
  const prefix =
    new URLSearchParams(location.search).get("qaStore") === "isolated"
      ? "simbly.qa."
      : "simbly.";
  try {
    const raw = localStorage.getItem(prefix + "usability-pilot.1");
    if (!raw) return false;
    return JSON.parse(raw)?.active != null;
  } catch {
    return true; // unreadable: let the pilot store run its own recovery
  }
}

function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const dark = t
    ? t === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  const button = document.getElementById("theme");
  button.setAttribute("aria-pressed", String(dark));
  button.setAttribute(
    "aria-label",
    dark ? "라이트 모드로 전환" : "다크 모드로 전환",
  );
}

function initTheme() {
  let t = null;
  try {
    t = localStorage.getItem("simbly.v3.theme");
  } catch {
    /* ignore */
  }
  applyTheme(t);
  document.getElementById("theme").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem("simbly.v3.theme", next);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event("simbly:theme"));
  });
}

let routeToken = 0;
async function route(ctx) {
  const token = ++routeToken;
  const [path, ...rest] = (location.hash.replace(/^#\/?/, "") || "").split("/");
  if (path === "explore") {
    location.replace(
      `#/studio/${EXPERIENCES.includes(rest[0]) ? rest[0] : "cpu"}`,
    );
    return;
  }
  // MacBook 구성·비교 화면은 서비스에서 뺐다. 예전 링크와 저장된 "다시 열기"는 사양 체험으로 보낸다.
  // (화면 코드와 저장된 구성 기록은 그대로 남겨 둔다.)
  if (path === "mac" || path === "decision") {
    location.replace("#/studio/memory");
    return;
  }
  const service = (sub) => !sub || EXPERIENCES.includes(sub);
  const research =
    path in RESEARCH_VIEWS &&
    !((path === "studio" || path === "compare") && service(rest[0]))
      ? RESEARCH_VIEWS[path]
      : null;
  // The fragment is client-side only: direct old URLs and in-page navigation
  // cross the two entry pages while keeping the query and exact fragment.
  const atResearch = location.pathname.startsWith("/research/");
  if (Boolean(research) !== atResearch) {
    location.replace((research ? "/research/index.html" : "/web/") + location.search + location.hash);
    return false;
  }
  let researchView = null;
  if (research) {
    try {
      const [mod] = await Promise.all([
        import(research[0]),
        ctx.loadResearch(),
        loadResearchStyles(),
        path === "usability" ? ctx.loadPilot() : null,
      ]);
      researchView = mod[research[1]];
    } catch (e) {
      if (token !== routeToken) return;
      cleanup?.();
      cleanup = null;
      // A failed module import stays failed until the page reloads, so the retry reloads the page.
      app.replaceChildren(
        h(
          "section",
          { class: "page" },
          h("h1", {}, "화면을 불러오지 못했습니다"),
          h("p", {}, "네트워크 연결을 확인한 뒤 다시 시도해 주세요."),
          h("p", { class: "error small" }, String(e.message ?? e)),
          h("button", { type: "button", class: "btn primary", onclick: () => location.reload() }, "다시 시도"),
        ),
      );
      console.error(e);
      return;
    }
    if (token !== routeToken) return;
  }
  cleanup?.();
  cleanup = null;
  app.replaceChildren();
  document
    .querySelectorAll("[data-nav]")
    .forEach((a) => a.removeAttribute("aria-current"));
  const nav = {
    "": "studio",
    lab: "starter",
    explore: "studio",
    simulations: "explore",
    packs: "studio",
    studio: "studio",
    compare: "studio",
    "my-specs": "my-specs",
    study: null,
    usability: null,
  }[path];
  if (nav)
    document
      .querySelector(`[data-nav="${nav}"]`)
      ?.setAttribute("aria-current", "page");
  // Service Phase 1: Starter / Explore / Studio / Compare / MacBook guide. Research screens stay reachable:
  // the earlier Starter at #/lab, research studios and compares at #/studio/<simulation> and #/compare/<simulation>.
  const views = {
    "": renderServiceStarter,
    studio: renderServiceStudio,
    compare: renderServiceCompare,
    "my-specs": renderMySpecs,
  };
  const view = researchView ?? views[path];
  if (!view) {
    app.append(
      h(
        "section",
        { class: "page" },
        h("h1", {}, "페이지를 찾을 수 없습니다"),
        h("p", {}, "주소가 바뀌었거나 없는 화면입니다. 사양 체험이나 작업과 기준에서 이어서 보세요."),
        h(
          "div",
          { class: "actions" },
          h("a", { class: "btn primary", href: "#/studio/memory" }, "사양 체험"),
          h("a", { class: "btn", href: "#/my-specs" }, "작업과 기준"),
        ),
      ),
    );
    document.title = "페이지를 찾을 수 없음 · Simbly";
    return;
  }
  cleanup = view(app, ctx, rest) ?? null;
  // Dynamic result tables retain their column headers on mobile and scroll within a named region.
  const adaptTables = () => {
    enhanceRadioGroups(app);
    app.querySelectorAll(".svc-table").forEach((table) => {
      if (table.parentElement.classList.contains("table-scroll")) return;
      const wrap = h("div", {
        class: "table-scroll",
        tabindex: 0,
        role: "region",
        "aria-label": "비교 결과 표 · 좁은 화면에서는 좌우로 스크롤하세요",
      });
      table.before(wrap);
      wrap.append(table);
    });
  };
  adaptTables();
  const observer = new MutationObserver(adaptTables);
  observer.observe(app, { childList: true, subtree: true });
  const dispose = cleanup;
  cleanup = () => {
    observer.disconnect();
    dispose?.();
  };
  document.title = `${{ "": "노트북 사양 체험", lab: "연구 시작", explore: "사양 이해", mac: "MacBook 구성하기", simulations: "연구 시뮬레이션", packs: "사양팩", studio: `${{ memory: "메모리", cpu: "CPU", gpu: "GPU", storage: "저장 공간" }[rest[0]] ?? "사양"} 체험`, compare: "상세 비교", "my-specs": "작업과 기준", study: "검증 실험 환경", decision: "모델과 예산 비교", usability: "사용성 점검" }[path]} · Simbly`;
  if (path && path !== "lab") app.focus({ preventScroll: true }); // both Starters keep the skip link as the first Tab stop
  window.scrollTo(0, 0);
  save();
}

initTheme();
try {
  const ctx = await loadData();
  ctx.state = state;
  ctx.loadResearch = researchLoader(ctx);
  ctx.loadPilot = pilotLoader(ctx);
  ctx.loadLegacy = legacyLoader(ctx);
  const legacy = hasLegacyRecords(state.service);
  if (legacy) await ctx.loadLegacy();
  prepareServiceState(ctx);
  if (pilotActive()) await ctx.loadPilot();
  const storageNotice = h("aside", {
    class: "storage-notice",
    role: "status",
    hidden: true,
  });
  app.before(storageNotice);
  const updateStorageNotice = () => {
    storageNotice.hidden = !storeStatus.message;
    storageNotice.replaceChildren(
      h("p", {}, storeStatus.message),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          onclick: () =>
            download("simbly-original-recovery.json", recoveryBytes()),
        },
        "복구용 원본 내려받기",
      ),
    );
  };
  updateStorageNotice();
  window.addEventListener("simbly:storage", updateStorageNotice);
  // Preview of a fictional record: say so on every page, with the way to the other example and back out.
  if (preview) {
    const other = Object.entries(PREVIEW_RECORDS).filter(([id]) => id !== preview.id);
    const withPreview = (id) => () => {
      location.href = `${location.pathname}${id ? `?preview=${id}` : ""}${location.hash}`;
    };
    app.before(
      h(
        "aside",
        { class: "preview-notice", "aria-label": "예시 기록 미리보기" },
        h(
          "p",
          {},
          h("strong", {}, `미리보기 · ${preview.label}`),
          h("span", {}, "예시 기록입니다. 저장해 둔 기록은 바뀌지 않고, 새로고침하면 처음 상태로 돌아갑니다."),
        ),
        h(
          "div",
          { class: "preview-notice-actions" },
          ...other.map(([id, r]) =>
            h("button", { type: "button", class: "btn text", onclick: withPreview(id) }, `${r.label} 보기`),
          ),
          h("button", { type: "button", class: "btn", onclick: withPreview(null) }, "미리보기 끝내기"),
        ),
      ),
    );
  }
  if (legacy) {
    ctx.activateMacModel(ctx, state.service.mac.modelId, { syncExperience: false });
    ctx.macActive = true;
  }
  // Engine and data versions sit in the footer's research section: the research-only ones fill in when it opens.
  const versions = document.getElementById("versions");
  versions.textContent = `${SERVICE_ENGINE_VERSION} · ${EXPERIENCE_ENGINE_VERSION} · ${SIM_ENGINE_VERSION} · ${FRAME_ENGINE_VERSION}`;
  const footerResearch = versions.closest("details");
  footerResearch?.addEventListener("toggle", () => {
    if (!footerResearch.open) return;
    ctx
      .loadResearch()
      .then((engine) => {
        versions.textContent = `${SERVICE_ENGINE_VERSION} · ${EXPERIENCE_ENGINE_VERSION} · ${SIM_ENGINE_VERSION} · ${FRAME_ENGINE_VERSION} · ${engine.DEV_ENGINE_VERSION} · ${engine.CATALOG_VERSION} · ${ctx.packVersion}`;
      })
      .catch(() => {});
  });
  window.addEventListener("hashchange", () => route(ctx));
  if (await route(ctx) !== false) document.documentElement.dataset.ready = "true";
  if (new URLSearchParams(location.search).get("a11y") === "1")
    await import("../research/web/qa/runner.js");
} catch (e) {
  app.replaceChildren(
    h(
      "section",
      { class: "page" },
      h("h1", {}, "데이터를 불러오지 못했습니다"),
      h("p", { class: "error" }, String(e.message ?? e)),
    ),
  );
  console.error(e);
}

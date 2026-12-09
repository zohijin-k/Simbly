import { renderUsability } from "./views/service/usability.js";
import { installPilotBar } from "./components/service/pilot-store.js";
import {
  createRegistry,
  loadPacks,
  excludedPacks,
  applyValidation,
  EXPERIENCE_ENGINE_VERSION,
  SIM_ENGINE_VERSION,
  FRAME_ENGINE_VERSION,
  CATALOG_VERSION,
  DEV_ENGINE_VERSION,
  SERVICE_ENGINE_VERSION,
  EXPERIENCES,
  loadServiceConfig,
  loadMacOptions,
} from "../engine/index.mjs";
import { validateAppRequirements } from "../engine/configuration/purchase-guidance.mjs";
import { h, enhanceRadioGroups, download } from "./ui.js";
import { observeKoreanTypography } from "./typography.js";
import {
  state,
  save,
  prepareServiceState,
  storeStatus,
  preview,
  recoveryBytes,
} from "./store.js";
import { PREVIEW_RECORDS } from "./preview-records.js";
import { renderStarter } from "./views/starter.js";
import { renderSimulations } from "./views/simulations.js";
import { renderPacks } from "./views/packs.js";
import { renderStudio } from "./views/studio.js";
import { renderCompare } from "./views/compare.js";
import { renderMySpecs } from "./views/my-specs.js?v=20261209-workload";
import { renderStudy } from "./views/study.js";
import { renderServiceStarter } from "./views/service/starter.js?v=20261209-plain";
import { renderServiceStudio } from "./views/service/studio.js?v=20261209-focus";
import { renderServiceCompare } from "./views/service/compare.js";
import {
  validateMacCatalog,
  activateMacModel,
} from "./views/service/mac-models.js";

const app = document.getElementById("app");
observeKoreanTypography(document.body);
let cleanup = null;

async function loadData() {
  const [
    reg,
    packs,
    validation,
    traitDoc,
    scopes,
    svcDoc,
    macDoc,
    catalogDoc,
    requirementsDoc,
  ] = await Promise.all(
    [
      "../data/evidence/registry.json",
      "../data/spec-packs.json",
      "../data/validation-status.json",
      "../data/pack-traits.json",
      "../data/support-scopes.json",
      "../data/service/demo1.json",
      "../data/service/macbook-options.json",
      "../data/service/macbook-catalog.json",
      "../data/service/app-requirements.json",
    ].map((u) => fetch(u).then((r) => r.json())),
  );
  const registry = createRegistry(reg);
  const packList = loadPacks(packs, registry);
  applyValidation(validation.elements);
  return {
    registry,
    packs: packList,
    packsById: new Map(packList.map((p) => [p.id, p])),
    excluded: excludedPacks(packs, registry),
    packNotice: packs.notice,
    packVersion: packs.version,
    validation: validation.elements,
    traitDoc,
    scopes,
    svc: loadServiceConfig(svcDoc),
    mac: loadMacOptions(macDoc),
    macTemplate: loadMacOptions(macDoc),
    macCatalog: validateMacCatalog(catalogDoc),
    appRequirements: validateAppRequirements(requirementsDoc),
  };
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

function route(ctx) {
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
    lab: renderStarter,
    simulations: renderSimulations,
    packs: renderPacks,
    studio: service(rest[0]) ? renderServiceStudio : renderStudio,
    compare: service(rest[0]) ? renderServiceCompare : renderCompare,
    "my-specs": renderMySpecs,
    study: renderStudy,
    usability: renderUsability,
  };
  const view = views[path];
  if (!view) {
    app.append(
      h(
        "section",
        { class: "page" },
        h("h1", {}, "페이지를 찾을 수 없습니다"),
        h("a", { href: "#/" }, "Starter로 돌아가기"),
      ),
    );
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
  document.title = `${{ "": "노트북 사양 체험", lab: "연구 Starter", explore: "사양 이해", mac: "MacBook 구성하기", simulations: "Simulations", packs: "사양팩", studio: `${{ memory: "메모리", cpu: "CPU", gpu: "GPU", storage: "저장 공간" }[rest[0]] ?? "사양"} 체험`, compare: "상세 비교", "my-specs": "작업과 기준", study: "검증 실험 환경", decision: "모델과 예산 비교", usability: "사용성 점검" }[path]} · Simbly`;
  if (path && path !== "lab") app.focus({ preventScroll: true }); // both Starters keep the skip link as the first Tab stop
  window.scrollTo(0, 0);
  save();
}

initTheme();
try {
  const ctx = await loadData();
  ctx.state = state;
  prepareServiceState(ctx);
  installPilotBar(ctx);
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
  activateMacModel(ctx, state.service.mac.modelId, { syncExperience: false });
  document.getElementById("versions").textContent =
    `${SERVICE_ENGINE_VERSION} · ${EXPERIENCE_ENGINE_VERSION} · ${SIM_ENGINE_VERSION} · ${FRAME_ENGINE_VERSION} · ${DEV_ENGINE_VERSION} · ${CATALOG_VERSION} · ${ctx.packVersion}`;
  window.addEventListener("hashchange", () => route(ctx));
  route(ctx);
  document.documentElement.dataset.ready = "true";
  if (new URLSearchParams(location.search).get("a11y") === "1")
    await import("./qa/runner.js");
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

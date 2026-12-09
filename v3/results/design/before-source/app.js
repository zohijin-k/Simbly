import { createRegistry, loadPacks, excludedPacks, applyValidation, EXPERIENCE_ENGINE_VERSION, SIM_ENGINE_VERSION, FRAME_ENGINE_VERSION, CATALOG_VERSION, DEV_ENGINE_VERSION, SERVICE_ENGINE_VERSION, EXPERIENCES, loadServiceConfig, loadMacOptions } from "../engine/index.mjs";
import { h } from "./ui.js";
import { state, save } from "./store.js";
import { renderStarter } from "./views/starter.js";
import { renderSimulations } from "./views/simulations.js";
import { renderPacks } from "./views/packs.js";
import { renderStudio } from "./views/studio.js";
import { renderCompare } from "./views/compare.js";
import { renderMySpecs } from "./views/my-specs.js";
import { renderStudy } from "./views/study.js";
import { renderServiceStarter } from "./views/service/starter.js";
import { renderExplore } from "./views/service/explore.js";
import { renderServiceStudio } from "./views/service/studio.js";
import { renderServiceCompare } from "./views/service/compare.js";
import { renderMacGuide } from "./views/service/mac-guide.js";

const app = document.getElementById("app");
let cleanup = null;

async function loadData() {
  const [reg, packs, validation, traitDoc, scopes, svcDoc, macDoc] = await Promise.all(
    ["../data/evidence/registry.json", "../data/spec-packs.json", "../data/validation-status.json", "../data/pack-traits.json", "../data/support-scopes.json", "../data/service/demo1.json", "../data/service/macbook-options.json"].map((u) => fetch(u).then((r) => r.json())),
  );
  const registry = createRegistry(reg);
  const packList = loadPacks(packs, registry);
  applyValidation(validation.elements);
  return { registry, packs: packList, packsById: new Map(packList.map((p) => [p.id, p])), excluded: excludedPacks(packs, registry), packNotice: packs.notice, packVersion: packs.version, validation: validation.elements, traitDoc, scopes, svc: loadServiceConfig(svcDoc), mac: loadMacOptions(macDoc) };
}

function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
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
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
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
  cleanup?.();
  cleanup = null;
  app.replaceChildren();
  document.querySelectorAll("[data-nav]").forEach((a) => a.removeAttribute("aria-current"));
  const nav = { "": "starter", lab: "starter", explore: "explore", simulations: "explore", packs: "studio", studio: "studio", compare: "compare", mac: "mac", "my-specs": "my-specs", study: null }[path];
  if (nav) document.querySelector(`[data-nav="${nav}"]`)?.setAttribute("aria-current", "page");
  // Service Phase 1: Starter / Explore / Studio / Compare / MacBook guide. Research screens stay reachable:
  // the earlier Starter at #/lab, research studios and compares at #/studio/<simulation> and #/compare/<simulation>.
  const service = (sub) => !sub || EXPERIENCES.includes(sub);
  const views = {
    "": renderServiceStarter,
    lab: renderStarter,
    explore: renderExplore,
    mac: renderMacGuide,
    simulations: renderSimulations,
    packs: renderPacks,
    studio: service(rest[0]) ? renderServiceStudio : renderStudio,
    compare: service(rest[0]) ? renderServiceCompare : renderCompare,
    "my-specs": renderMySpecs,
    study: renderStudy,
  };
  const view = views[path];
  if (!view) {
    app.append(h("section", { class: "page" }, h("h1", {}, "페이지를 찾을 수 없습니다"), h("a", { href: "#/" }, "Starter로 돌아가기")));
    return;
  }
  cleanup = view(app, ctx, rest) ?? null;
  document.title = `${{ "": "Find your performance", lab: "연구 Starter", explore: "Explore", mac: "MacBook 구성 가이드", simulations: "Simulations", packs: "사양팩", studio: "Studio", compare: "Compare", "my-specs": "My Specs", study: "검증 실험 환경" }[path]} · Simbly`;
  if (path && path !== "lab") app.focus({ preventScroll: true }); // both Starters keep the skip link as the first Tab stop
  window.scrollTo(0, 0);
  save();
}

initTheme();
try {
  const ctx = await loadData();
  ctx.state = state;
  document.getElementById("versions").textContent = `${SERVICE_ENGINE_VERSION} · ${EXPERIENCE_ENGINE_VERSION} · ${SIM_ENGINE_VERSION} · ${FRAME_ENGINE_VERSION} · ${DEV_ENGINE_VERSION} · ${CATALOG_VERSION} · ${ctx.packVersion}`;
  window.addEventListener("hashchange", () => route(ctx));
  route(ctx);
  document.documentElement.dataset.ready = "true";
} catch (e) {
  app.replaceChildren(h("section", { class: "page" }, h("h1", {}, "데이터를 불러오지 못했습니다"), h("p", { class: "error" }, String(e.message ?? e))));
  console.error(e);
}

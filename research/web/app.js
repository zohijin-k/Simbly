// Research entry: only this page imports research views, engines, pilot, and QA.
import { startApp } from "../../web/app.js?v=20261211-footer";
import { ensureMacModel } from "../../web/store/legacy.js";
const getJson = (u) => fetch(new URL(u, import.meta.url)).then((r) => r.json());

/** Research screens: [module, export], imported on first visit. */
const RESEARCH_VIEWS = {
  lab: ["./views/starter.js", "renderStarter"],
  simulations: ["./views/simulations.js", "renderSimulations"],
  packs: ["./views/packs.js", "renderPacks"],
  studio: ["./views/studio.js", "renderStudio"],
  compare: ["./views/compare.js", "renderCompare"],
  study: ["./views/study.js", "renderStudy"],
  usability: ["./views/usability.js", "renderUsability"],
};

/** Evidence registry, spec packs and the research engines, loaded once for the research screens and records. */
function researchLoader(ctx) {
  let pending = null;
  return () =>
    (pending ??= (async () => {
      const [engine, reg, packs, traitDoc, scopes] = await Promise.all([
        import("../engine/index.mjs"),
        getJson("../data/evidence/registry.json"),
        getJson("../data/spec-packs.json"),
        getJson("../data/pack-traits.json"),
        getJson("../data/support-scopes.json"),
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
      href: "/research/web/css/research.css?v=20261211",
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
    (pending ??= import("./components/pilot-store.js")
      .then((m) => m.installPilotBar(ctx))
      .catch((e) => {
        pending = null;
        throw e;
      }));
}

const adapter = {
  prepare(ctx) {
    ctx.loadResearch = researchLoader(ctx);
    ctx.loadPilot = pilotLoader(ctx);
    ctx.renderResearchRecords = async (body) => {
      const [{ renderResearchRecords }] = await Promise.all([
        import("./views/my-specs-research.js"), ctx.loadResearch(), loadResearchStyles(),
      ]);
      if (body.isConnected) renderResearchRecords(body, ctx);
    };
  },
  async view(ctx, path) {
    const [file, name] = RESEARCH_VIEWS[path];
    const [mod] = await Promise.all([
      import(file), ctx.loadResearch(), loadResearchStyles(),
      path === "usability" ? ctx.loadPilot() : null,
    ]);
    return mod[name];
  },
  async runQA() { await import("./qa/runner.js"); },
};

if (!location.hash) history.replaceState(null,"",location.pathname+location.search+"#/lab");
await startApp(adapter);

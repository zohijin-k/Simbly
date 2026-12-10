// Public surface for the four experiences (memory·CPU·GPU·storage) and 작업과 기준.
// The service screens import only from here so the first page does not load the research engines;
// research screens keep using ./index.mjs, which re-exports these same modules.
export * from "./service/index.mjs";
export * from "./frame-engine.mjs";
export { lifecycleAt } from "./task-engine.mjs";
export { SIM_ENGINE_VERSION, EXPERIENCE_ENGINE_VERSION } from "./core.mjs";

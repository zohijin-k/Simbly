import { readJson } from "../helpers.mjs";
import { loadServiceConfig, loadMacOptions } from "../../research/engine/index.mjs";
import {
  validateMacCatalog,
  makeMacModel,
  normalizeMacPicks,
} from "../../engine/configuration/catalog.mjs";
import { preferences } from "../../engine/configuration/experience.mjs";
export const config = loadServiceConfig(readJson("data/service/demo1.json"));
export const template = loadMacOptions(
  readJson("data/service/macbook-options.json"),
);
export const catalog = validateMacCatalog(
  readJson("data/service/macbook-catalog.json"),
);
export function fixture() {
  const mac = makeMacModel(
    template,
    catalog.models.find((m) => m.id === "air13-m5"),
  );
  const picks = normalizeMacPicks(mac, {});
  const service = {
    cpu: { complexity: "normal", multipliers: [1, 1.5, 2], runs: 0 },
    gpu: {
      lanes: [
        { fps: 60, latencyMs: 0, pacing: "steady" },
        { fps: 30, latencyMs: 0, pacing: "steady" },
      ],
      pair: "fps",
      view: "side",
    },
    memory: {
      workspace: { open: ["browser", "messenger"], data: [], overrides: {} },
      focusCap: null,
    },
    storage: {
      lib: ["apps", "photos"],
      copy: "video",
      capacityGb: 512,
      extraCap: null,
    },
    choices: {},
    mac: { modelId: "air13-m5", picks, modelPicks: {}, compared: [] },
    visited: [],
    configuration: { preferences: preferences(), records: [], archive: [] },
  };
  return {
    config,
    template,
    catalog,
    service,
    selection: { modelId: "air13-m5", picks: structuredClone(picks) },
  };
}
export const defaults = () => ({
  specs: [],
  experienced: [],
  goals: {},
  packSel: {},
  conditions: {},
  sessions: {},
  service: fixture().service,
});

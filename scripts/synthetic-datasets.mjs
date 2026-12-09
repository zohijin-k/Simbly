import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
const base = JSON.parse(
  readFileSync(
    new URL("../datasets/fixtures/hardware.json", import.meta.url),
    "utf8",
  ),
);
export const DATASET_TYPES = [
  "small",
  "dense",
  "sparse",
  "tight-budget",
  "locked",
  "unknown",
  "infeasible",
  "multi-objective",
  "large",
];
export function generateDataset(
  kind = "small",
  seed = 20261126,
  size = kind === "large" ? 12 : 2,
) {
  if (
    !DATASET_TYPES.includes(kind) ||
    !Number.isInteger(seed) ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 100
  )
    throw new Error("Invalid synthetic generator configuration");
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const version = `synthetic-v1-${kind}-${seed}-${size}`;
  const components = [],
    prices = [];
  const known = (value) => ({
    state: "Known",
    value,
    evidenceRefs: ["source-simbly-authored-v1"],
  });
  for (const selection of base.scenarios.valid) {
    const template = base.components.find(
      (c) => c.id === selection.componentVersionId,
    );
    for (let i = 0; i < size; i++) {
      const c = structuredClone(template),
        cat = c.sku.category,
        idx = i.toString().padStart(3, "0");
      c.id = `syn-${cat.toLowerCase()}-${idx}@1`;
      c.sku.id = c.id.split("@")[0];
      c.sku.mpn = `SYN-${cat}-${idx}`;
      c.sku.displayName = `Synthetic ${cat} ${idx} · Fixture`;
      c.dataVersion = version;
      const specs = c.specs;
      const set = (key, val) => {
        specs[key] = known(val);
      };
      set("fixtureCapability", String(10 + i * 7 + Math.floor(random() * 8)));
      set("dcLoadMethod", "synthetic-simultaneous-dc-v1");
      const lower = (cat === "CPU" || cat === "GPU" ? 40 : 2) + i * 3;
      set("dcLoadLowerMw", String(lower * 1000));
      set("dcLoadUpperMw", String((lower + 10 + i) * 1000));
      const socket = kind === "sparse" ? `SYN-${i % size}` : "LAB-A";
      if (cat === "CPU") {
        set("socket", socket);
        set("supportId", `SYN-CPU-${i}`);
        set("integratedGraphics", true);
      }
      if (cat === "Motherboard") {
        set("socket", socket);
        set(
          "supportedCpuIds",
          Array.from({ length: size }, (_, j) => `SYN-CPU-${j}`),
        );
        set(
          "biosSupportedCpuIds",
          Array.from({ length: size }, (_, j) => `SYN-CPU-${j}`),
        );
        set("eps8Required", 1);
        set("supportedStorageInterfaces", ["PCIe:NVMe"]);
        set("storageInterface", "PCIe:NVMe");
        set("storageSlots", 4);
        set("storageSlotsWithGpu", 2);
        set("integratedDisplayOutput", true);
      }
      if (cat === "GPU") {
        set("pciePlacement", "primary");
        set("thicknessSlots", 2 + (i % 2));
        set("pcie8Required", (i % 2) + 1);
      }
      if (cat === "PSU") {
        set("formFactor", "ATX");
        set("eps8Available", 2);
        set("pcie8Available", 4);
      }
      if (cat === "Case") {
        set("supportedPsuForms", ["ATX"]);
        set("gpuSlots", 4);
        set("supportedRadiatorProfiles", ["SYN-240"]);
        set("maxGpuWithRadiatorUm", "300000");
      }
      if (cat === "Cooler") {
        set(
          "supportedSockets",
          kind === "sparse"
            ? Array.from({ length: size }, (_, j) => `SYN-${j}`)
            : ["LAB-A"],
        );
        set("coolerType", "air");
        set("radiatorProfile", "none");
      }
      if (kind === "infeasible" && cat === "Motherboard")
        set("socket", "IMPOSSIBLE");
      if (kind === "unknown" && cat === "GPU")
        specs.lengthUm = {
          state: "Unknown",
          reason: "Deterministic synthetic missing length",
        };
      components.push(c);
      const old = base.prices.find((p) => p.componentVersionId === template.id);
      prices.push({
        ...old,
        id: `price-${c.id}`,
        componentVersionId: c.id,
        datasetVersion: version,
        amountMinor: String(
          Number(old.amountMinor) + i * 7000 + Math.floor(random() * 5000),
        ),
      });
    }
  }
  const catalog = {
    schemaVersion: "1.0.0",
    dataClass: "fixture",
    datasetVersion: version,
    components,
    prices,
  };
  const requirements = {
    budget: kind === "tight-budget" ? "1060000" : "2500000",
    minimumMemoryBytes: "17179869184",
    minimumStorageBytes: "1000000000000",
    ...(kind === "locked"
      ? {
          locks: [
            {
              slotKey: "GPU",
              componentVersionId: "syn-gpu-000@1",
              quantity: 1,
            },
          ],
        }
      : {}),
  };
  const options = {
    objectives:
      kind === "multi-objective"
        ? ["cost", "fixtureCapability", "power"]
        : ["cost"],
    unknownPolicy: "strict",
    maxTimeMs: 2000,
    maxNodes: 100000,
    maxResults: 20,
  };
  return { catalog, requirements, options };
}
export function writeDatasets() {
  mkdirSync("datasets/synthetic", { recursive: true });
  const datasets = DATASET_TYPES.map((kind) => {
    const problem = generateDataset(kind);
    const path = `datasets/synthetic/${kind}.json`;
    writeFileSync(path, JSON.stringify(problem, null, 2) + "\n");
    return {
      kind,
      path,
      seed: 20261126,
      sizePerCategory: kind === "large" ? 12 : 2,
      components: problem.catalog.components.length,
      datasetVersion: problem.catalog.datasetVersion,
      constraints: problem.requirements,
      objectives: problem.options.objectives,
    };
  });
  writeFileSync(
    "datasets/synthetic/manifest.json",
    JSON.stringify(
      {
        generator: "lcg32-1664525-1013904223-v1",
        version: "synthetic-generator-1.0.0",
        dataClass: "fixture",
        purpose: "Algorithm verification, not market hardware",
        datasets,
      },
      null,
      2,
    ) + "\n",
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  writeDatasets();

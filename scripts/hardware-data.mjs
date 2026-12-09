import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  renameSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateContract } from "./schema.mjs";
import { validateCatalog } from "../packages/engine-reference/dist/engine-reference/src/solver.js";
import {
  sha,
  approvedSource,
  checkVersion,
  readPointer,
  verifyHardware,
  recordSourceImport,
} from "./data-integrity.mjs";
export { sha } from "./data-integrity.mjs";
export const categories = {
  cpu: "CPU",
  gpu: "GPU",
  motherboard: "Motherboard",
  ram: "Memory",
  storage: "Storage",
  psu: "PSU",
  case: "Case",
};
const required = {
  CPU: [
    "socket",
    "supportedMemoryGenerations",
    "memoryMaxBytes",
    "powerLimitMw",
  ],
  GPU: ["lengthUm", "recommendedPsuMw"],
  Motherboard: [
    "socket",
    "memoryGeneration",
    "dimmSlots",
    "maxCapacityBytes",
    "formFactor",
  ],
  Memory: [
    "generation",
    "moduleCount",
    "capacityPerModuleBytes",
    "totalCapacityBytes",
  ],
  Storage: ["capacityBytes", "bus", "protocol"],
  PSU: ["ratedDcPowerMw"],
  Case: ["supportedBoardForms", "maxGpuLengthUm", "maxCoolerHeightUm"],
};
const form = (x) => ({ mATX: "Micro-ATX", ITX: "Mini-ITX" })[x] ?? x;
export function normalizeHardware(raw, source, observedAt) {
  approvedSource({ sources: [source] }, source?.id);
  if (raw?._meta?.license !== "CC BY 4.0" || !raw._meta.version)
    throw Error("Invalid raw schema/license");
  checkVersion(raw._meta.version, "");
  if (!Number.isFinite(Date.parse(observedAt)))
    throw Error("Invalid observation date");
  const version = `real-pc-${raw._meta.version}-n2-${sha(JSON.stringify(raw)).slice(0, 12)}`;
  const components = [],
    rejected = [],
    duplicates = [],
    conflicts = [],
    identities = new Map();
  for (const [key, category] of Object.entries(categories)) {
    if (!Array.isArray(raw[key])) throw Error(`Missing array ${key}`);
    for (const row of raw[key]) {
      if (
        !row.id ||
        !row.vendor ||
        !row.model ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.last_verified) ||
        !Number.isFinite(Date.parse(row.last_verified)) ||
        new Date(row.last_verified).toISOString().slice(0, 10) !==
          row.last_verified
      )
        throw Error("Invalid row identity/date");
      // Older records lack a per-record origin and generic AIBs are not board SKUs.
      if (!row.source?.startsWith("https://") || / AIB$/.test(row.vendor)) {
        rejected.push({
          id: row.id,
          reason: "Missing specification origin or generic chipset",
        });
        continue;
      }
      const identity = `${category}:${row.vendor.trim().toLowerCase()}:${row.model.trim().toLowerCase()}`;
      if (identities.has(identity)) {
        const prior = identities.get(identity);
        if (JSON.stringify(prior.row) === JSON.stringify(row))
          duplicates.push(row.id);
        else {
          conflicts.push({
            identity,
            first: prior.row,
            second: row,
            status: "Pending Review",
            policy: "Quarantine both; no source wins automatically",
          });
          const index = components.findIndex(
            (c) => c.sku.id === `real-${prior.row.id}`,
          );
          if (index >= 0) components.splice(index, 1);
        }
        continue;
      }
      identities.set(identity, { row });
      const specs = Object.fromEntries(
        required[category].map((k) => [
          k,
          {
            state: "Unknown",
            reason: "Source does not provide a verified value",
          },
        ]),
      );
      const provenance = {};
      function add(k, value, rawField) {
        if (value === undefined || value === null) return;
        if (typeof value === "number" && (!Number.isFinite(value) || value < 0))
          throw Error(`Abnormal ${row.id}.${k}`);
        specs[k] = {
          state: "Known",
          value,
          evidenceRefs: [`${source.id}#${row.id}/${rawField}`],
        };
        provenance[k] = {
          sourceReference: row.source,
          sourceId: source.id,
          observedValue: row[rawField],
          normalizedValue: value,
          verificationStatus: "Unverified",
          observedAt: row.last_verified,
          specificationVersion: raw._meta.version,
        };
      }
      function unit(k, field, mult) {
        if (row[field] !== undefined) {
          if (
            typeof row[field] !== "number" ||
            !Number.isFinite(row[field]) ||
            row[field] <= 0 ||
            !Number.isSafeInteger(row[field] * mult)
          )
            throw Error(`Unit/range ${field}`);
          add(k, String(row[field] * mult), field);
        }
      }
      if (category === "CPU") {
        add("socket", row.socket, "socket");
        add(
          "supportedMemoryGenerations",
          row.ram_type ? [row.ram_type] : undefined,
          "ram_type",
        );
        add("coreCount", row.cores, "cores");
        add(
          "threadCount",
          row.threads,
          "threads",
        ); /* TDP != measured load or a verified limit */
      }
      if (category === "GPU") {
        unit("lengthUm", "length_mm", 1000);
        unit("tgpMw", "tgp_w", 1000);
        unit("vramBytes", "vram_gb", 1073741824);
      }
      if (category === "Motherboard") {
        add("socket", row.socket, "socket");
        add("chipset", row.chipset?.replace(/^AMD /, ""), "chipset");
        add("memoryGeneration", row.ram_type, "ram_type");
        add("dimmSlots", row.ram_slots, "ram_slots");
        unit("maxCapacityBytes", "ram_max_gb", 1073741824);
        add("formFactor", form(row.form_factor), "form_factor");
      }
      if (category === "Memory") {
        add("generation", row.ram_type, "ram_type");
        const m = /^(\d+)x(\d+)GB$/.exec(row.kit ?? "");
        if (m) {
          add("moduleCount", +m[1], "kit");
          add("capacityPerModuleBytes", String(+m[2] * 1073741824), "kit");
        }
        unit("totalCapacityBytes", "capacity_gb", 1073741824);
      }
      if (category === "Storage") {
        unit("capacityBytes", "capacity_gb", 1000000000);
        if (row.interface?.startsWith("NVMe")) {
          add("bus", "PCIe", "interface");
          add("protocol", "NVMe", "interface");
        } else if (row.interface?.includes("SATA")) {
          add("bus", "SATA", "interface");
          add("protocol", "AHCI", "interface");
        }
      }
      if (category === "PSU") unit("ratedDcPowerMw", "wattage_w", 1000);
      if (category === "Case") {
        add(
          "supportedBoardForms",
          row.supports_form_factors?.map(form),
          "supports_form_factors",
        );
        unit("maxGpuLengthUm", "max_gpu_length_mm", 1000);
        unit("maxCoolerHeightUm", "max_cpu_cooler_mm", 1000);
      }
      const c = {
        id: `real-${row.id}@${version}`,
        sku: {
          id: `real-${row.id}`,
          category,
          chipFamilyId: `unresolved:${row.id}`,
          manufacturer: row.vendor.trim(),
          mpn: `source-id:${row.id}`,
          displayName: `${row.vendor.trim()} ${row.model.trim()}`,
        },
        dataVersion: version,
        sourceRef: source.id,
        isFixture: false,
        specs,
        provenance,
        quality: {
          dataKind: "RealUnverified",
          lastVerified: row.last_verified,
          sourceUrl: row.source,
          identityStatus:
            "Source model; manufacturer MPN not independently verified",
          missingFields: Object.keys(specs).filter(
            (k) => specs[k].state !== "Known",
          ),
        },
      };
      validateContract("Component", c);
      components.push(c);
    }
  }
  const catalog = {
    schemaVersion: "1.0.0",
    dataClass: "real",
    datasetVersion: version,
    components,
    prices: [],
  };
  validateContract("EngineCatalog", catalog);
  validateCatalog(catalog);
  return {
    catalog,
    report: {
      inputCount: Object.keys(categories).reduce(
        (n, k) => n + raw[k].length,
        0,
      ),
      accepted: components.length,
      rejected,
      duplicates,
      conflicts,
      missingFields: components.flatMap((c) =>
        c.quality.missingFields.map((field) => ({ id: c.id, field })),
      ),
      categoryCounts: Object.fromEntries(
        Object.values(categories).map((k) => [
          k,
          components.filter((c) => c.sku.category === k).length,
        ]),
      ),
      staleCount: components.filter(
        (c) =>
          Date.parse(observedAt) - Date.parse(c.quality.lastVerified) >
          90 * 86400000,
      ).length,
    },
  };
}
export function importHardware({
  rawPath,
  registryPath = "datasets/source-registry.json",
  destination = "datasets/real",
  dryRun = false,
  observedAt = new Date().toISOString(),
}) {
  const registry = JSON.parse(readFileSync(registryPath));
  const source = registry.sources.find((s) => s.id === "pc-builder-ccby");
  const bytes = readFileSync(rawPath),
    raw = JSON.parse(bytes),
    result = normalizeHardware(raw, source, observedAt),
    version = result.catalog.datasetVersion;
  const target = join(destination, version + ".json"),
    manifest = join(destination, version + ".manifest.json");
  const old = existsSync(join(destination, "current.json"))
    ? readPointer(destination, "real-pc-")
    : null;
  const previous =
    old && existsSync(join(destination, old.file))
      ? JSON.parse(readFileSync(join(destination, old.file)))
      : null;
  const oldSkus = new Map(
    (previous?.components ?? []).map((c) => [c.sku.id, c]),
  );
  const newSkus = new Set(result.catalog.components.map((c) => c.sku.id));
  const preview = {
    ...result.report,
    version,
    idempotent: existsSync(target),
    added: result.catalog.components.filter((c) => !oldSkus.has(c.sku.id))
      .length,
    changed: result.catalog.components.filter(
      (c) =>
        oldSkus.has(c.sku.id) &&
        JSON.stringify(c.specs) !== JSON.stringify(oldSkus.get(c.sku.id).specs),
    ).length,
    removed: [...oldSkus.keys()].filter((id) => !newSkus.has(id)).length,
    previousVersion: old?.version ?? null,
  };
  if (existsSync(target)) {
    if (
      sha(readFileSync(target)) !==
      sha(JSON.stringify(result.catalog, null, 2) + "\n")
    )
      throw Error("Immutable dataset differs");
    if (
      existsSync(manifest) &&
      existsSync(join(destination, `history-${version}.json`))
    ) {
      verifyHardware(destination, registry, version);
      if (dryRun || old?.version === version) return preview;
      // An immutable version already exists, but rollback may have selected another.
      rollback(destination, version, registry);
      return preview;
    }
  }
  if (dryRun) return preview;
  mkdirSync(destination, { recursive: true });
  const rawTarget = join(destination, `raw-${sha(bytes)}.json`);
  if (!existsSync(rawTarget)) writeFileSync(rawTarget, bytes, { flag: "wx" });
  // Complete immutable files first; a single atomic pointer rename publishes the dataset.
  if (!existsSync(target))
    writeFileSync(target, JSON.stringify(result.catalog, null, 2) + "\n", {
      flag: "wx",
    });
  if (!existsSync(manifest))
    writeFileSync(
      manifest,
      JSON.stringify(
        {
          version,
          sourceId: source.id,
          rawFile: rawTarget.split("/").at(-1),
          rawSha256: sha(bytes),
          normalizedSha256: sha(readFileSync(target)),
          collectedAt: observedAt,
          sourceVersion: raw._meta.version,
          report: result.report,
        },
        null,
        2,
      ) + "\n",
      { flag: "wx" },
    );
  verifyHardware(destination, registry, version);
  const event = {
    version,
    importedAt: observedAt,
    previousVersion: old?.version ?? null,
  };
  const history = join(destination, `history-${version}.json`);
  if (!existsSync(history))
    writeFileSync(history, JSON.stringify(event, null, 2) + "\n", {
      flag: "wx",
    });
  writeFileSync(
    join(destination, "current.tmp"),
    JSON.stringify({ version, file: version + ".json" }, null, 2) + "\n",
  );
  renameSync(
    join(destination, "current.tmp"),
    join(destination, "current.json"),
  );
  return preview;
}
export function rollback(
  destination,
  version,
  registry = JSON.parse(readFileSync("datasets/source-registry.json")),
) {
  verifyHardware(destination, registry, version);
  const previous = existsSync(join(destination, "current.json"))
    ? readPointer(destination, "real-pc-").version
    : null;
  const event = {
    operation: "activate",
    version,
    previousVersion: previous,
    activatedAt: new Date().toISOString(),
  };
  const eventFile = `history-activation-${sha(JSON.stringify(event))}.json`;
  writeFileSync(
    join(destination, eventFile),
    JSON.stringify(event, null, 2) + "\n",
    { flag: "wx" },
  );
  writeFileSync(
    join(destination, "current.tmp"),
    JSON.stringify({ version, file: version + ".json" }) + "\n",
  );
  renameSync(
    join(destination, "current.tmp"),
    join(destination, "current.json"),
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [op, path] = process.argv.slice(2);
  if (!["import", "dry-run", "rollback"].includes(op))
    throw Error("Usage: hardware-data.mjs import | dry-run | rollback VERSION");
  if (op === "rollback") rollback("datasets/real", path);
  else {
    console.log(
      JSON.stringify(
        importHardware({
          rawPath: path ?? "datasets/raw/pc-builder/parts.json",
          dryRun: op === "dry-run",
        }),
        null,
        2,
      ),
    );
    if (op === "import")
      recordSourceImport("datasets/source-registry.json", "pc-builder-ccby");
  }
}

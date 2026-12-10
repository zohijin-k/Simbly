import { createHash } from "node:crypto";
import type {
  BuildDiff,
  CompatibilityReport,
  CompatibilityResult,
  CompatibilityRule,
  Component,
  ComponentCategory,
  Evaluation,
  Snapshot,
} from "../../contracts/src/generated.js";
export type * from "../../contracts/src/generated.js";
export const CATEGORIES: ComponentCategory[] = [
  "CPU",
  "GPU",
  "Motherboard",
  "Memory",
  "Storage",
  "PSU",
  "Case",
  "Cooler",
];
export const VERSION = "reference-1.1.0";
export const RULESET = "phase1-1.0.0";
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map(
          (k) =>
            JSON.stringify(k) +
            ":" +
            canonical((value as Record<string, unknown>)[k]),
        )
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export function normalizedSnapshot(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    installations: [...snapshot.installations].sort((a, b) =>
      a.slotKey.localeCompare(b.slotKey, "en"),
    ),
  };
}
export function hash(snapshot: Snapshot): string {
  return createHash("sha256")
    .update(canonical(normalizedSnapshot(snapshot)))
    .digest("hex");
}
export function normalize(
  value: string,
  unit: "mm" | "W" | "GiB" | "GB" | "KRW",
): string {
  if (!/^(0|[1-9]\d*)(\.\d{1,3})?$/.test(value))
    throw new Error("Invalid nonnegative decimal");
  const [whole, fraction = ""] = value.split(".");
  const numerator = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"));
  const multiplier = {
    mm: 1000n,
    W: 1000n,
    GiB: 1073741824n,
    GB: 1000000000n,
    KRW: 1n,
  }[unit];
  if ((numerator * multiplier) % 1000n !== 0n)
    throw new Error("Unit precision loss");
  const result = (numerator * multiplier) / 1000n;
  if (result.toString().length > 30) throw new Error("Unit overflow");
  return result.toString();
}
const fields: Record<
  ComponentCategory,
  Record<string, "string" | "integer" | "decimal" | "strings">
> = {
  CPU: {
    socket: "string",
    supportedMemoryGenerations: "strings",
    memoryMaxBytes: "decimal",
    powerLimitMw: "decimal",
  },
  GPU: { lengthUm: "decimal", recommendedPsuMw: "decimal" },
  Motherboard: {
    socket: "string",
    memoryGeneration: "string",
    dimmSlots: "integer",
    maxCapacityBytes: "decimal",
    formFactor: "string",
  },
  Memory: {
    generation: "string",
    moduleCount: "integer",
    capacityPerModuleBytes: "decimal",
    totalCapacityBytes: "decimal",
  },
  Storage: { capacityBytes: "decimal", bus: "string", protocol: "string" },
  PSU: { ratedDcPowerMw: "decimal" },
  Case: {
    supportedBoardForms: "strings",
    maxGpuLengthUm: "decimal",
    maxCoolerHeightUm: "decimal",
  },
  Cooler: { supportedSockets: "strings", heightUm: "decimal" },
};
export function validateComponent(component: Component): void {
  for (const [field, type] of Object.entries(fields[component.sku.category])) {
    const v = component.specs[field];
    if (!v)
      throw new Error(`Explicit SpecValue required: ${component.id}.${field}`);
    if (v.state !== "Known") continue;
    const x = v.value;
    if (
      type === "decimal" &&
      (typeof x !== "string" || !/^(0|[1-9][0-9]{0,29})$/.test(x))
    )
      throw new Error(`Invalid unit ${field}`);
    if (
      type === "integer" &&
      (typeof x !== "number" || !Number.isSafeInteger(x) || x < 1)
    )
      throw new Error(`Invalid integer ${field}`);
    if (type === "string" && (typeof x !== "string" || !x))
      throw new Error(`Invalid string ${field}`);
    if (
      type === "strings" &&
      (!Array.isArray(x) ||
        !x.length ||
        !x.every((y) => typeof y === "string" && y.length > 0))
    )
      throw new Error(`Invalid array ${field}`);
  }
  if (component.sku.category === "Memory") {
    const read = (k: string) => component.specs[k];
    const a = read("moduleCount"),
      b = read("capacityPerModuleBytes"),
      c = read("totalCapacityBytes");
    if (
      a.state === "Known" &&
      b.state === "Known" &&
      c.state === "Known" &&
      BigInt(a.value as number) * BigInt(b.value as string) !==
        BigInt(c.value as string)
    )
      throw new Error("Memory kit capacity mismatch");
  }
}
export function validateInput(snapshot: Snapshot): void {
  const slots = new Set<string>(),
    ids = new Set<string>();
  for (const installation of snapshot.installations) {
    if (slots.has(installation.slotKey) || ids.has(installation.id))
      throw new Error("Duplicate installation slot or id");
    slots.add(installation.slotKey);
    ids.add(installation.id);
    if (
      !Number.isSafeInteger(installation.quantity) ||
      installation.quantity < 1 ||
      installation.quantity > 1000
    )
      throw new Error("Invalid quantity");
    if (
      installation.quantity !== 1 &&
      installation.slotKey !== "Memory" &&
      installation.slotKey !== "Storage"
    )
      throw new Error("Singleton category quantity must equal one");
    if (
      installation.componentVersionId !== installation.componentSnapshot.id ||
      installation.slotKey !== installation.componentSnapshot.sku.category
    )
      throw new Error("Invalid component reference");
    validateComponent(installation.componentSnapshot);
    const p = installation.priceSnapshot;
    if (
      p &&
      (p.componentVersionId !== installation.componentVersionId ||
        p.currency !== "KRW" ||
        p.isFixture !== (snapshot.dataClass === "fixture") ||
        !/^(0|[1-9][0-9]{0,29})$/.test(p.amountMinor) ||
        p.datasetVersion !== snapshot.priceDatasetVersion)
    )
      throw new Error("Invalid price reference");
    if (
      installation.componentSnapshot.dataVersion !== snapshot.catalogVersion ||
      installation.componentSnapshot.isFixture !==
        (snapshot.dataClass === "fixture")
    )
      throw new Error("Invalid dataset reference");
  }
}
type Value = string | number | boolean | string[];
type Rule = CompatibilityRule & {
  run: (values: Value[], snapshot: Snapshot) => boolean;
  warning?: boolean;
  partial?: (
    known: Record<string, Value>,
    snapshot: Snapshot,
  ) => boolean | undefined;
};
export class RuleRegistry {
  private readonly entries: Rule[] = [];
  register(rule: Rule): this {
    if (this.entries.some((r) => r.id === rule.id))
      throw new Error("Duplicate rule id");
    this.entries.push(rule);
    return this;
  }
  rules(): readonly Rule[] {
    return [...this.entries].sort((a, b) => a.id.localeCompare(b.id, "en"));
  }
}
const str = (x: Value) => x as string,
  list = (x: Value) => x as string[];
const bigint = (x: Value) => BigInt(x as string | number);
function rule(
  id: string,
  requiredFields: string[],
  run: Rule["run"],
  warning = false,
): Rule {
  return {
    id,
    version: RULESET,
    requiredFields,
    run,
    warning,
    severity: warning ? "warning" : "error",
    explanationCode: id,
  };
}
export function defaultRegistry(): RuleRegistry {
  const registry = new RuleRegistry()
    .register(
      rule(
        "COMP-01",
        ["CPU.socket", "Motherboard.socket"],
        ([a, b]) => a === b,
      ),
    )
    .register(
      rule(
        "COMP-04",
        [
          "CPU.supportedMemoryGenerations",
          "Motherboard.memoryGeneration",
          "Memory.generation",
        ],
        ([a, b, c]) => list(a).includes(str(c)) && b === c,
      ),
    )
    .register(
      rule(
        "COMP-05",
        [
          "CPU.memoryMaxBytes",
          "Motherboard.maxCapacityBytes",
          "Motherboard.dimmSlots",
          "Memory.moduleCount",
          "Memory.totalCapacityBytes",
        ],
        ([a, b, c, d, e], s) => {
          const q = s.installations.find(
            (x) => x.slotKey === "Memory",
          )!.quantity;
          return (
            bigint(d) * BigInt(q) <= bigint(c) &&
            bigint(e) * BigInt(q) <= bigint(a) &&
            bigint(e) * BigInt(q) <= bigint(b)
          );
        },
      ),
    )
    .register(
      rule(
        "COMP-07",
        ["Motherboard.formFactor", "Case.supportedBoardForms"],
        ([a, b]) => list(b).includes(str(a)),
      ),
    )
    .register(
      rule(
        "COMP-08",
        ["GPU.lengthUm", "Case.maxGpuLengthUm"],
        ([a, b]) => bigint(a) <= bigint(b),
      ),
    )
    .register(
      rule(
        "COMP-09",
        ["Cooler.heightUm", "Case.maxCoolerHeightUm"],
        ([a, b]) => bigint(a) <= bigint(b),
      ),
    )
    .register(
      rule("COMP-10", ["CPU.socket", "Cooler.supportedSockets"], ([a, b]) =>
        list(b).includes(str(a)),
      ),
    )
    .register(
      rule(
        "COMP-PSU",
        ["GPU.recommendedPsuMw", "PSU.ratedDcPowerMw"],
        ([a, b]) => bigint(a) <= bigint(b),
        true,
      ),
    );
  const memory = registry.rules().find((r) => r.id === "COMP-05")!;
  memory.partial = (v, s) => {
    const q = BigInt(
      s.installations.find((x) => x.slotKey === "Memory")?.quantity || 1,
    );
    const capacity = v["Memory.totalCapacityBytes"],
      modules = v["Memory.moduleCount"];
    if (
      modules !== undefined &&
      v["Motherboard.dimmSlots"] !== undefined &&
      bigint(modules) * q > bigint(v["Motherboard.dimmSlots"])
    )
      return false;
    for (const key of ["CPU.memoryMaxBytes", "Motherboard.maxCapacityBytes"])
      if (
        capacity !== undefined &&
        v[key] !== undefined &&
        bigint(capacity) * q > bigint(v[key])
      )
        return false;
    return undefined;
  };
  const generation = registry.rules().find((r) => r.id === "COMP-04")!;
  generation.partial = (v) => {
    const kit = v["Memory.generation"];
    if (kit === undefined) return undefined;
    if (
      v["Motherboard.memoryGeneration"] !== undefined &&
      v["Motherboard.memoryGeneration"] !== kit
    )
      return false;
    if (
      v["CPU.supportedMemoryGenerations"] !== undefined &&
      !list(v["CPU.supportedMemoryGenerations"]).includes(str(kit))
    )
      return false;
    return undefined;
  };
  return registry;
}
export function executeRule(
  rule: Rule,
  snapshot: Snapshot,
): CompatibilityResult {
  const values: Value[] = [],
    missingFields: string[] = [],
    evidenceRefs = new Set<string>(),
    related = new Set<string>();
  const args: Record<string, unknown> = {},
    known: Record<string, Value> = {};
  for (const path of rule.requiredFields) {
    const [cat, key] = path.split(".");
    const installation = snapshot.installations.find((x) => x.slotKey === cat);
    if (installation) related.add(installation.id);
    const v = installation?.componentSnapshot.specs[key];
    args[path] =
      v?.state === "Known"
        ? v.value
        : {
            state: v?.state || "Unknown",
            reason: v && "reason" in v ? v.reason : "Missing component",
          };
    if (!v || v.state !== "Known") missingFields.push(path);
    else {
      known[path] = v.value;
      values.push(v.value);
      v.evidenceRefs.forEach((e) => evidenceRefs.add(e));
    }
  }
  const fails = missingFields.length
    ? rule.partial?.(known, snapshot) === false
    : !rule.run(values, snapshot);
  const status = fails
    ? rule.warning
      ? "Warning"
      : "Incompatible"
    : missingFields.length
      ? "Unknown"
      : "Compatible";
  return {
    ruleId: rule.id,
    status,
    severity: rule.severity,
    relatedInstallationIds: [...related].sort(),
    evidenceRefs: [...evidenceRefs].sort(),
    explanationCode:
      status === "Unknown"
        ? "MISSING_SPEC"
        : status === "Compatible"
          ? "CONSTRAINT_SATISFIED"
          : rule.warning
            ? "PSU_RECOMMENDATION"
            : "CONSTRAINT_VIOLATED",
    explanationArgs: args,
    missingFields,
    suggestedResolution:
      status === "Compatible"
        ? []
        : missingFields.length
          ? ["Provide required specifications"]
          : ["Replace related component or revise quantity"],
    scope:
      snapshot.dataClass === "fixture"
        ? "Phase 1 fixture reference rules only"
        : "Initial compatibility rules over sourced specifications; missing fields remain Unknown",
  };
}
export function compatibility(
  snapshot: Snapshot,
  registry = defaultRegistry(),
): CompatibilityReport {
  validateInput(snapshot);
  const results = registry.rules().map((r) => executeRule(r, snapshot));
  const missing = CATEGORIES.filter(
    (c) => !snapshot.installations.some((x) => x.slotKey === c),
  );
  results.push({
    ruleId: "COMP-REQUIRED",
    status: missing.length ? "Unknown" : "Compatible",
    severity: "error",
    relatedInstallationIds: snapshot.installations.map((x) => x.id).sort(),
    evidenceRefs: [],
    explanationCode: missing.length ? "MISSING_COMPONENTS" : "REQUIRED_PRESENT",
    explanationArgs: { missingCategories: missing },
    missingFields: missing,
    suggestedResolution: missing.length ? ["Select missing components"] : [],
    scope:
      "Phase 1 requires all eight categories, including discrete GPU and cooler",
  });
  results.sort((a, b) => a.ruleId.localeCompare(b.ruleId, "en"));
  const aggregateStatus =
    (
      [
        "Incompatible",
        "Unknown",
        "Warning",
        "Compatible",
        "NotApplicable",
      ] as const
    ).find((s) => results.some((r) => r.status === s)) || "NotApplicable";
  return {
    complete: !missing.length,
    aggregateStatus,
    results,
    coverage: {
      applicable: results.filter((r) => r.status !== "NotApplicable").length,
      known: results.filter(
        (r) => !["Unknown", "NotApplicable"].includes(r.status),
      ).length,
      unknown: results.filter((r) => r.status === "Unknown").length,
      notApplicable: results.filter((r) => r.status === "NotApplicable").length,
    },
    limitations: [
      "Fictional data; not purchasing advice.",
      "BIOS, CPU support tables, PCIe/storage topology, cables, thermal and combined geometry constraints are not evaluated.",
      "PSU rule compares fixture recommendation with DC rating; no measured system power.",
    ],
  };
}
export function evaluate(snapshot: Snapshot, evaluatedAt: string): Evaluation {
  const report = compatibility(snapshot);
  let subtotal = 0n;
  const missing: string[] = [];
  for (const x of snapshot.installations) {
    if (x.priceSnapshot)
      subtotal += BigInt(x.priceSnapshot.amountMinor) * BigInt(x.quantity);
    else missing.push(x.id);
  }
  if (subtotal.toString().length > 30) throw new Error("Cost overflow");
  return {
    context: {
      schemaVersion: "1.0.0",
      engineVersion: VERSION,
      rulesetVersion: RULESET,
      catalogVersion: snapshot.catalogVersion,
      priceDatasetVersion: snapshot.priceDatasetVersion,
      inputHash: hash(snapshot),
      evaluatedAt,
    },
    compatibility: report,
    ...(snapshot.dataClass === "real"
      ? {
          additionalPurchase: {
            knownSubtotal: snapshot.installations
              .reduce(
                (a, x) =>
                  a +
                  (x.owned
                    ? 0n
                    : BigInt(x.priceSnapshot?.amountMinor ?? "0") *
                      BigInt(x.quantity)),
                0n,
              )
              .toString(),
            isComplete: snapshot.installations.every(
              (x) => x.owned || x.priceSnapshot,
            ),
            missing: snapshot.installations
              .filter((x) => !x.owned && !x.priceSnapshot)
              .map((x) => x.slotKey),
            currency: "KRW",
          },
        }
      : {}),
    price: {
      knownSubtotal: subtotal.toString(),
      currency: "KRW",
      missing,
      isComplete: !missing.length,
      isFixture: snapshot.dataClass === "fixture",
    },
  };
}
export function diff(
  before: Snapshot,
  after: Snapshot,
  evaluatedAt: string,
): BuildDiff {
  const a = evaluate(before, evaluatedAt),
    b = evaluate(after, evaluatedAt);
  const contextChanged =
    before.catalogVersion !== after.catalogVersion ||
    before.priceDatasetVersion !== after.priceDatasetVersion ||
    before.benchmarkDatasetVersion !== after.benchmarkDatasetVersion;
  const result: BuildDiff = {
    mode: "Historical",
    dataClass: before.dataClass,
    added: [],
    removed: [],
    replaced: [],
    unchanged: [],
    costDelta: null,
    costDeltaReason: null,
    compatibilityDelta: [],
    contextChanged,
    limitations: [
      "Historical snapshot values. Price date differences are not isolated component substitution effects.",
    ],
  };
  for (const slotKey of CATEGORIES) {
    const left =
        before.installations.find((x) => x.slotKey === slotKey) || null,
      right = after.installations.find((x) => x.slotKey === slotKey) || null;
    if (!left && !right) continue;
    const entry = { slotKey, before: left, after: right };
    if (!left) result.added.push(entry);
    else if (!right) result.removed.push(entry);
    else if (
      left.componentVersionId !== right.componentVersionId ||
      left.quantity !== right.quantity
    )
      result.replaced.push(entry);
    else result.unchanged.push(entry);
  }
  if (a.price.isComplete && b.price.isComplete)
    result.costDelta = (
      BigInt(b.price.knownSubtotal) - BigInt(a.price.knownSubtotal)
    ).toString();
  else result.costDeltaReason = "Incomplete price observations";
  result.compatibilityDelta = a.compatibility.results.flatMap((x) => {
    const y = b.compatibility.results.find((y) => y.ruleId === x.ruleId)!;
    return x.status === y.status
      ? []
      : [{ ruleId: x.ruleId, before: x.status, after: y.status }];
  });
  return result;
}

import {
  CATEGORIES,
  defaultRegistry,
  executeRule,
  validateInput,
} from "./index.js";
import type {
  Snapshot,
  ComponentCategory,
} from "../../contracts/src/generated.js";
import {
  CONSTRAINT_VERSION,
  type ConstraintReport,
  type ConstraintResult,
  type Requirements,
  type RuleDefinition,
} from "./domain.js";
export const value = (
  s: Snapshot,
  category: ComponentCategory,
  key: string,
) => {
  const spec = s.installations.find((x) => x.slotKey === category)
    ?.componentSnapshot.specs[key];
  return spec?.state === "Known" ? spec.value : undefined;
};
const quantity = (s: Snapshot, c: ComponentCategory) =>
  BigInt(s.installations.find((x) => x.slotKey === c)?.quantity ?? 1);
const n = (x: unknown) => BigInt(x as string | number);
const includes = (xs: unknown, x: unknown) =>
  (xs as string[]).includes(x as string);
export const requiredCategories = (r: Requirements): ComponentCategory[] => [
  ...new Set([
    ...CATEGORIES.filter((c) => c !== "GPU" || r.graphics !== "integrated"),
    ...(r.requiredCategories ?? []),
  ]),
];
export class ConstraintRegistry {
  private entries: RuleDefinition[] = [];
  register(rule: RuleDefinition) {
    if (this.entries.some((x) => x.id === rule.id))
      throw new Error("Duplicate constraint ID");
    this.entries.push(rule);
    return this;
  }
  rules() {
    return [...this.entries].sort((a, b) => a.id.localeCompare(b.id, "en"));
  }
}
function result(
  id: string,
  snapshot: Snapshot,
  status: ConstraintResult["status"],
  fields: string[],
  args: Record<string, unknown>,
  categories: ComponentCategory[],
  severity: RuleDefinition["severity"] = "error",
): ConstraintResult {
  return {
    ruleId: id,
    ruleVersion: CONSTRAINT_VERSION,
    status,
    severity,
    relatedInstallationIds: snapshot.installations
      .filter((x) => categories.includes(x.slotKey))
      .map((x) => x.id)
      .sort(),
    evidenceRefs: [
      ...new Set(
        snapshot.installations
          .filter((x) => categories.includes(x.slotKey))
          .flatMap((x) =>
            Object.values(x.componentSnapshot.specs).flatMap((v) =>
              v.state === "Known" ? v.evidenceRefs : [],
            ),
          ),
      ),
    ].sort(),
    explanationCode:
      status === "Unknown"
        ? "MISSING_SPEC"
        : status === "Incomplete"
          ? "MISSING_COMPONENTS"
          : status === "Incompatible"
            ? "CONSTRAINT_VIOLATED"
            : status === "NotApplicable"
              ? "NOT_APPLICABLE"
              : "CONSTRAINT_SATISFIED",
    explanationArgs: args,
    missingFields: fields,
    suggestedResolution:
      status === "Unknown"
        ? ["Provide required specifications"]
        : status === "Incomplete"
          ? ["Select missing components"]
          : status === "Incompatible"
            ? ["Revise requirements or related selections"]
            : [],
    scope:
      "Authored fixture rules; explicit support tables, counts and envelopes only",
  };
}
function specRule(
  id: string,
  name: string,
  paths: string[],
  predicate: (v: unknown[], s: Snapshot) => boolean,
  applicable: (s: Snapshot, r: Requirements) => boolean = () => true,
  partialPredicate?: (v: unknown[], s: Snapshot) => false | undefined,
): RuleDefinition {
  const categories = [
    ...new Set(paths.map((x) => x.split(".")[0] as ComponentCategory)),
  ];
  return {
    id,
    version: CONSTRAINT_VERSION,
    name,
    requiredFields: paths,
    relatedCategories: categories,
    type:
      categories.length === 1
        ? "Unary"
        : categories.length === 2
          ? "Binary"
          : "Global",
    severity: "error",
    sourceReference:
      "Per-field evidenceRefs; self-authored fixture specification only",
    explanationCode: id,
    evaluate(s, r, partial) {
      if (!applicable(s, r))
        return result(id, s, "NotApplicable", [], {}, categories);
      const missingCategories = categories.filter(
        (c) => !s.installations.some((x) => x.slotKey === c),
      );
      const values = paths.map((path) => {
        const [cat, key] = path.split(".");
        return value(s, cat as ComponentCategory, key);
      });
      const missing = paths.filter((_, i) => values[i] === undefined);
      const args = Object.fromEntries(
        paths.map((p, i) => [p, values[i] ?? { state: "Unknown" }]),
      );
      const selectedMissing = paths.some(
        (path, i) =>
          values[i] === undefined &&
          s.installations.some((x) => x.slotKey === path.split(".")[0]),
      );
      const knownViolation = partialPredicate?.(values, s) === false;
      const status = knownViolation
        ? "Incompatible"
        : selectedMissing
          ? "Unknown"
          : missingCategories.length
            ? partial
              ? "Incomplete"
              : "Unknown"
            : missing.length
              ? "Unknown"
              : predicate(values, s)
                ? "Compatible"
                : "Incompatible";
      return result(id, s, status, missing, args, categories);
    },
  };
}
export function constraintRegistry(): ConstraintRegistry {
  const registry = new ConstraintRegistry();
  for (const old of defaultRegistry().rules()) {
    const categories = [
      ...new Set(
        old.requiredFields.map((p) => p.split(".")[0] as ComponentCategory),
      ),
    ];
    registry.register({
      id: old.id,
      version: CONSTRAINT_VERSION,
      name: old.id,
      relatedCategories: categories,
      requiredFields: old.requiredFields,
      type: categories.length > 2 ? "Global" : "Binary",
      severity: old.severity,
      sourceReference: "Legacy fixture fields: evidenceRefs",
      explanationCode: old.explanationCode,
      evaluate(s, r, partial) {
        if (
          r.graphics === "integrated" &&
          categories.includes("GPU") &&
          !s.installations.some((x) => x.slotKey === "GPU")
        )
          return result(
            old.id,
            s,
            "NotApplicable",
            [],
            {},
            categories,
            old.severity,
          );
        const out = { ...executeRule(old, s), ruleVersion: CONSTRAINT_VERSION };
        if (
          partial &&
          out.status === "Unknown" &&
          categories.some(
            (c) => !s.installations.some((x) => x.slotKey === c),
          ) &&
          !old.requiredFields.some((path) => {
            const [cat, key] = path.split(".");
            return (
              s.installations.some((x) => x.slotKey === cat) &&
              value(s, cat as ComponentCategory, key) === undefined
            );
          })
        )
          return { ...out, status: "Incomplete" };
        return out;
      },
    });
  }
  registry.register(
    specRule(
      "V1-BIOS",
      "CPU support at explicitly installed BIOS",
      [
        "CPU.supportId",
        "Motherboard.supportedCpuIds",
        "Motherboard.biosSupportedCpuIds",
      ],
      ([cpu, support, bios]) => includes(support, cpu) && includes(bios, cpu),
      () => true,
      ([cpu, support, bios]) =>
        cpu !== undefined &&
        ((support !== undefined && !includes(support, cpu)) ||
          (bios !== undefined && !includes(bios, cpu)))
          ? false
          : undefined,
    ),
  );
  registry.register(
    specRule(
      "V1-GPU-THICKNESS",
      "GPU occupied slots",
      ["GPU.thicknessSlots", "Case.gpuSlots"],
      ([a, b]) => n(a) <= n(b),
      (s, r) =>
        r.graphics !== "integrated" ||
        s.installations.some((x) => x.slotKey === "GPU"),
    ),
  );
  registry.register(
    specRule(
      "V1-PSU-FORM",
      "PSU form factor",
      ["PSU.formFactor", "Case.supportedPsuForms"],
      ([a, b]) => includes(b, a),
    ),
  );
  registry.register(
    specRule(
      "V1-CONNECTORS",
      "Native connectors; no adapters or shared cable inference",
      [
        "Motherboard.eps8Required",
        "GPU.pcie8Required",
        "PSU.eps8Available",
        "PSU.pcie8Available",
      ],
      ([a, b, c, d]) => n(a) <= n(c) && n(b) <= n(d),
      (s, r) =>
        r.graphics !== "integrated" ||
        s.installations.some((x) => x.slotKey === "GPU"),
      ([a, b, c, d]) =>
        (a !== undefined && c !== undefined && n(a) > n(c)) ||
        (b !== undefined && d !== undefined && n(b) > n(d))
          ? false
          : undefined,
    ),
  );
  registry.register(
    specRule(
      "V1-EPS",
      "Board native EPS connectors",
      ["Motherboard.eps8Required", "PSU.eps8Available"],
      ([a, b]) => n(a) <= n(b),
    ),
  );
  registry.register(
    specRule(
      "V1-STORAGE-INTERFACE",
      "Explicit storage bus/protocol support",
      [
        "Storage.bus",
        "Storage.protocol",
        "Motherboard.supportedStorageInterfaces",
      ],
      ([a, b, c]) => includes(c, `${a}:${b}`),
    ),
  );
  registry.register(
    specRule(
      "V1-STORAGE-SLOTS",
      "Identical storage devices consume matching slots",
      [
        "Storage.bus",
        "Storage.protocol",
        "Motherboard.storageInterface",
        "Motherboard.storageSlots",
      ],
      ([a, b, c, d], s) => `${a}:${b}` === c && quantity(s, "Storage") <= n(d),
      () => true,
      ([a, b, c, d], s) =>
        (a !== undefined &&
          b !== undefined &&
          c !== undefined &&
          `${a}:${b}` !== c) ||
        (d !== undefined &&
          s.installations.some((x) => x.slotKey === "Storage") &&
          quantity(s, "Storage") > n(d))
          ? false
          : undefined,
    ),
  );
  registry.register(
    specRule(
      "V1-LANE-SHARING",
      "Explicit matching storage availability with discrete GPU populated",
      [
        "Motherboard.storageSlotsWithGpu",
        "Storage.bus",
        "Storage.protocol",
        "Motherboard.storageInterface",
        "GPU.pciePlacement",
      ],
      ([a, b, c, d, placement], s) =>
        placement === "primary" &&
        `${b}:${c}` === d &&
        quantity(s, "Storage") <= n(a),
      (s, r) =>
        r.graphics !== "integrated" ||
        s.installations.some((x) => x.slotKey === "GPU"),
    ),
  );
  registry.register(
    specRule(
      "V1-RADIATOR",
      "Explicit case GPU envelope with selected radiator profile",
      [
        "Cooler.coolerType",
        "Cooler.radiatorProfile",
        "Case.supportedRadiatorProfiles",
        "Case.maxGpuWithRadiatorUm",
        "GPU.lengthUm",
      ],
      ([, profile, profiles, max, len]) =>
        includes(profiles, profile) && n(len) <= n(max),
      (s, r) =>
        value(s, "Cooler", "coolerType") !== "air" &&
        (r.graphics !== "integrated" ||
          s.installations.some((x) => x.slotKey === "GPU")),
      ([type, profile, profiles, max, len]) =>
        type === "liquid" &&
        ((profile !== undefined &&
          profiles !== undefined &&
          !includes(profiles, profile)) ||
          (profile !== undefined &&
            profiles !== undefined &&
            includes(profiles, profile) &&
            max !== undefined &&
            len !== undefined &&
            n(len) > n(max)))
          ? false
          : undefined,
    ),
  );
  registry.register(
    specRule(
      "V1-INTEGRATED",
      "CPU graphics and board display outputs",
      ["CPU.integratedGraphics", "Motherboard.integratedDisplayOutput"],
      ([a, b]) => a === true && b === true,
      (_, r) => r.graphics === "integrated",
      ([a, b]) => (a === false || b === false ? false : undefined),
    ),
  );
  for (const [id, cat, key, req] of [
    ["V1-MIN-MEMORY", "Memory", "totalCapacityBytes", "minimumMemoryBytes"],
    ["V1-MIN-STORAGE", "Storage", "capacityBytes", "minimumStorageBytes"],
  ] as const) {
    registry.register({
      id,
      version: CONSTRAINT_VERSION,
      name: id,
      relatedCategories: [cat],
      requiredFields: [`${cat}.${key}`],
      type: "Unary",
      severity: "error",
      sourceReference: "User requirement and component field evidence",
      explanationCode: id,
      evaluate(s, r, partial) {
        const min = r[req];
        if (min === undefined)
          return result(id, s, "NotApplicable", [], {}, [cat]);
        const actual = value(s, cat, key);
        const present = s.installations.some((x) => x.slotKey === cat);
        return result(
          id,
          s,
          !present && partial
            ? "Incomplete"
            : actual === undefined
              ? "Unknown"
              : n(actual) * quantity(s, cat) >= n(min)
                ? "Compatible"
                : "Incompatible",
          actual === undefined ? [`${cat}.${key}`] : [],
          {
            minimumBytes: min,
            actualBytes:
              actual === undefined
                ? null
                : (n(actual) * quantity(s, cat)).toString(),
          },
          [cat],
        );
      },
    });
  }
  for (const id of ["V1-REQUIRED", "V1-BUDGET", "V1-LOCKS"] as const)
    registry.register({
      id,
      version: CONSTRAINT_VERSION,
      name: id,
      relatedCategories: CATEGORIES,
      requiredFields: [],
      type: "Global",
      severity: "error",
      sourceReference: "User requirements and price observation evidence",
      explanationCode: id,
      evaluate(s, r, partial) {
        if (id === "V1-REQUIRED") {
          const missing = requiredCategories(r).filter(
            (c) => !s.installations.some((x) => x.slotKey === c),
          );
          return result(
            id,
            s,
            missing.length
              ? partial
                ? "Incomplete"
                : "Incompatible"
              : "Compatible",
            missing,
            { missingCategories: missing },
            CATEGORIES,
          );
        }
        if (id === "V1-LOCKS") {
          const absent = (r.locks ?? []).filter(
            (lock) => !s.installations.some((x) => x.slotKey === lock.slotKey),
          );
          const wrong = (r.locks ?? []).filter((lock) =>
            s.installations.some(
              (x) =>
                x.slotKey === lock.slotKey &&
                (x.componentVersionId !== lock.componentVersionId ||
                  x.quantity !== lock.quantity),
            ),
          );
          return result(
            id,
            s,
            wrong.length
              ? "Incompatible"
              : absent.length
                ? partial
                  ? "Incomplete"
                  : "Incompatible"
                : "Compatible",
            [],
            { conflictingLocks: wrong, unassignedLocks: absent },
            CATEGORIES,
          );
        }
        if (r.budget === undefined)
          return result(id, s, "NotApplicable", [], {}, CATEGORIES);
        const subtotal = s.installations.reduce(
          (sum, x) =>
            sum +
            (x.priceSnapshot
              ? n(x.priceSnapshot.amountMinor) * BigInt(x.quantity)
              : 0n),
          0n,
        );
        const missing = s.installations
          .filter((x) => !x.priceSnapshot)
          .map((x) => `${x.slotKey}.price`);
        return result(
          id,
          s,
          subtotal > n(r.budget)
            ? "Incompatible"
            : missing.length
              ? "Unknown"
              : "Compatible",
          missing,
          { budget: r.budget, knownSubtotal: subtotal.toString() },
          CATEGORIES,
        );
      },
    });
  return registry;
}
export function evaluateConstraints(
  snapshot: Snapshot,
  requirements: Requirements = {},
  partial = false,
  registry = constraintRegistry(),
): ConstraintReport {
  validateInput(snapshot);
  const results = registry
    .rules()
    .map((rule) => rule.evaluate(snapshot, requirements, partial));
  const aggregateStatus =
    (
      [
        "Incompatible",
        "Unknown",
        "Incomplete",
        "Warning",
        "Compatible",
        "NotApplicable",
      ] as const
    ).find((status) => results.some((r) => r.status === status)) ??
    "NotApplicable";
  const complete = requiredCategories(requirements).every((c) =>
    snapshot.installations.some((x) => x.slotKey === c),
  );
  return {
    complete,
    aggregateStatus,
    verified:
      complete &&
      !results.some((r) =>
        ["Incompatible", "Unknown", "Incomplete"].includes(r.status),
      ),
    results,
    unknownFields: [
      ...new Set(
        results
          .filter((r) => r.status === "Unknown")
          .flatMap((r) => r.missingFields),
      ),
    ].sort(),
    limitations: [
      "Results cover the supplied versioned specifications and implemented rules only. Not a guarantee for real hardware.",
      "Native EPS8 and PCIe8 count model only; adapters, cable sharing, 12V-2x6 topology and placement are unsupported.",
      "Storage supports one explicit bus/protocol pool and identical devices, not mixed slot assignment. Lane availability and radiator envelope require explicit configuration data.",
      "BIOS uses an explicit installed-BIOS support membership table, not inferred version ordering. RAM/cooler interference and detailed geometry are unsupported.",
    ],
  };
}
export const validateBuild = evaluateConstraints;

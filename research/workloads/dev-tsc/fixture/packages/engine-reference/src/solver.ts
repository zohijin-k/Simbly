import { createHash } from "node:crypto";
import { CATEGORIES, canonical, validateComponent } from "./index.js";
import type {
  Component,
  Selection,
  Snapshot,
} from "../../contracts/src/generated.js";
import {
  constraintRegistry,
  evaluateConstraints,
  value,
} from "./constraints.js";
import { estimatePower } from "./power.js";
import {
  ENGINE_VERSION,
  CONSTRAINT_VERSION,
  OBJECTIVES,
  type Catalog,
  type Category,
  type Objective,
  type Requirements,
  type Runtime,
  type SearchCandidate,
  type SearchProblem,
  type SearchResult,
  type SearchStatistics,
  type Strategy,
} from "./domain.js";
type Choice = { selection: Selection; component: Component } | null;
type Domains = Map<Category, Choice[]>;
const decimal = (x: unknown) =>
  typeof x === "string" && /^(0|[1-9][0-9]{0,29})$/.test(x);
const count = (x: unknown) =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const extended: Record<
  string,
  "decimal" | "count" | "string" | "strings" | "boolean"
> = {
  supportId: "string",
  pciePlacement: "string",
  supportedCpuIds: "strings",
  biosSupportedCpuIds: "strings",
  thicknessSlots: "count",
  gpuSlots: "count",
  formFactor: "string",
  supportedPsuForms: "strings",
  eps8Required: "count",
  pcie8Required: "count",
  eps8Available: "count",
  pcie8Available: "count",
  supportedStorageInterfaces: "strings",
  storageInterface: "string",
  storageSlots: "count",
  storageSlotsWithGpu: "count",
  coolerType: "string",
  radiatorProfile: "string",
  supportedRadiatorProfiles: "strings",
  maxGpuWithRadiatorUm: "decimal",
  integratedGraphics: "boolean",
  integratedDisplayOutput: "boolean",
  fixtureCapability: "decimal",
  dcLoadLowerMw: "decimal",
  dcLoadUpperMw: "decimal",
  dcLoadMethod: "string",
  tgpMw: "decimal",
  tbpMw: "decimal",
};
export function validateCatalog(catalog: Catalog): void {
  if (
    !catalog ||
    catalog.schemaVersion !== "1.0.0" ||
    !["fixture", "real"].includes(catalog.dataClass) ||
    typeof catalog.datasetVersion !== "string" ||
    !catalog.datasetVersion ||
    !Array.isArray(catalog.components) ||
    catalog.components.length > 10000 ||
    !Array.isArray(catalog.prices)
  )
    throw new Error("Invalid fixture catalog");
  const ids = new Set<string>();
  for (const c of catalog.components) {
    if (
      !c?.sku ||
      !CATEGORIES.includes(c.sku.category) ||
      !c.id ||
      ids.has(c.id) ||
      c.isFixture !== (catalog.dataClass === "fixture") ||
      c.dataVersion !== catalog.datasetVersion ||
      !c.sourceRef ||
      !c.specs
    )
      throw new Error("Invalid catalog identity/version");
    ids.add(c.id);
    validateComponent(c);
    for (const [key, spec] of Object.entries(c.specs)) {
      if (
        !spec ||
        !["Known", "Unknown", "Unsupported", "NotApplicable"].includes(
          spec.state,
        )
      )
        throw new Error("Invalid SpecValue state");
      if (spec.state !== "Known") {
        if (typeof spec.reason !== "string" || !spec.reason)
          throw new Error("Missing spec reason");
        continue;
      }
      if (
        !Array.isArray(spec.evidenceRefs) ||
        !spec.evidenceRefs.length ||
        !spec.evidenceRefs.every((e) => typeof e === "string" && e)
      )
        throw new Error("Missing field evidence");
      const t = extended[key],
        v = spec.value;
      if (
        (t === "decimal" && !decimal(v)) ||
        (t === "count" && !count(v)) ||
        (t === "string" && (typeof v !== "string" || !v)) ||
        (t === "boolean" && typeof v !== "boolean") ||
        (t === "strings" &&
          (!Array.isArray(v) || !v.every((x) => typeof x === "string" && x)))
      )
        throw new Error(`Invalid specification ${key}`);
    }
    const lo = c.specs.dcLoadLowerMw,
      hi = c.specs.dcLoadUpperMw;
    if (
      lo?.state === "Known" &&
      hi?.state === "Known" &&
      BigInt(lo.value as string) > BigInt(hi.value as string)
    )
      throw new Error("Reversed power interval");
  }
  if (catalog.performanceValues) {
    if (!catalog.performanceContext)
      throw new Error("Missing workload conditions");
    for (const [id, score] of Object.entries(catalog.performanceValues))
      if (
        !catalog.components.some(
          (c) => c.id === id && c.sku.category === "CPU",
        ) ||
        !decimal(score)
      )
        throw new Error("Invalid supported performance map");
  }
  const priced = new Set<string>(),
    priceIds = new Set<string>();
  for (const p of catalog.prices) {
    if (
      !p ||
      !ids.has(p.componentVersionId) ||
      priced.has(p.componentVersionId) ||
      priceIds.has(p.id) ||
      !decimal(p.amountMinor) ||
      p.currency !== "KRW" ||
      p.isFixture !== (catalog.dataClass === "fixture") ||
      p.datasetVersion !== catalog.datasetVersion ||
      !p.sourceRef ||
      !Number.isFinite(Date.parse(p.observedAt))
    )
      throw new Error("Invalid catalog price");
    priced.add(p.componentVersionId);
    priceIds.add(p.id);
  }
}
function validateRequirements(r: Requirements, catalog: Catalog) {
  if (!r || typeof r !== "object" || Array.isArray(r))
    throw new Error("Invalid requirements");
  const allowed = [
    "ownedIds",
    "budget",
    "minimumMemoryBytes",
    "minimumStorageBytes",
    "requiredCategories",
    "locks",
    "excludedIds",
    "existing",
    "preferredManufacturers",
    "quantities",
    "graphics",
  ];
  if (Object.keys(r).some((k) => !allowed.includes(k)))
    throw new Error("Unsupported requirement");
  for (const key of [
    "budget",
    "minimumMemoryBytes",
    "minimumStorageBytes",
  ] as const)
    if (r[key] !== undefined && !decimal(r[key]))
      throw new Error(`Invalid ${key}`);
  if (
    r.graphics !== undefined &&
    !["discrete", "integrated"].includes(r.graphics)
  )
    throw new Error("Invalid graphics policy");
  if (
    r.requiredCategories !== undefined &&
    (!Array.isArray(r.requiredCategories) ||
      r.requiredCategories.some((c) => !CATEGORIES.includes(c)) ||
      new Set(r.requiredCategories).size !== r.requiredCategories.length)
  )
    throw new Error("Invalid required categories");
  for (const list of [r.excludedIds, r.preferredManufacturers])
    if (
      list !== undefined &&
      (!Array.isArray(list) ||
        list.some((x) => typeof x !== "string" || !x) ||
        new Set(list).size !== list.length)
    )
      throw new Error("Invalid ID/manufacturer list");
  if (r.excludedIds?.some((id) => !catalog.components.some((c) => c.id === id)))
    throw new Error("Unknown excluded component");
  for (const choices of [r.locks, r.existing]) {
    if (choices === undefined) continue;
    if (
      !Array.isArray(choices) ||
      new Set(choices.map((x) => x.slotKey)).size !== choices.length
    )
      throw new Error("Conflicting locks or existing selections");
    for (const x of choices) {
      const c = catalog.components.find((c) => c.id === x.componentVersionId);
      if (
        !c ||
        c.sku.category !== x.slotKey ||
        !count(x.quantity) ||
        x.quantity < 1 ||
        x.quantity > 1000 ||
        (!["Memory", "Storage"].includes(x.slotKey) && x.quantity !== 1)
      )
        throw new Error("Invalid selection");
    }
  }
  if (r.quantities !== undefined) {
    if (
      !r.quantities ||
      typeof r.quantities !== "object" ||
      Array.isArray(r.quantities)
    )
      throw new Error("Invalid quantity domains");
    for (const [cat, qs] of Object.entries(r.quantities)) {
      if (
        !CATEGORIES.includes(cat as Category) ||
        !Array.isArray(qs) ||
        !qs.length ||
        qs.length > 16 ||
        new Set(qs).size !== qs.length ||
        qs.some(
          (q) =>
            !count(q) ||
            q < 1 ||
            q > 1000 ||
            (!["Memory", "Storage"].includes(cat) && q !== 1),
        )
      )
        throw new Error("Unsupported quantity domain");
    }
  }
}
export function snapshotFromSelections(
  catalog: Catalog,
  selections: Selection[],
): Snapshot {
  return {
    schemaVersion: "1.0.0",
    dataClass: catalog.dataClass,
    catalogVersion: catalog.datasetVersion,
    priceDatasetVersion: catalog.datasetVersion,
    installations: [...selections]
      .sort((a, b) => a.slotKey.localeCompare(b.slotKey, "en"))
      .map((x) => ({
        id: "slot-" + x.slotKey,
        slotKey: x.slotKey,
        componentVersionId: x.componentVersionId,
        quantity: x.quantity,
        ...(x.owned !== undefined ? { owned: x.owned } : {}),
        componentSnapshot: catalog.components.find(
          (c) => c.id === x.componentVersionId,
        )!,
        priceSnapshot:
          catalog.prices.find(
            (p) => p.componentVersionId === x.componentVersionId,
          ) ?? null,
      })),
  };
}
export function dominates(
  a: Partial<Record<Objective, string>>,
  b: Partial<Record<Objective, string>>,
  objectives: Objective[],
): boolean {
  return (
    objectives.every((k) =>
      OBJECTIVES[k].direction === "min"
        ? BigInt(a[k]!) <= BigInt(b[k]!)
        : BigInt(a[k]!) >= BigInt(b[k]!),
    ) && objectives.some((k) => a[k] !== b[k])
  );
}
export function compareResults(
  a: SearchCandidate,
  b: SearchCandidate,
  objectives: Objective[],
): number {
  for (const key of objectives) {
    const x = BigInt(a.objectiveValues[key]!),
      y = BigInt(b.objectiveValues[key]!);
    if (x !== y)
      return (x < y ? -1 : 1) * (OBJECTIVES[key].direction === "min" ? 1 : -1);
  }
  return a.id.localeCompare(b.id, "en");
}
export async function optimizeConfiguration(
  problem: SearchProblem,
  runtime: Runtime = {},
): Promise<SearchResult> {
  const now = runtime.now ?? (() => performance.now()),
    start = now();
  const stats: SearchStatistics = {
    elapsedMs: 0,
    exploredNodes: 0,
    evaluatedCompleteAssignments: 0,
    rejectedCandidates: 0,
    propagationReductions: 0,
    constraintPruningCount: 0,
    budgetPruningCount: 0,
    boundPruningCount: 0,
    feasibleSolutionCount: 0,
    unknownAssignments: 0,
    terminationReason: "exhausted",
  };
  let strategy: Strategy = "optimized",
    objectives: Objective[] = ["cost"];
  const conflicts: SearchResult["conflicts"] = [];
  const note = (
    code: string,
    category?: Category,
    componentId?: string,
    ruleId?: string,
    fields?: string[],
  ) => {
    const match = conflicts.find(
      (x) =>
        x.code === code &&
        x.category === category &&
        x.componentId === componentId &&
        x.ruleId === ruleId,
    );
    if (match) match.count++;
    else if (conflicts.length < 128)
      conflicts.push({
        code,
        ...(category ? { category } : {}),
        ...(componentId ? { componentId } : {}),
        ...(ruleId ? { ruleId } : {}),
        ...(fields ? { fields } : {}),
        count: 1,
      });
  };
  let frontier: SearchCandidate[] = [],
    halted = false,
    coverageIncomplete = false,
    validated = false;
  const finish = (
    status: SearchResult["status"],
    complete = false,
  ): SearchResult => {
    stats.elapsedMs = Math.max(0, now() - start);
    const requestedMax = problem?.options?.maxResults;
    const max =
      typeof requestedMax === "number" &&
      requestedMax >= 1 &&
      requestedMax <= 100
        ? requestedMax
        : 10;
    const sorted = frontier.sort((a, b) => compareResults(a, b, objectives));
    const truncated = sorted.length > max;
    return {
      status,
      engineVersion: ENGINE_VERSION,
      rulesetVersion: CONSTRAINT_VERSION,
      datasetVersion: problem?.catalog?.datasetVersion ?? "unknown",
      strategy,
      objectives,
      candidates: sorted.slice(0, max),
      optimality: {
        guaranteed: status === "Optimal",
        scope:
          problem?.catalog?.dataClass === "real"
            ? "Current sourced catalog and supplied user prices, declared domains, supported empirical objective and unknown policy; not the whole market"
            : "Finite fixture catalog, declared quantity domains, requirements, objective definitions and unknown policy",
        reason:
          status === "Optimal"
            ? "Exact search exhausted with only proven-safe pruning"
            : stats.terminationReason,
      },
      searchComplete: complete,
      frontierComplete:
        complete && strategy !== "greedy" && !truncated && !coverageIncomplete,
      resultsTruncated: truncated,
      coverageIncomplete,
      statistics: stats,
      conflicts,
      limitations: [
        ...(problem?.catalog?.performanceContext &&
        objectives.includes("workloadPerformance")
          ? [problem.catalog.performanceContext]
          : []),
        "Fixture and synthetic results are not real-market recommendations or FPS predictions.",
        "No unsafe component dominance pruning; Pareto dominance applies only to complete candidates.",
        "Conflict records are bounded rejection summaries, not a minimal unsatisfiable core.",
        "Equal objective vectors retain distinct builds; result cap truncates returned frontier.",
      ],
    };
  };
  try {
    validateCatalog(problem?.catalog);
    const catalog = problem.catalog,
      r = problem.requirements ?? {},
      o = problem.options ?? {};
    validateRequirements(r, catalog);
    if (
      Object.keys(o).some(
        (k) =>
          ![
            "strategy",
            "variableOrdering",
            "unknownPolicy",
            "objectives",
            "maxTimeMs",
            "maxNodes",
            "maxResults",
          ].includes(k),
      )
    )
      throw new Error("Unsupported search option");
    strategy = o.strategy ?? "optimized";
    objectives = o.objectives ?? ["cost"];
    if (
      ![
        "exhaustive",
        "greedy",
        "backtracking",
        "forward-checking",
        "branch-bound",
        "optimized",
      ].includes(strategy) ||
      !Array.isArray(objectives) ||
      !objectives.length ||
      new Set(objectives).size !== objectives.length ||
      objectives.some((k) => !Object.hasOwn(OBJECTIVES, k))
    )
      throw new Error("Invalid strategy/objectives");
    if (
      o.unknownPolicy !== undefined &&
      !["strict", "exploratory"].includes(o.unknownPolicy)
    )
      throw new Error("Invalid unknown policy");
    if (
      o.variableOrdering !== undefined &&
      !["fixed", "mrv", "degree"].includes(o.variableOrdering)
    )
      throw new Error("Invalid ordering");
    const maxNodes = o.maxNodes ?? 100000,
      maxTime = o.maxTimeMs ?? 2000,
      maxResults = o.maxResults ?? 10;
    if (
      !count(maxNodes) ||
      maxNodes < 1 ||
      maxNodes > 1000000 ||
      typeof maxTime !== "number" ||
      !Number.isFinite(maxTime) ||
      maxTime < 0 ||
      maxTime > 30000 ||
      !count(maxResults) ||
      maxResults < 1 ||
      maxResults > 100
    )
      throw new Error("Invalid runtime limits");
    validated = true;
    const check = () => {
      if (halted) return true;
      if (runtime.isCancelled?.()) {
        stats.terminationReason = "cancelled";
        halted = true;
      } else if (now() - start >= maxTime) {
        stats.terminationReason = "deadline";
        halted = true;
      }
      return halted;
    };
    let ticks = 0;
    const cooperate = async () => {
      if (++ticks % (runtime.yieldEvery ?? 128) === 0)
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      return check();
    };
    if (check())
      return finish(
        stats.terminationReason === "cancelled" ? "Cancelled" : "Timeout",
      );
    if (r.ownedIds?.some((id) => !catalog.components.some((c) => c.id === id)))
      throw new Error("Unknown owned component");
    if (
      objectives.includes("fixtureCapability") &&
      catalog.dataClass !== "fixture"
    )
      throw new Error("Fixture objective on real data");
    const registry = constraintRegistry(),
      rules = registry.rules();
    const price = new Map(
      catalog.prices.map((p) => [p.componentVersionId, BigInt(p.amountMinor)]),
    );
    const cost = (choice: Choice) =>
      choice
        ? (price.get(choice.component.id) ?? 0n) *
          BigInt(choice.selection.quantity)
        : 0n;
    const categories = CATEGORIES.filter(
      (c) =>
        c !== "GPU" ||
        r.graphics !== "integrated" ||
        r.requiredCategories?.includes("GPU") ||
        r.locks?.some((x) => x.slotKey === "GPU"),
    );
    const domains: Domains = new Map();
    const isReference = strategy === "exhaustive";
    for (const cat of categories) {
      const choices: Choice[] = [];
      const lock = r.locks?.find((x) => x.slotKey === cat);
      if (
        lock &&
        r.quantities?.[cat] &&
        !r.quantities[cat]!.includes(lock.quantity)
      ) {
        domains.set(cat, []);
        note("LOCK_QUANTITY_DOMAIN", cat, lock.componentVersionId);
        continue;
      }
      for (const component of [...catalog.components]
        .filter((c) => c.sku.category === cat)
        .sort((a, b) => a.id.localeCompare(b.id, "en"))) {
        if (await cooperate()) break;
        const qs = lock ? [lock.quantity] : (r.quantities?.[cat] ?? [1]);
        for (const q of qs) {
          const selection = {
            slotKey: cat,
            componentVersionId: component.id,
            quantity: q,
            ...(r.ownedIds?.includes(component.id) ? { owned: true } : {}),
          };
          if (
            r.excludedIds?.includes(component.id) ||
            (lock && lock.componentVersionId !== component.id)
          ) {
            stats.rejectedCandidates++;
            note(
              r.excludedIds?.includes(component.id)
                ? "EXCLUDED"
                : "LOCK_FILTER",
              cat,
              component.id,
            );
            continue;
          }
          if (!isReference) {
            const s = snapshotFromSelections(catalog, [selection]);
            const bad = rules
              .filter(
                (rule) =>
                  rule.type === "Unary" &&
                  rule.relatedCategories.every((c) => c === cat),
              )
              .map((rule) => rule.evaluate(s, r, true))
              .find((x) => x.status === "Incompatible");
            if (bad) {
              stats.rejectedCandidates++;
              note("REQUIREMENT_FILTER", cat, component.id, bad.ruleId);
              continue;
            }
            if (
              r.budget !== undefined &&
              cost({ selection, component }) > BigInt(r.budget)
            ) {
              stats.rejectedCandidates++;
              stats.budgetPruningCount++;
              note("INDIVIDUAL_BUDGET", cat, component.id);
              continue;
            }
          }
          choices.push({ selection, component });
        }
      }
      // Value ordering only; never discard a higher-cost candidate on score grounds.
      choices.sort((a, b) =>
        cost(a) < cost(b)
          ? -1
          : cost(a) > cost(b)
            ? 1
            : canonical(a?.selection).localeCompare(
                canonical(b?.selection),
                "en",
              ),
      );
      domains.set(cat, choices);
      if (!choices.length) note("EMPTY_DOMAIN", cat);
    }
    if (check())
      return finish(
        stats.terminationReason === "cancelled" ? "Cancelled" : "Timeout",
      );
    const partialSelections = (assigned: Map<Category, Choice>) =>
      [...assigned.values()]
        .flatMap((c) => (c ? [c.selection] : []))
        .sort((a, b) => a.slotKey.localeCompare(b.slotKey, "en"));
    const partialBad = (assigned: Map<Category, Choice>) => {
      const report = evaluateConstraints(
        snapshotFromSelections(catalog, partialSelections(assigned)),
        r,
        true,
        registry,
      );
      return report.results.find((x) => x.status === "Incompatible");
    };
    const addLeaf = (assigned: Map<Category, Choice>) => {
      stats.evaluatedCompleteAssignments++;
      const selections = partialSelections(assigned),
        snapshot = snapshotFromSelections(catalog, selections),
        compatibility = evaluateConstraints(snapshot, r, false, registry);
      const bad = compatibility.results.find(
        (x) => x.status === "Incompatible",
      );
      if (bad) {
        stats.rejectedCandidates++;
        note("CONSTRAINT", undefined, undefined, bad.ruleId);
        return;
      }
      const missingPrice = snapshot.installations
        .filter((x) => !x.priceSnapshot)
        .map((x) => `${x.slotKey}.price`);
      const unknown = compatibility.results.filter(
        (x) => x.status === "Unknown",
      );
      const power = estimatePower(snapshot),
        values: Partial<Record<Objective, string>> = {};
      if (missingPrice.length) {
        stats.unknownAssignments++;
        coverageIncomplete = true;
        note("MISSING_PRICE", undefined, undefined, undefined, missingPrice);
        return;
      }
      const total = snapshot.installations
        .reduce(
          (a, x) =>
            a + BigInt(x.priceSnapshot!.amountMinor) * BigInt(x.quantity),
          0n,
        )
        .toString();
      values.cost = total;
      values.additionalCost = snapshot.installations
        .reduce(
          (a, x) =>
            a +
            (r.ownedIds?.includes(x.componentVersionId)
              ? 0n
              : BigInt(x.priceSnapshot!.amountMinor) * BigInt(x.quantity)),
          0n,
        )
        .toString();
      const cpu = selections.find((x) => x.slotKey === "CPU");
      if (
        cpu &&
        catalog.performanceContext &&
        catalog.performanceValues?.[cpu.componentVersionId]
      )
        values.workloadPerformance =
          catalog.performanceValues[cpu.componentVersionId];
      values.reuse = selections
        .filter((x) =>
          r.existing?.some(
            (e) =>
              e.slotKey === x.slotKey &&
              e.componentVersionId === x.componentVersionId &&
              e.quantity === x.quantity,
          ),
        )
        .length.toString();
      values.preference = snapshot.installations
        .filter((x) =>
          r.preferredManufacturers?.includes(
            x.componentSnapshot.sku.manufacturer,
          ),
        )
        .length.toString();
      if (power.status === "Complete")
        values.power = power.knownSubtotal!.upperMw;
      const scores = snapshot.installations.map((x) =>
        value(snapshot, x.slotKey, "fixtureCapability"),
      );
      if (scores.every((x) => typeof x === "string"))
        values.fixtureCapability = scores
          .reduce<bigint>((a, x) => a + BigInt(x as string), 0n)
          .toString();
      const missingObjectives = objectives.filter(
        (key) => values[key] === undefined,
      );
      if (unknown.length || missingObjectives.length) {
        coverageIncomplete = true;
        stats.unknownAssignments++;
        for (const x of unknown)
          note("MISSING_SPEC", undefined, undefined, x.ruleId, x.missingFields);
        if (missingObjectives.length)
          note(
            "MISSING_OBJECTIVE",
            undefined,
            undefined,
            undefined,
            missingObjectives,
          );
        if (
          (o.unknownPolicy !== "exploratory" &&
            unknown.some((x) => x.severity === "error")) ||
          missingObjectives.length
        )
          return;
      }
      stats.feasibleSolutionCount++;
      const candidate: SearchCandidate = {
        id: createHash("sha256").update(canonical(selections)).digest("hex"),
        selections,
        snapshot,
        totalPrice: total,
        objectiveValues: values,
        compatibility,
        power,
        provisional: !compatibility.verified,
        explanation: {
          code: compatibility.verified
            ? "REQUIREMENTS_SATISFIED_WITHIN_FIXTURE_SCOPE"
            : "PROVISIONAL_REQUIREMENTS_WITH_MISSING_SPEC",
          locked: r.locks ?? [],
          changedCategories: CATEGORIES.filter((cat) => {
            const previous = r.existing?.find((x) => x.slotKey === cat),
              next = selections.find((x) => x.slotKey === cat);
            return (
              previous?.componentVersionId !== next?.componentVersionId ||
              previous?.quantity !== next?.quantity
            );
          }),
          satisfiedRequirements: r,
          unknownFields: compatibility.unknownFields,
          objectiveDefinitions: OBJECTIVES,
        },
      };
      if (objectives.length === 1) {
        if (
          !frontier.length ||
          compareResults(candidate, frontier[0], objectives) < 0
        )
          frontier = [candidate];
      } else if (
        !frontier.some(
          (c) =>
            c.id === candidate.id ||
            dominates(c.objectiveValues, values, objectives),
        )
      ) {
        frontier = frontier.filter(
          (c) => !dominates(values, c.objectiveValues, objectives),
        );
        frontier.push(candidate);
      }
      if (frontier.length >= 10000) {
        stats.terminationReason = "frontier_memory_limit";
        halted = true;
      }
    };
    const forward = ["forward-checking", "optimized"].includes(strategy),
      bound = ["branch-bound", "optimized"].includes(strategy);
    const ordering =
      o.variableOrdering ?? (strategy === "optimized" ? "mrv" : "fixed");
    const degree = (cat: Category) =>
      rules.filter(
        (rule) =>
          rule.relatedCategories.includes(cat) && rule.type !== "Global",
      ).length;
    const walk = async (
      assigned: Map<Category, Choice>,
      remaining: Domains,
    ): Promise<void> => {
      if (await cooperate()) return;
      if (stats.exploredNodes >= maxNodes) {
        stats.terminationReason = "node_limit";
        halted = true;
        return;
      }
      stats.exploredNodes++;
      if (!remaining.size) {
        addLeaf(assigned);
        return;
      }
      if (!isReference) {
        const bad = partialBad(assigned);
        if (bad) {
          stats.constraintPruningCount++;
          note("PARTIAL_CONSTRAINT", undefined, undefined, bad.ruleId);
          return;
        }
      }
      if ([...remaining.values()].some((xs) => !xs.length)) {
        stats.constraintPruningCount++;
        return;
      }
      if (!isReference) {
        const current = [...assigned.values()].reduce(
          (a, c) => a + cost(c),
          0n,
        );
        const lower =
          current +
          [...remaining.values()].reduce(
            (sum, xs) =>
              sum +
              xs.reduce((a, c) => (cost(c) < a ? cost(c) : a), cost(xs[0])),
            0n,
          );
        if (r.budget !== undefined && lower > BigInt(r.budget)) {
          stats.budgetPruningCount++;
          note("BUDGET_LOWER_BOUND");
          return;
        }
        // Strictly greater preserves equal-cost builds and deterministic tie selection.
        if (
          bound &&
          objectives.length === 1 &&
          objectives[0] === "cost" &&
          frontier.length &&
          lower > BigInt(frontier[0].totalPrice)
        ) {
          stats.boundPruningCount++;
          return;
        }
      }
      const entries = [...remaining.entries()];
      entries.sort(([a, x], [b, y]) =>
        ordering === "mrv"
          ? x.length - y.length ||
            degree(b) - degree(a) ||
            a.localeCompare(b, "en")
          : ordering === "degree"
            ? degree(b) - degree(a) || a.localeCompare(b, "en")
            : categories.indexOf(a) - categories.indexOf(b),
      );
      const [cat, choices] = entries[0];
      for (const choice of choices) {
        if (await cooperate()) return;
        const next = new Map(assigned);
        next.set(cat, choice);
        const rest = new Map(remaining);
        rest.delete(cat);
        if (forward) {
          let wiped = false;
          for (const [other, xs] of rest) {
            const kept: Choice[] = [];
            for (const candidate of xs) {
              if (await cooperate()) return;
              const test = new Map(next);
              test.set(other, candidate);
              const bad = partialBad(test);
              if (bad) {
                stats.propagationReductions++;
              } else kept.push(candidate);
            }
            rest.set(other, kept);
            if (!kept.length) {
              wiped = true;
              stats.constraintPruningCount++;
              note("DOMAIN_WIPEOUT", other);
              break;
            }
          }
          if (wiped) continue;
        }
        await walk(next, rest);
        if (halted) return;
        if (strategy === "greedy") break;
      }
    };
    if (strategy === "greedy") {
      const assigned = new Map<Category, Choice>();
      for (const [cat, xs] of domains) {
        if (await cooperate()) break;
        const choice = xs.find((c) => {
          const test = new Map(assigned);
          test.set(cat, c);
          return !partialBad(test);
        });
        if (!choice) {
          note("GREEDY_DEAD_END", cat);
          break;
        }
        assigned.set(cat, choice);
        stats.exploredNodes++;
        if (stats.exploredNodes >= maxNodes) {
          stats.terminationReason = "node_limit";
          halted = true;
          break;
        }
      }
      if (!halted && assigned.size === categories.length) addLeaf(assigned);
      stats.terminationReason = halted
        ? stats.terminationReason
        : "heuristic_finished";
    } else await walk(new Map(), domains);
    if (halted)
      return finish(
        stats.terminationReason === "cancelled" ? "Cancelled" : "Timeout",
      );
    if (strategy === "greedy")
      return finish(
        frontier.length
          ? "Feasible"
          : coverageIncomplete
            ? "InsufficientData"
            : "Unresolved",
      );
    if (frontier.length) return finish("Optimal", true);
    return finish(coverageIncomplete ? "InsufficientData" : "Infeasible", true);
  } catch (error) {
    stats.terminationReason =
      error instanceof Error ? error.message : "Engine failure";
    if (!validated) {
      strategy = "optimized";
      objectives = ["cost"];
    }
    return finish(validated ? "Error" : "InvalidInput");
  }
}
export const solveConfiguration = optimizeConfiguration;
export async function exhaustiveSearch(
  problem: SearchProblem,
  runtime?: Runtime,
) {
  return optimizeConfiguration(
    { ...problem, options: { ...problem.options, strategy: "exhaustive" } },
    runtime,
  );
}

import { readFileSync, writeFileSync } from "node:fs";
const path = "datasets/schemas/contracts.schema.json",
  schema = JSON.parse(readFileSync(path, "utf8"));
const ref = (name) => ({ $ref: `#/$defs/${name}` });
const string = { type: "string" },
  bool = { type: "boolean" },
  integer = { type: "integer", minimum: 0 },
  decimal = { type: "string", pattern: "^(0|[1-9][0-9]{0,29})$" };
const array = (items) => ({ type: "array", items });
const obj = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const enums = (values) => ({ type: "string", enum: values });
const d = schema.$defs;
d.EngineObjective = enums([
  "cost",
  "fixtureCapability",
  "power",
  "reuse",
  "preference",
]);
d.EngineStrategy = enums([
  "exhaustive",
  "greedy",
  "backtracking",
  "forward-checking",
  "branch-bound",
  "optimized",
]);
d.EngineRequirements = obj(
  {
    budget: decimal,
    minimumMemoryBytes: decimal,
    minimumStorageBytes: decimal,
    requiredCategories: {
      ...array(ref("ComponentCategory")),
      uniqueItems: true,
    },
    locks: array(ref("Selection")),
    excludedIds: { ...array(string), uniqueItems: true },
    existing: array(ref("Selection")),
    preferredManufacturers: { ...array(string), uniqueItems: true },
    quantities: {
      type: "object",
      properties: Object.fromEntries(
        d.ComponentCategory.enum.map((c) => [
          c,
          {
            type: "array",
            items: { type: "integer", minimum: 1, maximum: 1000 },
            minItems: 1,
            maxItems: 16,
            uniqueItems: true,
          },
        ]),
      ),
      additionalProperties: false,
    },
    graphics: enums(["discrete", "integrated"]),
  },
  [],
);
d.EngineSearchOptions = obj(
  {
    strategy: ref("EngineStrategy"),
    variableOrdering: enums(["fixed", "mrv", "degree"]),
    unknownPolicy: enums(["strict", "exploratory"]),
    objectives: {
      ...array(ref("EngineObjective")),
      minItems: 1,
      uniqueItems: true,
    },
    maxTimeMs: { type: "number", minimum: 0, maximum: 30000 },
    maxNodes: { type: "integer", minimum: 1, maximum: 1000000 },
    maxResults: { type: "integer", minimum: 1, maximum: 100 },
  },
  [],
);
d.EngineCatalog = obj({
  schemaVersion: { const: "1.0.0" },
  dataClass: { const: "fixture" },
  datasetVersion: string,
  components: { ...array(ref("Component")), maxItems: 10000 },
  prices: array(ref("PriceObservation")),
});
d.EngineSearchProblem = obj(
  {
    catalog: ref("EngineCatalog"),
    requirements: ref("EngineRequirements"),
    options: ref("EngineSearchOptions"),
  },
  ["catalog"],
);
d.EngineConstraintResult = structuredClone(d.CompatibilityResult);
d.EngineConstraintResult.properties.status.enum.push("Incomplete");
d.EngineConstraintResult.properties.ruleVersion = string;
d.EngineConstraintResult.required.push("ruleVersion");
d.EngineConstraintReport = obj({
  complete: bool,
  aggregateStatus: enums([
    "Compatible",
    "Incompatible",
    "Warning",
    "Unknown",
    "NotApplicable",
    "Incomplete",
  ]),
  verified: bool,
  results: array(ref("EngineConstraintResult")),
  unknownFields: array(string),
  limitations: array(string),
});
const range = obj({ lowerMw: decimal, upperMw: decimal });
d.EnginePowerReport = obj({
  methodVersion: { const: "component-dc-range-v1" },
  status: enums(["Complete", "InsufficientData"]),
  inputMethod: { type: ["string", "null"] },
  knownSubtotal: { anyOf: [range, { type: "null" }] },
  methodSubtotals: array(
    obj({ method: string, lowerMw: decimal, upperMw: decimal }),
  ),
  estimatedSystemLoad: { anyOf: [range, { type: "null" }] },
  estimatedPeakLoad: { type: "null" },
  inputs: array(
    obj({
      category: ref("ComponentCategory"),
      quantity: { type: "integer", minimum: 1 },
      method: { type: ["string", "null"] },
      lowerMw: { type: ["string", "null"] },
      upperMw: { type: ["string", "null"] },
      evidenceRefs: array(string),
      cpuPowerSpecification: {},
      gpuPowerSpecification: {},
    }),
  ),
  missing: array(string),
  psuRatedCapacityMw: { type: ["string", "null"] },
  manufacturerPsuRecommendationMw: { type: ["string", "null"] },
  limitations: array(string),
});
d.EngineCandidate = obj({
  id: string,
  selections: array(ref("Selection")),
  snapshot: ref("Snapshot"),
  totalPrice: decimal,
  objectiveValues: {
    type: "object",
    properties: Object.fromEntries(
      d.EngineObjective.enum.map((k) => [k, decimal]),
    ),
    additionalProperties: false,
  },
  compatibility: ref("EngineConstraintReport"),
  power: ref("EnginePowerReport"),
  provisional: bool,
  explanation: obj({
    code: string,
    locked: array(ref("Selection")),
    changedCategories: array(ref("ComponentCategory")),
    satisfiedRequirements: ref("EngineRequirements"),
    unknownFields: array(string),
    objectiveDefinitions: {
      type: "object",
      additionalProperties: obj({
        direction: enums(["min", "max"]),
        unit: string,
        definition: string,
      }),
    },
  }),
});
d.EngineStatistics = obj({
  ...Object.fromEntries(
    [
      "exploredNodes",
      "evaluatedCompleteAssignments",
      "rejectedCandidates",
      "propagationReductions",
      "constraintPruningCount",
      "budgetPruningCount",
      "boundPruningCount",
      "feasibleSolutionCount",
      "unknownAssignments",
    ].map((k) => [k, integer]),
  ),
  elapsedMs: { type: "number", minimum: 0 },
  terminationReason: string,
});
d.EngineSearchResult = obj({
  status: enums([
    "Optimal",
    "Feasible",
    "Unresolved",
    "Infeasible",
    "Timeout",
    "Cancelled",
    "InvalidInput",
    "InsufficientData",
    "Error",
  ]),
  engineVersion: string,
  rulesetVersion: string,
  datasetVersion: string,
  strategy: ref("EngineStrategy"),
  objectives: array(ref("EngineObjective")),
  candidates: array(ref("EngineCandidate")),
  optimality: obj({ guaranteed: bool, scope: string, reason: string }),
  searchComplete: bool,
  frontierComplete: bool,
  resultsTruncated: bool,
  coverageIncomplete: bool,
  statistics: ref("EngineStatistics"),
  conflicts: array(
    obj(
      {
        code: string,
        category: ref("ComponentCategory"),
        componentId: string,
        ruleId: string,
        fields: array(string),
        count: integer,
      },
      ["code", "count"],
    ),
  ),
  limitations: array(string),
});
writeFileSync(path, JSON.stringify(schema, null, 2) + "\n");

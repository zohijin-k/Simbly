import type {
  Component,
  ComponentCategory,
  PriceObservation,
  Selection,
  Snapshot,
  CompatibilityResult,
} from "../../contracts/src/generated.js";
export const ENGINE_VERSION = "simbly-1.1.0";
export const CONSTRAINT_VERSION = "constraints-1.0.0";
export type Category = ComponentCategory;
export type Catalog = {
  schemaVersion: "1.0.0";
  dataClass: "fixture" | "real";
  datasetVersion: string;
  components: Component[];
  prices: PriceObservation[];
  performanceValues?: Record<string, string>;
  performanceContext?: string;
};
export type Requirements = {
  ownedIds?: string[];
  budget?: string;
  minimumMemoryBytes?: string;
  minimumStorageBytes?: string;
  requiredCategories?: Category[];
  locks?: Selection[];
  excludedIds?: string[];
  existing?: Selection[];
  preferredManufacturers?: string[];
  quantities?: Partial<Record<Category, number[]>>;
  graphics?: "discrete" | "integrated";
};
export const OBJECTIVES = {
  cost: {
    direction: "min",
    unit: "KRW",
    definition:
      "Complete catalog price, including reused selections; no acquisition-cost claim",
  },
  additionalCost: {
    direction: "min",
    unit: "KRW",
    definition: "Additional purchase cost; declared owned units excluded",
  },
  workloadPerformance: {
    direction: "max",
    unit: "milli samples/min",
    definition:
      "Single supported CPU scene empirical median; same conditions only",
  },
  fixtureCapability: {
    direction: "max",
    unit: "synthetic points",
    definition:
      "Sum of authored fixtureCapability values; not FPS or measured performance",
  },
  power: {
    direction: "min",
    unit: "mW DC upper",
    definition:
      "Complete same-method component DC range upper sum; not measured system peak",
  },
  reuse: {
    direction: "max",
    unit: "matching categories",
    definition: "Exact version and quantity matches to existing selections",
  },
  preference: {
    direction: "max",
    unit: "matching categories",
    definition:
      "Count of selected components from preferred manufacturers (soft objective)",
  },
} as const;
export type Objective = keyof typeof OBJECTIVES;
export type Strategy =
  | "exhaustive"
  | "greedy"
  | "backtracking"
  | "forward-checking"
  | "branch-bound"
  | "optimized";
export type SearchOptions = {
  strategy?: Strategy;
  variableOrdering?: "fixed" | "mrv" | "degree";
  unknownPolicy?: "strict" | "exploratory";
  objectives?: Objective[];
  maxTimeMs?: number;
  maxNodes?: number;
  maxResults?: number;
};
export type SearchProblem = {
  catalog: Catalog;
  requirements?: Requirements;
  options?: SearchOptions;
};
export type ConstraintStatus = CompatibilityResult["status"] | "Incomplete";
export type ConstraintResult = Omit<CompatibilityResult, "status"> & {
  status: ConstraintStatus;
  ruleVersion: string;
};
export type ConstraintReport = {
  complete: boolean;
  aggregateStatus: ConstraintStatus;
  verified: boolean;
  results: ConstraintResult[];
  unknownFields: string[];
  limitations: string[];
};
export type RuleDefinition = {
  id: string;
  version: string;
  name: string;
  relatedCategories: Category[];
  requiredFields: string[];
  type: "Unary" | "Binary" | "Global";
  severity: "error" | "warning" | "info";
  sourceReference: string;
  explanationCode: string;
  evaluate: (
    snapshot: Snapshot,
    requirements: Requirements,
    partial: boolean,
  ) => ConstraintResult;
};
export type PowerReport = {
  methodVersion: "component-dc-range-v1";
  status: "Complete" | "InsufficientData";
  inputMethod: string | null;
  knownSubtotal: { lowerMw: string; upperMw: string } | null;
  methodSubtotals: { method: string; lowerMw: string; upperMw: string }[];
  estimatedSystemLoad: { lowerMw: string; upperMw: string } | null;
  estimatedPeakLoad: null;
  inputs: {
    category: Category;
    quantity: number;
    method: string | null;
    lowerMw: string | null;
    upperMw: string | null;
    evidenceRefs: string[];
    cpuPowerSpecification: unknown;
    gpuPowerSpecification: unknown;
  }[];
  missing: string[];
  psuRatedCapacityMw: string | null;
  manufacturerPsuRecommendationMw: string | null;
  limitations: string[];
};
export type SearchCandidate = {
  id: string;
  selections: Selection[];
  snapshot: Snapshot;
  totalPrice: string;
  objectiveValues: Partial<Record<Objective, string>>;
  compatibility: ConstraintReport;
  power: PowerReport;
  provisional: boolean;
  explanation: {
    code: string;
    locked: Selection[];
    changedCategories: Category[];
    satisfiedRequirements: Requirements;
    unknownFields: string[];
    objectiveDefinitions: typeof OBJECTIVES;
  };
};
export type SearchStatistics = {
  elapsedMs: number;
  exploredNodes: number;
  evaluatedCompleteAssignments: number;
  rejectedCandidates: number;
  propagationReductions: number;
  constraintPruningCount: number;
  budgetPruningCount: number;
  boundPruningCount: number;
  feasibleSolutionCount: number;
  unknownAssignments: number;
  terminationReason: string;
};
export type SearchResult = {
  status:
    | "Optimal"
    | "Unresolved"
    | "Feasible"
    | "Infeasible"
    | "Timeout"
    | "Cancelled"
    | "InvalidInput"
    | "InsufficientData"
    | "Error";
  engineVersion: string;
  rulesetVersion: string;
  datasetVersion: string;
  strategy: Strategy;
  objectives: Objective[];
  candidates: SearchCandidate[];
  optimality: { guaranteed: boolean; scope: string; reason: string };
  searchComplete: boolean;
  frontierComplete: boolean;
  resultsTruncated: boolean;
  coverageIncomplete: boolean;
  statistics: SearchStatistics;
  conflicts: {
    code: string;
    category?: Category;
    componentId?: string;
    ruleId?: string;
    fields?: string[];
    count: number;
  }[];
  limitations: string[];
};
export type Runtime = {
  isCancelled?: () => boolean;
  now?: () => number;
  yieldEvery?: number;
};

/* Generated from contracts.schema.json. Run node scripts/generate-types.mjs. */

export type ComponentCategory = "CPU" | "GPU" | "Motherboard" | "Memory" | "Storage" | "PSU" | "Case" | "Cooler";
export type SpecValue =
  | {
      state: "Known";
      value: string | number | boolean | string[];
      /**
       * @minItems 1
       */
      evidenceRefs: string[];
    }
  | {
      state: "Unknown";
      reason: string;
    }
  | {
      state: "Unsupported";
      reason: string;
    }
  | {
      state: "NotApplicable";
      reason: string;
    };
export type EngineObjective =
  "cost" | "fixtureCapability" | "power" | "reuse" | "preference" | "additionalCost" | "workloadPerformance";
export type EngineStrategy =
  "exhaustive" | "greedy" | "backtracking" | "forward-checking" | "branch-bound" | "optimized";

export interface ContractModels {
  ComponentCategory?: ComponentCategory;
  SpecValue?: SpecValue;
  ComponentSpecification?: ComponentSpecification;
  ComponentSKU?: ComponentSKU;
  Component?: Component;
  DataSource?: DataSource;
  PriceObservation?: PriceObservation;
  BuildComponent?: BuildComponent;
  Snapshot?: Snapshot;
  Selection?: Selection;
  EvaluationContext?: EvaluationContext;
  CompatibilityRule?: CompatibilityRule;
  CompatibilityResult?: CompatibilityResult;
  CompatibilityReport?: CompatibilityReport;
  PriceReport?: PriceReport;
  Evaluation?: Evaluation;
  Build?: Build;
  BuildBranch?: BuildBranch;
  BuildRevision?: BuildRevision;
  DiffEntry?: DiffEntry;
  BuildDiff?: BuildDiff;
  ErrorResponse?: ErrorResponse;
  Dataset?: Dataset;
  EngineObjective?: EngineObjective;
  EngineStrategy?: EngineStrategy;
  EngineRequirements?: EngineRequirements;
  EngineSearchOptions?: EngineSearchOptions;
  EngineCatalog?: EngineCatalog;
  EngineSearchProblem?: EngineSearchProblem;
  EngineConstraintResult?: EngineConstraintResult;
  EngineConstraintReport?: EngineConstraintReport;
  EnginePowerReport?: EnginePowerReport;
  EngineCandidate?: EngineCandidate;
  EngineStatistics?: EngineStatistics;
  EngineSearchResult?: EngineSearchResult;
  UserPrice?: UserPrice;
}
export interface ComponentSpecification {
  [k: string]: SpecValue;
}
export interface ComponentSKU {
  id: string;
  category: ComponentCategory;
  manufacturer: string;
  mpn: string;
  displayName: string;
  chipFamilyId: string;
}
export interface Component {
  id: string;
  sku: ComponentSKU;
  dataVersion: string;
  sourceRef: string;
  isFixture: boolean;
  specs: ComponentSpecification;
  quality?: {
    [k: string]: unknown;
  };
  provenance?: {
    [k: string]: unknown;
  };
}
export interface DataSource {
  id: string;
  title: string;
  dataClass: "fixture" | "real";
  attribution: string;
  createdAt: string;
  rights: {
    store: true;
    derive: true;
    redistribute: true;
  };
}
export interface PriceObservation {
  id: string;
  componentVersionId: string;
  amountMinor: string;
  currency: "KRW";
  sourceRef: string;
  observedAt: string;
  datasetVersion: string;
  isFixture: boolean;
  taxScope: "fixture-inclusive" | "user-unspecified";
  shippingScope: "excluded";
  priceType?: "UserEntered" | "Reference" | "RetailerQuote" | "MSRP" | "Live" | "Historical";
  availability?: "Unknown" | "Available" | "Unavailable";
  validUntil?: string | null;
  shippingMinor?: string;
}
export interface BuildComponent {
  id: string;
  slotKey: ComponentCategory;
  componentVersionId: string;
  componentSnapshot: Component;
  priceSnapshot: PriceObservation | null;
  quantity: number;
  owned?: boolean;
}
export interface Snapshot {
  schemaVersion: "1.0.0";
  dataClass: "fixture" | "real";
  catalogVersion: string;
  priceDatasetVersion: string;
  /**
   * @maxItems 8
   */
  installations: BuildComponent[];
  benchmarkDatasetVersion?: string;
}
export interface Selection {
  slotKey: ComponentCategory;
  componentVersionId: string;
  quantity: number;
  owned?: boolean;
  userPrice?: UserPrice;
}
export interface UserPrice {
  amountMinor: string;
  observedAt: string;
}
export interface EvaluationContext {
  schemaVersion: "1.0.0";
  engineVersion: string;
  rulesetVersion: string;
  catalogVersion: string;
  priceDatasetVersion: string;
  inputHash: string;
  evaluatedAt: string;
}
export interface CompatibilityRule {
  id: string;
  version: string;
  requiredFields: string[];
  severity: "info" | "warning" | "error";
  explanationCode: string;
}
export interface CompatibilityResult {
  ruleId: string;
  status: "Compatible" | "Incompatible" | "Warning" | "Unknown" | "NotApplicable";
  severity: "info" | "warning" | "error";
  relatedInstallationIds: string[];
  evidenceRefs: string[];
  explanationCode: string;
  explanationArgs: {
    [k: string]: unknown;
  };
  missingFields: string[];
  suggestedResolution: string[];
  scope: string;
}
export interface CompatibilityReport {
  complete: boolean;
  aggregateStatus: "Compatible" | "Incompatible" | "Warning" | "Unknown" | "NotApplicable";
  results: CompatibilityResult[];
  coverage: {
    applicable: number;
    known: number;
    unknown: number;
    notApplicable: number;
  };
  limitations: string[];
}
export interface PriceReport {
  knownSubtotal: string;
  currency: "KRW";
  missing: string[];
  isComplete: boolean;
  isFixture: boolean;
}
export interface Evaluation {
  context: EvaluationContext;
  compatibility: CompatibilityReport;
  price: PriceReport;
  performance?: {
    [k: string]: unknown;
  }[];
  additionalPurchase?: {
    [k: string]: unknown;
  };
}
export interface Build {
  id: string;
  name: string;
  createdAt: string;
}
export interface BuildBranch {
  id: string;
  buildId: string;
  name: string;
  baseRevisionId: string;
  headRevisionId: string;
  createdAt: string;
}
export interface BuildRevision {
  id: string;
  buildId: string;
  branchId: string;
  parentRevisionId: string | null;
  createdAt: string;
  message: string;
  contentHash: string;
  snapshot: Snapshot;
  evaluation: Evaluation;
}
export interface DiffEntry {
  slotKey: ComponentCategory;
  before: BuildComponent | null;
  after: BuildComponent | null;
}
export interface BuildDiff {
  mode: "Historical";
  dataClass: "fixture" | "real";
  added: DiffEntry[];
  removed: DiffEntry[];
  replaced: DiffEntry[];
  unchanged: DiffEntry[];
  costDelta: string | null;
  costDeltaReason: string | null;
  compatibilityDelta: {
    ruleId: string;
    before: string;
    after: string;
  }[];
  contextChanged: boolean;
  limitations: string[];
}
export interface ErrorResponse {
  code: string;
  message: string;
  fieldErrors: {
    path: string;
    code: string;
  }[];
  requestId: string;
  retryable: boolean;
}
export interface Dataset {
  schemaVersion: "1.0.0";
  datasetVersion: string;
  dataClass: "fixture" | "real";
  sources: DataSource[];
  components: Component[];
  prices: PriceObservation[];
  scenarios: {
    [k: string]: Selection[];
  };
}
export interface EngineRequirements {
  budget?: string;
  minimumMemoryBytes?: string;
  minimumStorageBytes?: string;
  requiredCategories?: ComponentCategory[];
  locks?: Selection[];
  excludedIds?: string[];
  existing?: Selection[];
  preferredManufacturers?: string[];
  quantities?: {
    /**
     * @minItems 1
     * @maxItems 16
     */
    CPU?: number[];
    /**
     * @minItems 1
     * @maxItems 16
     */
    GPU?: number[];
    /**
     * @minItems 1
     * @maxItems 16
     */
    Motherboard?: number[];
    /**
     * @minItems 1
     * @maxItems 16
     */
    Memory?: number[];
    /**
     * @minItems 1
     * @maxItems 16
     */
    Storage?: number[];
    /**
     * @minItems 1
     * @maxItems 16
     */
    PSU?: number[];
    /**
     * @minItems 1
     * @maxItems 16
     */
    Case?: number[];
    /**
     * @minItems 1
     * @maxItems 16
     */
    Cooler?: number[];
  };
  graphics?: "discrete" | "integrated";
  ownedIds?: string[];
}
export interface EngineSearchOptions {
  strategy?: EngineStrategy;
  variableOrdering?: "fixed" | "mrv" | "degree";
  unknownPolicy?: "strict" | "exploratory";
  /**
   * @minItems 1
   */
  objectives?: EngineObjective[];
  maxTimeMs?: number;
  maxNodes?: number;
  maxResults?: number;
}
export interface EngineCatalog {
  schemaVersion: "1.0.0";
  dataClass: "fixture" | "real";
  datasetVersion: string;
  /**
   * @maxItems 10000
   */
  components: Component[];
  prices: PriceObservation[];
  performanceValues?: {
    [k: string]: string;
  };
  performanceContext?: string;
}
export interface EngineSearchProblem {
  catalog: EngineCatalog;
  requirements?: EngineRequirements;
  options?: EngineSearchOptions;
}
export interface EngineConstraintResult {
  ruleId: string;
  status: "Compatible" | "Incompatible" | "Warning" | "Unknown" | "NotApplicable" | "Incomplete";
  severity: "info" | "warning" | "error";
  relatedInstallationIds: string[];
  evidenceRefs: string[];
  explanationCode: string;
  explanationArgs: {
    [k: string]: unknown;
  };
  missingFields: string[];
  suggestedResolution: string[];
  scope: string;
  ruleVersion: string;
}
export interface EngineConstraintReport {
  complete: boolean;
  aggregateStatus: "Compatible" | "Incompatible" | "Warning" | "Unknown" | "NotApplicable" | "Incomplete";
  verified: boolean;
  results: EngineConstraintResult[];
  unknownFields: string[];
  limitations: string[];
}
export interface EnginePowerReport {
  methodVersion: "component-dc-range-v1";
  status: "Complete" | "InsufficientData";
  inputMethod: string | null;
  knownSubtotal: {
    lowerMw: string;
    upperMw: string;
  } | null;
  methodSubtotals: {
    method: string;
    lowerMw: string;
    upperMw: string;
  }[];
  estimatedSystemLoad: {
    lowerMw: string;
    upperMw: string;
  } | null;
  estimatedPeakLoad: null;
  inputs: {
    category: ComponentCategory;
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
}
export interface EngineCandidate {
  id: string;
  selections: Selection[];
  snapshot: Snapshot;
  totalPrice: string;
  objectiveValues: {
    cost?: string;
    fixtureCapability?: string;
    power?: string;
    reuse?: string;
    preference?: string;
    additionalCost?: string;
    workloadPerformance?: string;
  };
  compatibility: EngineConstraintReport;
  power: EnginePowerReport;
  provisional: boolean;
  explanation: {
    code: string;
    locked: Selection[];
    changedCategories: ComponentCategory[];
    satisfiedRequirements: EngineRequirements;
    unknownFields: string[];
    objectiveDefinitions: {
      [k: string]: {
        direction: "min" | "max";
        unit: string;
        definition: string;
      };
    };
  };
}
export interface EngineStatistics {
  exploredNodes: number;
  evaluatedCompleteAssignments: number;
  rejectedCandidates: number;
  propagationReductions: number;
  constraintPruningCount: number;
  budgetPruningCount: number;
  boundPruningCount: number;
  feasibleSolutionCount: number;
  unknownAssignments: number;
  elapsedMs: number;
  terminationReason: string;
}
export interface EngineSearchResult {
  status:
    | "Optimal"
    | "Feasible"
    | "Unresolved"
    | "Infeasible"
    | "Timeout"
    | "Cancelled"
    | "InvalidInput"
    | "InsufficientData"
    | "Error";
  engineVersion: string;
  rulesetVersion: string;
  datasetVersion: string;
  strategy: EngineStrategy;
  objectives: EngineObjective[];
  candidates: EngineCandidate[];
  optimality: {
    guaranteed: boolean;
    scope: string;
    reason: string;
  };
  searchComplete: boolean;
  frontierComplete: boolean;
  resultsTruncated: boolean;
  coverageIncomplete: boolean;
  statistics: EngineStatistics;
  conflicts: {
    code: string;
    category?: ComponentCategory;
    componentId?: string;
    ruleId?: string;
    fields?: string[];
    count: number;
  }[];
  limitations: string[];
}

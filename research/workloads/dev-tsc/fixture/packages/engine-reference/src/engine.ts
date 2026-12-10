/** Simbly Engine v1 public API. No UI, HTTP, database or file dependencies. */
export * from "./domain.js";
export {
  ConstraintRegistry,
  constraintRegistry,
  evaluateConstraints,
  validateBuild,
} from "./constraints.js";
export { estimatePower } from "./power.js";
export {
  optimizeConfiguration,
  solveConfiguration,
  exhaustiveSearch,
  validateCatalog,
  snapshotFromSelections,
  dominates,
  compareResults,
} from "./solver.js";
export { diff as compareBuilds } from "./index.js";

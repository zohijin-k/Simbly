# Case Study 1 · Constraint Solver

The problem is a finite hardware CSP: each required category is a variable, its candidate component-version/quantity
pairs form a domain, and compatibility/budget/locks/capacity are constraints. Unknown evidence remains a separate state.
For one cost objective minimize Σ price_i × quantity_i over admissible assignments; multiple objectives retain complete
candidate vectors using Pareto dominance. Additional purchase cost excludes owned selections without changing system value.

The independent oracle enumerates every structural Cartesian leaf and runs the full validator. Backtracking removes
partial known violations; forward checking tests remaining candidates and copies domain state for restoration. MRV uses
remaining-domain size and deterministic degree/name tie breaking. A budget lower bound sums current cost plus remaining
minimum nonnegative prices. Incumbent pruning is permitted only for single cost, strictly worse lower bounds, preserving
cost ties. No unsafe throughput bound or per-SKU dominance is introduced for new performance objectives.

Optimal means a completed exact search over the fixed supplied model/domain/unknown policy, subject to output/frontier
completeness. It does not mean every real hardware fact is verified. Greedy returns Feasible/Unresolved rather than an
optimality/infeasibility proof. Deadline/node/cancellation/frontier limits retain reason and incumbent where available.

Measured evidence: original 315 synthetic runs, 9 datasets × 7 strategies × 5 repeats, in the
[benchmark report](../BENCHMARK_REPORT.md). Small exhaustive p50 30.04 ms/511 nodes versus optimized 6.23 ms/17 nodes.
On unknown or multi-objective data forward-checking overhead can make optimized slower. Large exhaustive times out at
300 ms; comparing it with completed B&B is not an exact universal speedup. Differential tests check selected candidates
and objective values against exhaustive search, including cost/additional-cost/CPU-throughput combinations.

Implementation: `packages/engine-reference/src/solver.ts`, `constraints.ts`, `domain.ts`; external framework solvers are
not used. Worst-case search remains exponential. One storage pool, native EPS8/PCIe8, no modern cable topology or
physical-placement search limit model coverage. [Algorithm contract](../../algorithms/ENGINE_V1.md) records precise counters.

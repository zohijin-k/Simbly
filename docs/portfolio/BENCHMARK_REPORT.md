# Solver Benchmark Presentation

Original Phase 3 measurements; no new timed runs are mixed into this report. Synthetic data only.

[Full original table](../../benchmarks/phase3/SUMMARY.md) · [raw JSON](../../benchmarks/phase3/raw.json) · [raw CSV](../../benchmarks/phase3/raw.csv) · [latency SVG](../../benchmarks/phase3/latency.svg).

9 datasets × 7 actual strategy variants × 5 measured repeats = **315 runs**. Each variant has 1 warmup.
Nearest-rank p50/p95; with n=5 p95 is the observed maximum. 300ms cooperative deadline and 100,000 nodes include preprocessing/yields, exclude CLI cold-start/HTTP/DB. Fixed generator seed 20261126; execution order/JIT/cache effects are not isolated.

| Dataset | Strategy | p50 ms | p95 ms | Nodes p50 | Pruning p50 | Status | Gap |
|---|---|---:|---:|---:|---:|---|---:|
|small|exhaustive|30.04|32.16|511|0|Optimal|0|
|small|greedy|0.68|0.91|8|0|Feasible|0|
|small|backtracking|42.38|44.28|511|0|Optimal|0|
|small|forward-checking|94.58|96.28|511|0|Optimal|0|
|small|mrv-forward|93.14|116.05|511|0|Optimal|0|
|small|branch-bound|0.77|0.89|17|7|Optimal|0|
|small|optimized|6.23|6.40|17|7|Optimal|0|
|dense|exhaustive|27.21|27.60|511|0|Optimal|0|
|dense|greedy|0.51|0.57|8|0|Feasible|0|
|dense|backtracking|37.61|38.67|511|0|Optimal|0|
|dense|forward-checking|90.36|112.30|511|0|Optimal|0|
|dense|mrv-forward|90.86|103.32|511|0|Optimal|0|
|dense|branch-bound|0.75|0.83|17|7|Optimal|0|
|dense|optimized|6.11|6.14|17|7|Optimal|0|
|sparse|exhaustive|24.72|25.42|511|0|Optimal|0|
|sparse|greedy|0.45|0.51|8|0|Feasible|0|
|sparse|backtracking|19.01|19.28|263|4|Optimal|0|
|sparse|forward-checking|45.41|45.89|259|2|Optimal|0|
|sparse|mrv-forward|45.68|46.64|257|2|Optimal|0|
|sparse|branch-bound|0.71|0.72|17|7|Optimal|0|
|sparse|optimized|5.52|5.63|16|8|Optimal|0|
|tight-budget|exhaustive|22.84|23.64|511|0|Infeasible|None|
|tight-budget|greedy|0.48|0.54|7|0|Unresolved|None|
|tight-budget|backtracking|0.09|0.10|1|1|Infeasible|None|
|tight-budget|forward-checking|0.08|0.08|1|1|Infeasible|None|
|tight-budget|mrv-forward|0.09|0.19|1|1|Infeasible|None|
|tight-budget|branch-bound|0.08|0.09|1|1|Infeasible|None|
|tight-budget|optimized|0.09|0.09|1|1|Infeasible|None|
|locked|exhaustive|13.83|14.24|257|0|Optimal|0|
|locked|greedy|0.47|0.50|8|0|Feasible|0|
|locked|backtracking|18.95|19.59|257|0|Optimal|0|
|locked|forward-checking|48.13|53.05|257|0|Optimal|0|
|locked|mrv-forward|44.62|44.87|256|0|Optimal|0|
|locked|branch-bound|0.74|0.85|16|6|Optimal|0|
|locked|optimized|5.69|6.59|16|6|Optimal|0|
|unknown|exhaustive|24.21|24.59|511|0|InsufficientData|None|
|unknown|greedy|0.51|0.56|8|0|InsufficientData|None|
|unknown|backtracking|34.92|36.19|511|0|InsufficientData|None|
|unknown|forward-checking|86.60|91.12|511|0|InsufficientData|None|
|unknown|mrv-forward|86.65|89.15|511|0|InsufficientData|None|
|unknown|branch-bound|35.26|35.55|511|0|InsufficientData|None|
|unknown|optimized|86.03|87.58|511|0|InsufficientData|None|
|infeasible|exhaustive|23.46|24.41|511|0|Infeasible|None|
|infeasible|greedy|0.20|0.23|2|0|Unresolved|None|
|infeasible|backtracking|0.55|0.65|15|8|Infeasible|None|
|infeasible|forward-checking|0.31|0.33|1|6|Infeasible|None|
|infeasible|mrv-forward|0.21|0.22|1|6|Infeasible|None|
|infeasible|branch-bound|0.53|0.54|15|8|Infeasible|None|
|infeasible|optimized|0.21|0.22|1|6|Infeasible|None|
|multi-objective|exhaustive|27.99|28.08|511|0|Optimal|None|
|multi-objective|greedy|0.47|0.48|8|0|Feasible|None|
|multi-objective|backtracking|37.63|38.96|511|0|Optimal|None|
|multi-objective|forward-checking|87.50|90.14|511|0|Optimal|None|
|multi-objective|mrv-forward|88.88|93.36|511|0|Optimal|None|
|multi-objective|branch-bound|37.59|41.51|511|0|Optimal|None|
|multi-objective|optimized|89.79|93.27|511|0|Optimal|None|
|large|exhaustive|300.05|300.67|3920|0|Timeout|0|
|large|greedy|0.66|0.74|8|0|Feasible|0|
|large|backtracking|300.05|300.07|3748|0|Timeout|0|
|large|forward-checking|300.04|300.27|2009|0|Timeout|0|
|large|mrv-forward|300.03|300.89|2015|0|Timeout|0|
|large|branch-bound|6.53|6.79|97|77|Optimal|0|
|large|optimized|185.47|186.66|97|77|Optimal|0|

## Interpretation

Small optimized versus exhaustive: p50 6.23 versus 30.04ms and 17 versus 511 visited nodes. The comparison applies to that exact synthetic workload and process. Forward checking adds repeated rule evaluation and may be slower than exhaustive on dense/unknown/multi-objective workloads. Greedy does not prove optimality. Large exhaustive timed out; do not compute a completion speedup against its truncated search.

Gap is computed only for same-dataset single-cost runs where an exact strategy completed. Unknown strict returns InsufficientData with no fabricated objective. Full correctness uses exhaustive differential and independent oracle tests; a table of matching scores alone is not a general proof.

![Original node counts, selected strategies](nodes.svg)

## Recorded environment

```json
{
  "recordedAt": "2026-11-25T15:38:58.946Z",
  "platform": "darwin",
  "release": "25.6.0",
  "architecture": "arm64",
  "cpu": "Apple M2",
  "logicalCpus": 8,
  "totalMemoryBytes": 17179869184,
  "node": "v26.13.1",
  "v8": "14.6.202.34-node.40",
  "typescript": "5.9.3",
  "engineVersion": "simbly-1.0.0",
  "compiledCoreSha256": "9ff5c8e4c6f20f159882cc47aa3e4a5fcb01e4ceb4fb9b9d1e4790255d5471ff",
  "generatorSha256": "d755bbc26f72a0fb455d64153808e45fd68270e5ef6c860ffa0e41d1c877d415",
  "build": "tsc ES2022, no instrumentation",
  "nodeEnv": "production",
  "repeats": 5,
  "warmups": 1,
  "timeLimitMs": 300,
  "nodeLimit": 100000,
  "clock": "performance.now monotonic",
  "memoryUsage": "not reported: shared-process heap and GC do not isolate algorithm memory",
  "concurrency": 1,
  "externalSolver": "not installed or used"
}
```

The original core version is simbly-1.0.0; current core is simbly-1.1.0. These are historical measurements, not a newly benchmarked current release.
No new memory/cold-start/end-to-end throughput or market-wide capacity claim is made.

Reproduce a **new, separate** run by copying the source to a disposable workspace, building core, then `NODE_ENV=production npm run benchmark:engine`. The existing benchmark script writes benchmarks/phase3; preserve the originals before reproducing. Do not overwrite historical evidence in this workspace.

[Synthetic manifest](../../datasets/synthetic/manifest.json) pins sizes/seeds. [Algorithm contract](../algorithms/ENGINE_V1.md) defines nodes/pruning/termination precisely.

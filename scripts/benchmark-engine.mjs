import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { ENGINE_VERSION } from "../packages/engine-reference/dist/engine-reference/src/domain.js";
import os from "node:os";
import { generateDataset, DATASET_TYPES } from "./synthetic-datasets.mjs";
import { optimizeConfiguration } from "../packages/engine-reference/dist/engine-reference/src/solver.js";
const out = "benchmarks/phase3";
mkdirSync(out, { recursive: true });
const repeats = 5,
  warmups = 1,
  timeLimitMs = 300,
  nodeLimit = 100000;
const variants = [
  ["exhaustive", "exhaustive", "fixed"],
  ["greedy", "greedy", "fixed"],
  ["backtracking", "backtracking", "fixed"],
  ["forward-checking", "forward-checking", "fixed"],
  ["mrv-forward", "forward-checking", "mrv"],
  ["branch-bound", "branch-bound", "fixed"],
  ["optimized", "optimized", "mrv"],
];
const environment = {
  recordedAt: new Date().toISOString(),
  platform: os.platform(),
  release: os.release(),
  architecture: os.arch(),
  cpu: os.cpus()[0]?.model,
  logicalCpus: os.cpus().length,
  totalMemoryBytes: os.totalmem(),
  node: process.version,
  v8: process.versions.v8,
  typescript: JSON.parse(
    readFileSync(
      new URL("../node_modules/typescript/package.json", import.meta.url),
      "utf8",
    ),
  ).version,
  engineVersion: ENGINE_VERSION,
  compiledCoreSha256: createHash("sha256")
    .update(
      ["index", "domain", "constraints", "power", "solver", "engine"]
        .map((name) =>
          readFileSync(
            new URL(
              `../packages/engine-reference/dist/engine-reference/src/${name}.js`,
              import.meta.url,
            ),
            "utf8",
          ),
        )
        .join("\n"),
    )
    .digest("hex"),
  generatorSha256: createHash("sha256")
    .update(readFileSync(new URL("./synthetic-datasets.mjs", import.meta.url)))
    .digest("hex"),
  build: "tsc ES2022, no instrumentation",
  nodeEnv: process.env.NODE_ENV ?? null,
  repeats,
  warmups,
  timeLimitMs,
  nodeLimit,
  clock: "performance.now monotonic",
  memoryUsage:
    "not reported: shared-process heap and GC do not isolate algorithm memory",
  concurrency: 1,
  externalSolver: "not installed or used",
};
const rows = [];
for (const kind of DATASET_TYPES) {
  process.stderr.write(`Benchmark ${kind}\n`);
  for (const [algorithm, strategy, variableOrdering] of variants) {
    const p = generateDataset(kind);
    p.options = {
      ...p.options,
      strategy,
      variableOrdering,
      maxTimeMs: timeLimitMs,
      maxNodes: nodeLimit,
      maxResults: 100,
    };
    for (let i = -warmups; i < repeats; i++) {
      const r = await optimizeConfiguration(p);
      if (i >= 0)
        rows.push({
          dataset: kind,
          datasetVersion: p.catalog.datasetVersion,
          components: p.catalog.components.length,
          algorithm,
          repeat: i,
          objectives: p.options.objectives,
          status: r.status,
          optimal: r.optimality.guaranteed,
          searchComplete: r.searchComplete,
          frontierComplete: r.frontierComplete,
          coverageIncomplete: r.coverageIncomplete,
          incumbentObjectiveValues: r.candidates[0]?.objectiveValues ?? null,
          returnedResults: r.candidates.length,
          ...r.statistics,
        });
    }
  }
}
for (const row of rows) {
  const exact = rows.find(
    (x) =>
      x.dataset === row.dataset &&
      x.optimal &&
      x.objectives.length === 1 &&
      x.objectives[0] === "cost" &&
      x.incumbentObjectiveValues,
  );
  row.optimalityGap =
    exact &&
    row.incumbentObjectiveValues &&
    Number(exact.incumbentObjectiveValues.cost) > 0
      ? (Number(row.incumbentObjectiveValues.cost) -
          Number(exact.incumbentObjectiveValues.cost)) /
        Number(exact.incumbentObjectiveValues.cost)
      : null;
}
const q = (xs, p) =>
  [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length * p) - 1)];
const summaries = DATASET_TYPES.flatMap((dataset) =>
  variants.map(([algorithm]) => {
    const xs = rows.filter(
      (r) => r.dataset === dataset && r.algorithm === algorithm,
    );
    return {
      dataset,
      algorithm,
      p50Ms: q(
        xs.map((x) => x.elapsedMs),
        0.5,
      ),
      p95Ms: q(
        xs.map((x) => x.elapsedMs),
        0.95,
      ),
      p50Nodes: q(
        xs.map((x) => x.exploredNodes),
        0.5,
      ),
      p50Leaves: q(
        xs.map((x) => x.evaluatedCompleteAssignments),
        0.5,
      ),
      p50Pruning: q(
        xs.map(
          (x) =>
            x.constraintPruningCount +
            x.budgetPruningCount +
            x.boundPruningCount +
            x.propagationReductions,
        ),
        0.5,
      ),
      timeoutFrequency:
        xs.filter((x) => x.status === "Timeout").length / repeats,
      statuses: [...new Set(xs.map((x) => x.status))].join("/"),
      objectiveValue: xs[0].incumbentObjectiveValues,
      optimalityGap: xs[0].optimalityGap,
    };
  }),
);
writeFileSync(
  `${out}/raw.json`,
  JSON.stringify({ environment, rows }, null, 2) + "\n",
);
const columns = [
  "dataset",
  "algorithm",
  "repeat",
  "status",
  "optimal",
  "elapsedMs",
  "exploredNodes",
  "evaluatedCompleteAssignments",
  "rejectedCandidates",
  "propagationReductions",
  "constraintPruningCount",
  "budgetPruningCount",
  "boundPruningCount",
  "feasibleSolutionCount",
  "unknownAssignments",
  "terminationReason",
  "optimalityGap",
];
writeFileSync(
  `${out}/raw.csv`,
  columns.join(",") +
    "\n" +
    rows
      .map((row) => columns.map((k) => JSON.stringify(row[k] ?? "")).join(","))
      .join("\n") +
    "\n",
);
writeFileSync(
  `${out}/summary.json`,
  JSON.stringify({ environment, summaries }, null, 2) + "\n",
);
let md =
  "# Phase 3 algorithm benchmark\n\nLocal authored synthetic data only. Measurements are not real-market catalog performance.\n\n`NODE_ENV=production npm run benchmark:engine` after `npm run build:core`. Fixed seed 20261126; each variant has 1 warm-up and 5 measured runs, sequentially. p50/p95 use nearest rank; n=5 makes p95 the observed maximum. 300 ms cooperative deadline and 100000 node cap, including preprocessing. Timing includes cooperative event-loop yields, excludes CLI cold start, JSON IO, HTTP and database. JIT/cache/order effects are not isolated.\n\n";
md +=
  "|Dataset|Algorithm|p50 ms|p95 ms|Nodes p50|Leaves p50|Pruning p50|Timeout rate|Status|\n|---|---|---:|---:|---:|---:|---:|---:|---|\n";
md += summaries
  .map(
    (x) =>
      `|${x.dataset}|${x.algorithm}|${x.p50Ms.toFixed(2)}|${x.p95Ms.toFixed(2)}|${x.p50Nodes}|${x.p50Leaves}|${x.p50Pruning}|${x.timeoutFrequency}|${x.statuses}|`,
  )
  .join("\n");
md +=
  "\n\n[Raw JSON](raw.json) · [CSV](raw.csv) · [Environment and objective values](summary.json) · [Latency chart](latency.svg) · [Dataset manifest](../../datasets/synthetic/manifest.json)\n\nUnknown strict runs intentionally return InsufficientData, without a fabricated objective. Gap is computed only for the single cost objective where an exact algorithm completed on the same dataset; otherwise null. Individual raw run gaps are stored in raw.json. Large exhaustive runs are deadline-limited. No AC-3, unsafe component dominance, normalized weighted score, memory benchmark, cold-start benchmark or external general-purpose solver comparison is claimed.\n";
writeFileSync(`${out}/SUMMARY.md`, md);
const width = 1080,
  rowHeight = 27,
  height = 100 + summaries.length * rowHeight,
  max = Math.max(...summaries.map((x) => x.p50Ms));
const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" role="img"><title>Synthetic solver latency, p50 milliseconds</title><rect width="100%" height="100%" fill="#fafcf9"/><g font-family="sans-serif" fill="#17261d"><text x="24" y="32" font-size="21">Synthetic solver latency · p50 milliseconds</text><text x="24" y="55" font-size="12">5 runs after 1 warm-up; 300 ms cooperative limit; local fixtures only</text>${summaries.map((r, i) => `<text x="24" y="${90 + i * rowHeight}" font-size="12">${escape(r.dataset + " / " + r.algorithm)}</text><rect x="275" y="${76 + i * rowHeight}" width="${Math.max(1, (r.p50Ms / max) * 620)}" height="18" fill="${r.timeoutFrequency ? "#bd8845" : "#487a5a"}"/><text x="${287 + (r.p50Ms / max) * 620}" y="${90 + i * rowHeight}" font-size="12">${r.p50Ms.toFixed(2)}${r.timeoutFrequency ? " (limited)" : ""}</text>`).join("")}</g></svg>`;
writeFileSync(`${out}/latency.svg`, svg);
process.stdout.write(
  JSON.stringify({ output: out, runs: rows.length, environment }) + "\n",
);

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { evaluate, diff } from "./index.js";
import { optimizeConfiguration, validateCatalog } from "./solver.js";
import { evaluateConstraints } from "./constraints.js";
import { estimatePower } from "./power.js";
import { estimatePerformance, supportedWorkloads } from "./performance.js";
import { checkGeometry } from "./geometry.js";
import { createHash } from "node:crypto";
const loadPerformance = (version: string) => {
  if (!/^blender-[a-zA-Z0-9.-]+$/.test(version))
    throw new Error("Unknown benchmark version");
  return JSON.parse(
    readFileSync(
      new URL(
        `../../../../../datasets/benchmarks/${version}.profiles.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
};
// IO and schema validation stay in this adapter; core operations do not read files.
const { validateContract } = await import(
  "../../../../../scripts/schema.mjs" as string
);
let cancelled = false;
process.on("SIGTERM", () => {
  cancelled = true;
});
process.on("SIGINT", () => {
  cancelled = true;
});
try {
  const args = process.argv.slice(2);
  if (args[0] === "benchmark") {
    await import("../../../../../scripts/benchmark-engine.mjs" as string);
  } else {
    let request;
    if (args[0] === "catalog")
      request = {
        operation: "catalog",
        catalog: JSON.parse(readFileSync(args[1], "utf8")),
      };
    else if (["solve", "optimize"].includes(args[0]))
      request = {
        operation: args[0],
        problem: JSON.parse(readFileSync(args[1], "utf8")),
      };
    else if (args[0] === "validate")
      request = {
        operation: "validate_build",
        snapshot: JSON.parse(readFileSync(args[1], "utf8")),
        requirements: args[2] ? JSON.parse(readFileSync(args[2], "utf8")) : {},
      };
    else request = JSON.parse(readFileSync(0, "utf8"));
    let result;
    if (request.operation === "geometry") {
      validateContract("Snapshot", request.snapshot);
      const { readJson } = await import(
        "../../../../../scripts/data-integrity.mjs" as string
      );
      const { verifyGeometryVersion } = await import(
        "../../../../../scripts/geometry-data.mjs" as string
      );
      const version =
        request.geometryVersion ??
        readJson("datasets/geometry/current.json").version;
      const { dataset } = verifyGeometryVersion({ version });
      result = checkGeometry(
        {
          buildRevisionId: request.buildRevisionId ?? null,
          catalogVersion: request.snapshot.catalogVersion,
          components: request.snapshot.installations.map(
            (x: { componentSnapshot: unknown }) => x.componentSnapshot,
          ),
          selections: request.snapshot.installations.map(
            (x: {
              slotKey: string;
              componentVersionId: string;
              quantity: number;
            }) => ({
              slotKey: x.slotKey,
              componentVersionId: x.componentVersionId,
              quantity: x.quantity,
            }),
          ),
          parameters: request.parameters,
        },
        dataset,
      );
      result = {
        ...result,
        inputHash: createHash("sha256")
          .update(result.reproductionInput)
          .digest("hex"),
        evaluatedComponents: request.snapshot.installations.map(
          (x: { componentSnapshot: unknown }) => x.componentSnapshot,
        ),
      };
    } else if (request.operation === "performance") {
      validateContract("Snapshot", request.snapshot);
      const data = loadPerformance(request.snapshot.benchmarkDatasetVersion);
      result = {
        workloads: supportedWorkloads(data),
        metadata: data.report,
        results: [
          estimatePerformance(
            request.snapshot,
            data,
            request.workload ?? "Blender CPU",
          ),
        ],
      };
    } else if (request.operation === "catalog") {
      if (request.catalog?.sources) {
        const { validateDataset } = await import(
          "../../../../../scripts/validate-fixtures.mjs" as string
        );
        validateDataset(request.catalog);
      } else validateContract("EngineCatalog", request.catalog);
      validateCatalog(request.catalog);
      result = {
        valid: true,
        datasetVersion: request.catalog.datasetVersion,
        componentCount: request.catalog.components.length,
      };
    } else if (
      [
        "solve",
        "optimize",
        "solve_configuration",
        "optimize_configuration",
      ].includes(request.operation)
    ) {
      // Semantic validation returns InvalidInput; malformed JSON/schema fails at adapter boundary.
      validateContract("EngineSearchProblem", request.problem);
      result = await optimizeConfiguration(request.problem, {
        isCancelled: () =>
          cancelled ||
          request.cancelled === true ||
          (typeof request.cancellationFile === "string" &&
            existsSync(request.cancellationFile)),
      });
      validateContract("EngineSearchResult", result);
    } else {
      validateContract("Snapshot", request.snapshot);
      if (
        ["evaluate_constraints", "validate_build"].includes(request.operation)
      ) {
        validateContract("EngineRequirements", request.requirements ?? {});
        result = evaluateConstraints(
          request.snapshot,
          request.requirements ?? {},
          request.partial === true,
        );
        validateContract("EngineConstraintReport", result);
      } else if (request.operation === "estimate_power") {
        result = estimatePower(request.snapshot);
        validateContract("EnginePowerReport", result);
      } else {
        const now = request.evaluatedAt;
        if (typeof now !== "string" || !Number.isFinite(Date.parse(now)))
          throw new Error("Invalid evaluatedAt");
        if (
          !["evaluate", "diff", "compare_results"].includes(request.operation)
        )
          throw new Error("Unsupported operation");
        if (request.operation !== "evaluate")
          validateContract("Snapshot", request.after);
        result =
          request.operation === "evaluate"
            ? evaluate(request.snapshot, now)
            : diff(request.snapshot, request.after, now);
        if (
          request.operation === "evaluate" &&
          request.snapshot.dataClass === "real"
        ) {
          const data = loadPerformance(
            request.snapshot.benchmarkDatasetVersion,
          );
          (
            result as import("../../contracts/src/generated.js").Evaluation
          ).performance = [
            estimatePerformance(request.snapshot, data),
            estimatePerformance(request.snapshot, data, "Gaming"),
          ];
        }
        validateContract(
          request.operation === "evaluate" ? "Evaluation" : "BuildDiff",
          result,
        );
      }
    }
    const output = JSON.stringify(result);
    if (args.includes("--output"))
      writeFileSync(args[args.indexOf("--output") + 1], output + "\n");
    process.stdout.write(output);
  }
} catch (error) {
  process.stderr.write(
    error instanceof Error ? error.message : "Invalid input",
  );
  process.exitCode = 1;
}

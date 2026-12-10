/** Empirical device profiles only. No learned model, FPS conversion or system-score inference. */
import type { Snapshot } from "../../contracts/src/generated.js";
export const PERFORMANCE_VERSION = "empirical-scene-1.1.0";
export type Measurement = {
  id: string;
  componentVersionId: string;
  deviceName: string;
  deviceType: "CPU" | "GPU";
  workload: string;
  workloadVersion: string;
  scene: string;
  sceneChecksum: string;
  backend: string;
  operatingSystem: string;
  threads: number;
  scriptVersion: string;
  metric: string;
  unit: string;
  direction: "higher" | "lower";
  value: number;
  measuredAt: string;
  source: string;
  datasetVersion: string;
  driverVersion: string | null;
  memoryConfiguration: string | null;
  timeLimit: number;
};
export type Profile = {
  key: string;
  componentVersionId: string;
  deviceName: string;
  workload: string;
  conditions: Omit<
    Measurement,
    "id" | "componentVersionId" | "deviceName" | "value" | "measuredAt"
  >;
  median: number;
  mean: number | null;
  p10: number | null;
  p90: number | null;
  min: number;
  max: number;
  sampleCount: number;
  evidenceType: "Measured" | "Aggregated";
  rangeMeaning: string;
  source: string;
  datasetVersion: string;
};
export type PerformanceDataset = {
  datasetVersion: string;
  profiles: Profile[];
  report: Record<string, unknown>;
};
export const profileKey = (r: Measurement) =>
  JSON.stringify([
    r.componentVersionId,
    r.workload,
    r.workloadVersion,
    r.scene,
    r.sceneChecksum,
    r.backend,
    r.operatingSystem,
    r.threads,
    r.scriptVersion,
    r.metric,
    r.unit,
    r.direction,
    r.timeLimit,
    r.datasetVersion,
    r.deviceType,
    r.source,
    r.driverVersion,
    r.memoryConfiguration,
  ]);
const percentile = (a: number[], p: number) => {
  const i = (a.length - 1) * p,
    lo = Math.floor(i);
  return a[lo] + (a[Math.ceil(i)] - a[lo]) * (i - lo);
};
export function aggregateMeasurements(
  rows: Measurement[],
  datasetVersion: string,
): PerformanceDataset {
  const groups = new Map<string, Measurement[]>(),
    seen = new Map<string, string>();
  let duplicates = 0;
  for (const row of rows) {
    if (
      ![
        row.id,
        row.componentVersionId,
        row.deviceName,
        row.workload,
        row.workloadVersion,
        row.scene,
        row.sceneChecksum,
        row.backend,
        row.operatingSystem,
        row.scriptVersion,
        row.source,
      ].every((x) => typeof x === "string" && x.length > 0) ||
      !["CPU", "GPU"].includes(row.deviceType) ||
      !Number.isFinite(row.timeLimit) ||
      row.datasetVersion !== datasetVersion ||
      !Number.isFinite(row.value) ||
      row.value <= 0 ||
      row.metric !== "samples_per_minute" ||
      row.unit !== "samples/min" ||
      row.direction !== "higher" ||
      !Number.isFinite(Date.parse(row.measuredAt)) ||
      !Number.isInteger(row.threads) ||
      row.threads < 1 ||
      ![row.driverVersion, row.memoryConfiguration].every(
        (value) =>
          value === null ||
          (typeof value === "string" && value.trim().length > 0),
      ) ||
      !row.sceneChecksum ||
      !row.scriptVersion ||
      row.timeLimit <= 0
    )
      throw Error("Invalid benchmark measurement/unit/conditions");
    const encoded = JSON.stringify(row);
    if (seen.has(row.id)) {
      if (seen.get(row.id) !== encoded)
        throw Error("Conflicting duplicate result");
      duplicates++;
      continue;
    }
    seen.set(row.id, encoded);
    const key = profileKey(row);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const profiles = [...groups.entries()]
    .map(([key, g]) => {
      const a = g.map((x) => x.value).sort((a, b) => a - b),
        r = g[0];
      const {
        id: _id,
        componentVersionId: _component,
        deviceName: _device,
        value: _value,
        measuredAt: _date,
        ...conditions
      } = r;
      void _id;
      void _component;
      void _device;
      void _value;
      void _date;
      return {
        key,
        componentVersionId: r.componentVersionId,
        deviceName: r.deviceName,
        workload: r.workload,
        conditions,
        median: percentile(a, 0.5),
        mean: a.length >= 5 ? a.reduce((x, y) => x + y, 0) / a.length : null,
        p10: a.length >= 5 ? percentile(a, 0.1) : null,
        p90: a.length >= 5 ? percentile(a, 0.9) : null,
        min: a[0],
        max: a.at(-1)!,
        sampleCount: a.length,
        evidenceType:
          a.length === 1 ? ("Measured" as const) : ("Aggregated" as const),
        rangeMeaning:
          a.length >= 5
            ? "Observed submission p10–p90; not a prediction interval"
            : "Insufficient samples for percentile range",
        source: r.source,
        datasetVersion,
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
  return {
    datasetVersion,
    profiles,
    report: {
      inputCount: rows.length,
      accepted: seen.size,
      duplicates,
      outlierRemoval:
        "None; valid positive observations retained. User submissions may include OC/power limits.",
      outlierRemovalFraction: 0,
      profileCount: profiles.length,
      model: PERFORMANCE_VERSION,
      predictionModel: null,
    },
  };
}
export function supportedWorkloads(dataset: PerformanceDataset) {
  return [...new Set(dataset.profiles.map((p) => p.workload))];
}
export function estimatePerformance(
  snapshot: Snapshot,
  dataset: PerformanceDataset,
  workload = "Blender CPU",
) {
  const device = snapshot.installations.find(
    (x) => x.slotKey === (workload === "Blender GPU" ? "GPU" : "CPU"),
  );
  if (
    snapshot.dataClass !== "real" ||
    (snapshot.benchmarkDatasetVersion !== undefined &&
      snapshot.benchmarkDatasetVersion !== dataset.datasetVersion) ||
    !supportedWorkloads(dataset).includes(workload) ||
    !device
  )
    return {
      workload,
      evidenceType: "Unsupported",
      reason: "No licensed matched measurements for this device/workload",
      datasetVersion: dataset.datasetVersion,
      modelVersion: dataset.report.model ?? PERFORMANCE_VERSION,
      sampleCount: 0,
    };
  const profiles = dataset.profiles.filter(
    (p) =>
      p.componentVersionId === device.componentVersionId &&
      p.workload === workload,
  );
  return profiles.length
    ? {
        workload,
        evidenceType:
          profiles.length === 1 ? profiles[0].evidenceType : "Aggregated",
        device: device.componentSnapshot.sku.displayName,
        profiles,
        datasetVersion: dataset.datasetVersion,
        modelVersion: dataset.report.model ?? PERFORMANCE_VERSION,
        supportedDomain:
          "Single device, exact model, Blender version/scene/backend/OS/thread/script conditions",
        limitations: [
          "Community submissions; not independently reproduced",
          "Unknown memory, driver, OC and power-limit settings",
          "Observed distribution is not a future-system prediction interval",
          "CPU-only scene results do not measure the complete PC",
        ],
      }
    : {
        workload,
        evidenceType: "Unsupported",
        reason: "Exact hardware match unavailable; no extrapolation",
        datasetVersion: dataset.datasetVersion,
        modelVersion: dataset.report.model ?? PERFORMANCE_VERSION,
        sampleCount: 0,
      };
}
export function comparePerformance(a: Profile, b: Profile) {
  // Different CPUs are compared at their recorded normal thread count. A thread
  // change for the same device is a different experiment, never a device delta.
  const sameDevice = a.componentVersionId === b.componentVersionId;
  const conditions = (p: Profile) =>
    JSON.stringify(
      Object.entries({
        ...p.conditions,
        threads: sameDevice ? p.conditions.threads : undefined,
      }).sort(([x], [y]) => x.localeCompare(y)),
    );
  if (
    a.sampleCount < 5 ||
    b.sampleCount < 5 ||
    a.datasetVersion !== b.datasetVersion ||
    conditions(a) !== conditions(b)
  )
    return {
      comparable: false,
      reason: "Different conditions/dataset or fewer than 5 submissions",
    };
  return {
    comparable: true,
    delta: b.median - a.median,
    percent: (b.median / a.median - 1) * 100,
    unit: a.conditions.unit,
    evidenceBefore: a.evidenceType,
    evidenceAfter: b.evidenceType,
  };
}

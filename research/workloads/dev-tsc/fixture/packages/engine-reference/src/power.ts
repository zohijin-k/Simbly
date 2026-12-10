import type { Snapshot } from "../../contracts/src/generated.js";
import type { PowerReport } from "./domain.js";
import { value } from "./constraints.js";
export function estimatePower(snapshot: Snapshot): PowerReport {
  let lower = 0n,
    upper = 0n;
  const missing: string[] = [];
  const methods = new Set<string>();
  const subtotals = new Map<string, { lower: bigint; upper: bigint }>();
  const inputs = snapshot.installations
    .filter((x) => x.slotKey !== "PSU")
    .map((x) => {
      const lo = value(snapshot, x.slotKey, "dcLoadLowerMw"),
        hi = value(snapshot, x.slotKey, "dcLoadUpperMw"),
        method = value(snapshot, x.slotKey, "dcLoadMethod");
      const known =
        typeof lo === "string" &&
        typeof hi === "string" &&
        typeof method === "string";
      if (known) {
        lower += BigInt(lo) * BigInt(x.quantity);
        upper += BigInt(hi) * BigInt(x.quantity);
        methods.add(method);
        const subtotal = subtotals.get(method) ?? { lower: 0n, upper: 0n };
        subtotal.lower += BigInt(lo) * BigInt(x.quantity);
        subtotal.upper += BigInt(hi) * BigInt(x.quantity);
        subtotals.set(method, subtotal);
      } else missing.push(`${x.slotKey}.dcLoadRangeAndMethod`);
      return {
        category: x.slotKey,
        quantity: x.quantity,
        method: known ? method : null,
        lowerMw: known ? lo : null,
        upperMw: known ? hi : null,
        evidenceRefs: [
          ...new Set(
            ["dcLoadLowerMw", "dcLoadUpperMw", "dcLoadMethod"].flatMap(
              (key) => {
                const v = x.componentSnapshot.specs[key];
                return v?.state === "Known" ? v.evidenceRefs : [];
              },
            ),
          ),
        ].sort(),
        cpuPowerSpecification:
          x.slotKey === "CPU"
            ? {
                powerLimitMw: value(snapshot, "CPU", "powerLimitMw") ?? null,
                meaning: "Declared electrical limit; excluded from range sum",
              }
            : null,
        gpuPowerSpecification:
          x.slotKey === "GPU"
            ? {
                tgpMw: value(snapshot, "GPU", "tgpMw") ?? null,
                tbpMw: value(snapshot, "GPU", "tbpMw") ?? null,
                meaning: "Declared specifications; excluded from range sum",
              }
            : null,
      };
    });
  if (methods.size > 1) missing.push("Mixed DC load methods");
  // Partial input cannot be called a complete system estimate.
  for (const c of [
    "CPU",
    "Motherboard",
    "Memory",
    "Storage",
    "Case",
    "Cooler",
  ] as const)
    if (!snapshot.installations.some((x) => x.slotKey === c))
      missing.push(`${c}.component`);
  if (
    !snapshot.installations.some((x) => x.slotKey === "GPU") &&
    value(snapshot, "CPU", "integratedGraphics") !== true
  )
    missing.push("GPU.orVerifiedIntegratedGraphics");
  const complete = !missing.length && methods.size === 1;
  return {
    methodVersion: "component-dc-range-v1",
    status: complete ? "Complete" : "InsufficientData",
    inputMethod: methods.size === 1 ? [...methods][0] : null,
    knownSubtotal:
      methods.size === 1
        ? { lowerMw: lower.toString(), upperMw: upper.toString() }
        : null,
    methodSubtotals: [...subtotals.entries()]
      .sort(([a], [b]) => a.localeCompare(b, "en"))
      .map(([method, x]) => ({
        method,
        lowerMw: x.lower.toString(),
        upperMw: x.upper.toString(),
      })),
    estimatedSystemLoad: complete
      ? { lowerMw: lower.toString(), upperMw: upper.toString() }
      : null,
    estimatedPeakLoad: null,
    inputs,
    missing,
    psuRatedCapacityMw:
      (value(snapshot, "PSU", "ratedDcPowerMw") as string) ?? null,
    manufacturerPsuRecommendationMw:
      (value(snapshot, "GPU", "recommendedPsuMw") as string) ?? null,
    limitations: [
      "Component DC range sum under explicitly shared method and simultaneous-load assumption; not an electrical or thermal simulation.",
      "TDP, CPU power limits, TGP/TBP and manufacturer PSU recommendation are not substituted for electrical load.",
      "No measured AC wall power, transient peak or PSU headroom guarantee. Capacity and connector validation are separate.",
    ],
  };
}

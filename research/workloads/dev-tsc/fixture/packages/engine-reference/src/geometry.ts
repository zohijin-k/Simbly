/** Renderer/IO independent spatial engineering. All physical coordinates are integer µm. */
import type { Component, Selection } from "../../contracts/src/generated.js";
export const GEOMETRY_ENGINE_VERSION = "geometry-1.0.0";
export const GEOMETRY_RULESET = "spatial-1.0.0";
export const COORDINATES =
  "RH:rear-bottom-left;+X=front;+Y=up;+Z=side-panel;rotation=XYZ-quarter-turns";
export type Evidence = "Verified" | "Unverified" | "UserProvided" | "Fixture";
export type Fact =
  | {
      state: "Known";
      value: unknown;
      evidence: Evidence;
      refs: string[];
      sourceId: string;
      observedAt: string | null;
      rawSha256?: string;
      locator?: string;
    }
  | { state: "Unknown"; reason: string };
export type GeometryRecord = {
  componentVersionId: string;
  fields: Record<string, Fact>;
};
export type GeometryDataset = {
  schemaVersion: "1.0.0";
  version: string;
  catalogVersion: string;
  coordinates: string;
  records: GeometryRecord[];
};
export type Vec = [number, number, number];
export type Box = { min: Vec; max: Vec };
export type Placement = {
  componentVersionId: string;
  positionUm: Vec;
  quarterTurns: Vec;
  evidence: Evidence;
  refs: string[];
};
export type Contact = {
  a: string;
  b: string;
  kind: "MountSurface" | "SlotInsertion";
  region: Box;
  evidenceRefs: string[];
};
export type Parameters = {
  safetyMarginUm: number;
  frontRadiator: null | {
    thicknessUm: number;
    fanThicknessUm: number;
    offsetUm: number;
  };
  placements: Placement[];
  allowedContacts: Contact[];
};
export type SpatialInput = {
  buildRevisionId: string | null;
  catalogVersion: string;
  components: Pick<
    Component,
    "id" | "sku" | "specs" | "isFixture" | "sourceRef"
  >[];
  selections: Selection[];
  parameters?: Partial<Parameters>;
};
export type SpatialResult = {
  ruleId: string;
  status:
    "Compatible" | "Incompatible" | "Warning" | "Unknown" | "NotApplicable";
  affected: string[];
  evidence: Evidence | "Unknown";
  evidenceRefs: string[];
  gapUm: number | null;
  numericOutcome?: "Within" | "Exceeds";
  message: string;
};
export type GeometryReport = ReturnType<typeof checkGeometry>;
const integer = (v: unknown, signed = false): v is number =>
  typeof v === "number" &&
  Number.isSafeInteger(v) &&
  Math.abs(v) <= 1_000_000_000 &&
  (signed || v >= 0);
const vec = (v: unknown, signed = false): v is Vec =>
  Array.isArray(v) && v.length === 3 && v.every((n) => integer(n, signed));
export function validateBox(b: Box) {
  if (
    !b ||
    !vec(b.min, true) ||
    !vec(b.max, true) ||
    b.min.some((v, i) => v >= b.max[i])
  )
    throw Error("Invalid geometry box");
}
/** Only orthogonal rotations are accepted: no floating point rounding of a physical envelope. */
export function transformBox(box: Box, p: Placement): Box {
  validateBox(box);
  if (!vec(p.positionUm, true) || !vec(p.quarterTurns, true))
    throw Error("Invalid mount transform");
  const corners: Vec[] = [];
  for (let mask = 0; mask < 8; mask++) {
    let [x, y, z] = box.min.map((v, i) => (mask & (1 << i) ? box.max[i] : v));
    for (let i = 0; i < ((p.quarterTurns[0] % 4) + 4) % 4; i++)
      [y, z] = [-z, y];
    for (let i = 0; i < ((p.quarterTurns[1] % 4) + 4) % 4; i++)
      [x, z] = [z, -x];
    for (let i = 0; i < ((p.quarterTurns[2] % 4) + 4) % 4; i++)
      [x, y] = [-y, x];
    corners.push([
      x + p.positionUm[0],
      y + p.positionUm[1],
      z + p.positionUm[2],
    ]);
  }
  const result: Box = { min: [0, 0, 0], max: [0, 0, 0] };
  for (let a = 0; a < 3; a++) {
    result.min[a] = Math.min(...corners.map((c) => c[a]));
    result.max[a] = Math.max(...corners.map((c) => c[a]));
  }
  validateBox(result);
  return result;
}
export function intersection(a: Box, b: Box): Box | null {
  validateBox(a);
  validateBox(b);
  const min = a.min.map((v, i) => Math.max(v, b.min[i])) as Vec,
    max = a.max.map((v, i) => Math.min(v, b.max[i])) as Vec;
  return min.some((v, i) => v >= max[i]) ? null : { min, max };
}
export function broadPhase(boxes: { id: string; box: Box }[]) {
  const sorted = [...boxes].sort(
    (a, b) => a.box.min[0] - b.box.min[0] || a.id.localeCompare(b.id),
  );
  const pairs: [string, string][] = [];
  for (let i = 0; i < sorted.length; i++)
    for (
      let j = i + 1;
      j < sorted.length && sorted[j].box.min[0] < sorted[i].box.max[0];
      j++
    )
      if (intersection(sorted[i].box, sorted[j].box))
        pairs.push([sorted[i].id, sorted[j].id].sort() as [string, string]);
  return pairs.sort((a, b) => a.join().localeCompare(b.join()));
}
const known = (f: Fact | undefined) => (f?.state === "Known" ? f : null);
export const numericFact = (f: Fact | undefined): number | null => {
  const x = known(f)?.value;
  if (typeof x === "string" && /^\d+$/.test(x) && integer(Number(x)))
    return Number(x);
  return integer(x) ? x : null;
};
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .sort()
      .map(
        (k) =>
          JSON.stringify(k) +
          ":" +
          canonical((v as Record<string, unknown>)[k]),
      )
      .join(",")}}`;
  return JSON.stringify(v);
}
export function validateGeometry(data: GeometryDataset) {
  if (
    data.schemaVersion !== "1.0.0" ||
    !/^geometry-[a-zA-Z0-9.-]+$/.test(data.version) ||
    !data.catalogVersion ||
    data.coordinates !== COORDINATES ||
    !Array.isArray(data.records)
  )
    throw Error("Invalid geometry dataset");
  const seen = new Set<string>();
  for (const r of data.records) {
    if (!r.componentVersionId || seen.has(r.componentVersionId))
      throw Error("Duplicate geometry identity");
    seen.add(r.componentVersionId);
    for (const [k, f] of Object.entries(r.fields)) {
      if (f.state === "Unknown") {
        if (!f.reason) throw Error("Unknown needs a reason");
        continue;
      }
      if (
        f.state !== "Known" ||
        !["Verified", "Unverified", "UserProvided", "Fixture"].includes(
          f.evidence,
        ) ||
        !f.sourceId ||
        !f.refs?.length ||
        (f.observedAt === null
          ? f.evidence !== "UserProvided"
          : !Number.isFinite(Date.parse(f.observedAt)))
      )
        throw Error("Invalid geometry provenance");
      if (
        k.endsWith("Um") &&
        !["dimensionsUm", "boardSizeUm"].includes(k) &&
        numericFact(f) === null
      )
        throw Error("Invalid geometry unit");
      if (
        k === "dimensionsUm" &&
        (!vec(f.value) || f.value.some((n) => n === 0))
      )
        throw Error("Invalid geometry dimensions");
      if (k === "bounds") validateBox(f.value as Box);
    }
  }
}
const level = (facts: (Fact | undefined)[]): Evidence | "Unknown" => {
  if (!facts.length) return "Unknown";
  if (facts.some((f) => !known(f))) return "Unknown";
  const levels = facts.map((f) => known(f)!.evidence);
  return levels.includes("Unverified")
    ? "Unverified"
    : levels.includes("UserProvided")
      ? "UserProvided"
      : levels.includes("Fixture")
        ? "Fixture"
        : "Verified";
};
export function checkGeometry(input: SpatialInput, data: GeometryDataset) {
  validateGeometry(data);
  if (input.catalogVersion !== data.catalogVersion)
    throw Error("Geometry/catalog version mismatch");
  const parameters: Parameters = {
    safetyMarginUm: 0,
    frontRadiator: null,
    placements: [],
    allowedContacts: [],
    ...input.parameters,
  };
  if (
    Object.keys(parameters).some(
      (k) =>
        ![
          "safetyMarginUm",
          "frontRadiator",
          "placements",
          "allowedContacts",
        ].includes(k),
    )
  )
    throw Error("Unsupported spatial parameter");
  if (
    !integer(parameters.safetyMarginUm) ||
    !Array.isArray(parameters.placements) ||
    !Array.isArray(parameters.allowedContacts)
  )
    throw Error("Invalid spatial parameters");
  if (parameters.frontRadiator !== null) {
    const radiator = parameters.frontRadiator;
    if (
      !radiator ||
      typeof radiator !== "object" ||
      Array.isArray(radiator) ||
      Object.keys(radiator).length !== 3 ||
      ![radiator.thicknessUm, radiator.fanThicknessUm, radiator.offsetUm].every(
        (v) => integer(v),
      )
    )
      throw Error("Invalid radiator parameters");
  }
  const ids = new Set<string>(),
    slots = new Set<string>();
  const components = input.selections
    .map((s) => {
      const c = input.components.find((c) => c.id === s.componentVersionId);
      if (
        !c ||
        s.slotKey !== c.sku.category ||
        !Number.isInteger(s.quantity) ||
        s.quantity < 1 ||
        s.quantity > 16 ||
        ids.has(c.id) ||
        slots.has(s.slotKey)
      )
        throw Error("Invalid spatial selection");
      ids.add(c.id);
      slots.add(s.slotKey);
      return c;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  const records = new Map(data.records.map((r) => [r.componentVersionId, r]));
  // UserProvided extensions are read from the revision's own component snapshot, never another revision.
  const fields = (category: string) => {
    const c = components.find((c) => c.sku.category === category),
      r = c && records.get(c.id);
    if (r) return r.fields;
    return Object.fromEntries(
      Object.entries(c?.specs ?? {}).map(([k, v]) => [
        k,
        v.state === "Known" &&
        (c?.isFixture || c?.sourceRef === "source-user-entered")
          ? {
              state: "Known",
              value: v.value,
              evidence: c?.isFixture ? "Fixture" : "UserProvided",
              refs: v.evidenceRefs?.length ? v.evidenceRefs : [c!.id],
              sourceId: c?.sourceRef,
              observedAt: c?.isFixture ? "2026-11-26T00:00:00Z" : null,
            }
          : { state: "Unknown", reason: "Missing geometry record" },
      ]),
    ) as Record<string, Fact>;
  };
  const id = (category: string) =>
    components.find((c) => c.sku.category === category)?.id;
  const g = fields("GPU"),
    c = fields("Case"),
    cooler = fields("Cooler"),
    board = fields("Motherboard"),
    psu = fields("PSU"),
    ram = fields("Memory");
  const results: SpatialResult[] = [];
  const add = (
    ruleId: string,
    categories: string[],
    facts: (Fact | undefined)[],
    gap: number | null,
    message: string,
    na = false,
  ) => {
    const evidence = level(facts),
      numericOutcome =
        gap === null ? undefined : gap >= 0 ? "Within" : "Exceeds";
    results.push({
      ruleId,
      status: na
        ? "NotApplicable"
        : gap === null
          ? "Unknown"
          : evidence === "Unknown"
            ? "Unknown"
            : ["Unverified", "UserProvided"].includes(evidence)
              ? "Warning"
              : gap >= 0
                ? "Compatible"
                : "Incompatible",
      affected: categories.map(id).filter((v): v is string => !!v),
      evidence,
      evidenceRefs: facts.flatMap((f) => known(f)?.refs ?? []).sort(),
      gapUm: gap,
      ...(numericOutcome ? { numericOutcome } : {}),
      message,
    });
  };
  const dim = (
    rule: string,
    categories: string[],
    a: Fact | undefined,
    b: Fact | undefined,
    blocked = false,
  ) => {
    const av = numericFact(a),
      bv = numericFact(b);
    add(
      rule,
      categories,
      [a, b],
      av === null || bv === null || blocked
        ? null
        : bv - av - parameters.safetyMarginUm,
      blocked
        ? "Configuration-dependent clearance: installation evidence required"
        : "Signed clearance after explicit user safety margin; µm",
    );
  };
  dim(
    "GEO-GPU-LENGTH",
    ["GPU", "Case"],
    g.lengthUm,
    c.maxGpuLengthUm,
    !!parameters.frontRadiator,
  );
  dim(
    "GEO-COOLER-HEIGHT",
    ["Cooler", "Case"],
    cooler.heightUm,
    c.maxCoolerHeightUm,
    known(c.coupledClearance)?.value === true,
  );
  dim(
    "GEO-GPU-THICKNESS",
    ["GPU", "Case"],
    g.thicknessUm,
    c.maxGpuThicknessUm,
    known(c.coupledClearance)?.value === true,
  );
  const form = (
    rule: string,
    category: string,
    a: Fact | undefined,
    b: Fact | undefined,
  ) => {
    const av = known(a)?.value,
      bv = known(b)?.value;
    add(
      rule,
      [category, "Case"],
      [a, b],
      typeof av === "string" && Array.isArray(bv)
        ? bv.includes(av)
          ? 0
          : -1
        : null,
      "Form factor only; brackets, screws, cable routing and topology remain unmodeled",
    );
  };
  form(
    "GEO-BOARD-FORM",
    "Motherboard",
    board.formFactor,
    c.supportedBoardForms,
  );
  form("GEO-PSU-FORM", "PSU", psu.formFactor, c.supportedPsuForms);
  dim(
    "GEO-RAM-COOLER",
    ["Memory", "Cooler"],
    ram.heightUm,
    cooler.ramClearanceUm,
  );
  const front = parameters.frontRadiator,
    baseline = known(c.frontBaseline)?.value as
      { includesFan: boolean; fanThicknessUm: number } | undefined;
  let radiatorGap: number | null = null;
  if (
    front &&
    baseline &&
    typeof baseline.includesFan === "boolean" &&
    integer(baseline.fanThicknessUm) &&
    numericFact(c.maxGpuLengthUm) !== null &&
    numericFact(g.lengthUm) !== null
  ) {
    const intrusion = Math.max(
      0,
      front.thicknessUm +
        front.fanThicknessUm +
        front.offsetUm -
        (baseline.includesFan ? baseline.fanThicknessUm : 0),
    );
    radiatorGap =
      numericFact(c.maxGpuLengthUm)! -
      intrusion -
      numericFact(g.lengthUm)! -
      parameters.safetyMarginUm;
  }
  add(
    "GEO-FRONT-RADIATOR",
    ["GPU", "Case"],
    [g.lengthUm, c.maxGpuLengthUm, c.frontBaseline],
    radiatorGap,
    front
      ? "Conditional front envelope requires a documented baseline, fan convention and offset. User radiator dimensions are assertions."
      : "No front radiator requested",
    !front,
  );
  if (front && radiatorGap !== null) {
    const r = results.at(-1)!;
    r.evidence = "UserProvided";
    r.status = "Warning";
  }
  const placementIds = new Set<string>();
  for (const p of parameters.placements) {
    if (
      !ids.has(p.componentVersionId) ||
      placementIds.has(p.componentVersionId) ||
      !vec(p.positionUm, true) ||
      !vec(p.quarterTurns, true) ||
      !["Verified", "Unverified", "Fixture", "UserProvided"].includes(
        p.evidence,
      ) ||
      !p.refs?.length
    )
      throw Error("Invalid or duplicate placement");
    placementIds.add(p.componentVersionId);
  }
  for (const contact of parameters.allowedContacts) {
    validateBox(contact.region);
    if (
      !ids.has(contact.a) ||
      !ids.has(contact.b) ||
      contact.a === contact.b ||
      !["MountSurface", "SlotInsertion"].includes(contact.kind) ||
      !contact.evidenceRefs?.length
    )
      throw Error("Invalid allowed contact");
  }
  const boxes = parameters.placements.flatMap((p) => {
    const r = records.get(p.componentVersionId),
      bounds = known(r?.fields.bounds);
    // Case exterior is not a filled solid; no collision against the enclosure proxy.
    if (
      !bounds ||
      input.components.find((c) => c.id === p.componentVersionId)?.sku
        .category === "Case" ||
      input.selections.find(
        (s) => s.componentVersionId === p.componentVersionId,
      )?.quantity !== 1
    )
      return [];
    return [
      {
        id: p.componentVersionId,
        box: transformBox(bounds.value as Box, p),
        evidence: p.evidence,
      },
    ];
  });
  const pairs = broadPhase(boxes);
  for (const [a, b] of pairs) {
    const overlap = intersection(
      boxes.find((x) => x.id === a)!.box,
      boxes.find((x) => x.id === b)!.box,
    )!;
    const allowed = parameters.allowedContacts.find(
      (k) =>
        ((k.a === a && k.b === b) || (k.a === b && k.b === a)) &&
        k.kind === "SlotInsertion" &&
        overlap.min.every(
          (v, i) => v >= k.region.min[i] && overlap.max[i] <= k.region.max[i],
        ),
    );
    results.push({
      ruleId: "GEO-AABB",
      status: allowed ? "NotApplicable" : "Warning",
      affected: [a, b],
      evidence: "UserProvided",
      evidenceRefs:
        allowed?.evidenceRefs ??
        parameters.placements
          .filter(
            (p) => p.componentVersionId === a || p.componentVersionId === b,
          )
          .flatMap((p) => p.refs),
      gapUm: null,
      message: allowed
        ? "Typed slot insertion confined to declared contact region"
        : "ApproximateCollision: conservative orthogonal bounding boxes; detailed shapes may not collide",
    });
  }
  results.push({
    ruleId: "GEO-PLACEMENT-COVERAGE",
    status: "Unknown",
    affected: components
      .filter((x) => !boxes.some((b) => b.id === x.id))
      .map((x) => x.id),
    evidence: "Unknown",
    evidenceRefs: [],
    gapUm: null,
    message: `${boxes.length}/${components.length} physical solid boxes; no complete assembly certification. Schematic rendering is excluded.`,
  });
  const normalized = {
    buildRevisionId: input.buildRevisionId,
    catalogVersion: input.catalogVersion,
    geometryVersion: data.version,
    engineVersion: GEOMETRY_ENGINE_VERSION,
    ruleset: GEOMETRY_RULESET,
    selections: [...input.selections].sort((a, b) =>
      a.componentVersionId.localeCompare(b.componentVersionId),
    ),
    components,
    parameters: {
      ...parameters,
      placements: [...parameters.placements].sort((a, b) =>
        a.componentVersionId.localeCompare(b.componentVersionId),
      ),
      allowedContacts: [...parameters.allowedContacts].sort((a, b) =>
        canonical(a).localeCompare(canonical(b)),
      ),
    },
    geometry: data,
  };
  return {
    schemaVersion: "1.0.0" as const,
    buildRevisionId: input.buildRevisionId,
    inputKind: input.buildRevisionId ? "SavedRevision" : "UnsavedDraft",
    catalogVersion: data.catalogVersion,
    geometryVersion: data.version,
    engineVersion: GEOMETRY_ENGINE_VERSION,
    coordinates: COORDINATES,
    appliedConstraintRules: [...new Set(results.map((r) => r.ruleId))],
    ruleset: GEOMETRY_RULESET,
    evidenceLevel: level(
      components.flatMap((c) => Object.values(fields(c.sku.category))),
    ),
    evaluationParameters: normalized.parameters,
    geometryRecords: components.map((c) => ({
      componentVersionId: c.id,
      fields: structuredClone(fields(c.sku.category)),
    })),
    reproductionInput: canonical(normalized),
    results,
    statistics: {
      installationCount: components.length,
      physicalBoxCount: boxes.length,
      broadPhasePairs: pairs.length,
    },
    limitations: [
      "Schematic positions are display-only; manufacturer mount points unavailable",
      "No cable bend, connector insertion, detailed heatsink fins, manufacturing tolerance, thermal analysis or CFD",
      "Case exterior dimensions do not establish interior clearance",
      "Unverified and user-provided values yield provisional warnings; no fully verified PC claim",
    ],
  };
}

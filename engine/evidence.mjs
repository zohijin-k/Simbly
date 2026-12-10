// Evidence Registry: every number shown to a user resolves to records that state
// how it was obtained, on what, under which protocol, with which uncertainty and rights.
//
// Classes (fixed vocabulary):
//   Measured      directly measured (device, protocol, raw file SHA256)
//   Modeled       produced by a model whose pre-registered validation PASSED for this device + workload family
//   Illustrative  virtual setting chosen to demonstrate a principle — never a prediction
//   Unknown       no sufficient evidence (including model outputs whose validation failed or never ran)

export const CLASSES = Object.freeze(["Measured", "Modeled", "Illustrative", "Unknown"]);

/** @typedef {{id:string,kind:string,class:import("./service/types.d.ts").EvidenceClass,source?:{sha256?:string,protocol?:string},stats?:{n?:number},validation?:{status?:string},device?:string,workload?:string,condition?:Record<string,unknown>,preference?:number,deviation?:unknown,calibration?:{source?:unknown},scope?:unknown,rights?:unknown} & Record<string,unknown>} EvidenceRecord */
/** @type {Record<string,string[]>} */
const REQUIRED = {
  measurement: ["device", "workload", "condition", "stats", "source", "scope", "rights", "uncertainty"],
  model: ["engine", "device", "hardware", "work", "policy", "calibration", "validation", "scope", "rights"],
  "device-fact": ["device", "value", "source", "scope", "rights"],
  illustrative: ["description", "scope"],
};

/** @param {EvidenceRecord} r */
export function validateRecord(r) {
  const errs = [];
  if (!r || typeof r !== "object") return ["record is not an object"];
  if (typeof r.id !== "string" || !r.id) errs.push("id required");
  if (!CLASSES.includes(r.class)) errs.push(`${r.id}: invalid class ${r.class}`);
  const req = REQUIRED[r.kind];
  if (!req) errs.push(`${r.id}: unknown kind ${r.kind}`);
  else for (const k of req) if (r[k] === undefined || r[k] === null) errs.push(`${r.id}: ${k} required`);
  if (r.kind === "measurement") {
    if (r.class !== "Measured") errs.push(`${r.id}: measurement must be class Measured`);
    if (!/^[0-9a-f]{64}$/.test(r.source?.sha256 ?? "")) errs.push(`${r.id}: source.sha256 required`);
    if (!r.source?.protocol) errs.push(`${r.id}: source.protocol required`);
    if (!(/** @type {number} */ (r.stats?.n) >= 1)) errs.push(`${r.id}: stats.n >= 1 required`);
  }
  if (r.kind === "model") {
    const st = r.validation?.status;
    if (!/** @type {(string|undefined)[]} */ (["preregistered-pass", "preregistered-fail", "not-validated"]).includes(st))
      errs.push(`${r.id}: validation.status invalid`);
    if (r.class === "Modeled" && st !== "preregistered-pass")
      errs.push(`${r.id}: class Modeled requires a pre-registered PASS`);
  }
  if (r.kind === "illustrative" && r.class !== "Illustrative") errs.push(`${r.id}: illustrative must be Illustrative`);
  return errs;
}

/** @param {{records?:EvidenceRecord[]}} doc */
export function createRegistry(doc) {
  const records = doc?.records ?? [];
  const errors = records.flatMap(validateRecord);
  /** @type {Map<string,EvidenceRecord>} */
  const byId = new Map();
  for (const r of records) {
    if (byId.has(r.id)) errors.push(`duplicate id ${r.id}`);
    byId.set(r.id, r);
  }
  if (errors.length) throw Error("Invalid evidence registry:\n" + errors.join("\n"));
  return {
    doc,
    get: (/** @type {string} */ id) => byId.get(id) ?? null,
    /** @param {string} id */
    require(id) {
      const r = byId.get(id);
      if (!r) throw Error(`evidence ${id} not found`);
      return r;
    },
    /** @param {(record:EvidenceRecord)=>boolean} [pred] */
    list: (pred = () => true) => records.filter(pred),
    /** Measurement for device + workload + exact condition (highest evidence preference first). */
    /** @param {string} device @param {string} workload @param {Record<string,unknown>} condition */
    findMeasurement(device, workload, condition) {
      return this.findMeasurements(device, workload, condition)[0] ?? null;
    },
    /** @param {string} device @param {string} workload @param {Record<string,unknown>} condition */
    findMeasurements(device, workload, condition) {
      const hits = records.filter(
        (r) =>
          r.kind === "measurement" &&
          r.device === device &&
          r.workload === workload &&
          Object.entries(condition).every(([k, v]) => r.condition?.[k] === v),
      );
      hits.sort((a, b) => (b.preference ?? 0) - (a.preference ?? 0) || (a.id < b.id ? -1 : 1));
      return hits.filter((r) => (r.preference ?? 0) > 0 || r.deviation === null);
    },
  };
}

/** An evidenced value. Unknown always carries value null; any other class needs evidence ids. */
/**
 * @template T
 * @param {T} value
 * @param {import("./service/types.d.ts").EvidenceClass} cls
 * @param {string[]} [evidence]
 * @param {Record<string,unknown>} [extra]
 * @returns {import("./service/types.d.ts").EvidenceValue<T> & Record<string,unknown>}
 */
export function evidenced(value, cls, evidence = [], extra = {}) {
  if (!CLASSES.includes(cls)) throw Error("invalid class " + cls);
  if (cls === "Unknown") return { value: null, class: "Unknown", evidence, ...extra };
  if (value === null || value === undefined || (typeof value === "number" && !Number.isFinite(value)))
    return { value: null, class: "Unknown", evidence, reason: "no value", ...extra };
  if (!evidence.length) throw Error(`class ${cls} requires evidence ids`);
  return { value, class: cls, evidence, ...extra };
}

/** @param {string} reason @param {string[]} [evidence] */
export const unknown = (reason, evidence = []) => ({ value: null, class: "Unknown", evidence, reason });

/** Follow every evidence id of an evidenced value back to its records (provenance trace). */
/** @param {ReturnType<typeof createRegistry>} registry @param {{evidence?:string[]}|null} ev */
export function traceProvenance(registry, ev) {
  return (ev?.evidence ?? []).map((id) => {
    const r = registry.require(id);
    return {
      id,
      class: r.class,
      kind: r.kind,
      source: r.source ?? r.calibration?.source ?? null,
      scope: r.scope,
      rights: r.rights ?? null,
    };
  });
}

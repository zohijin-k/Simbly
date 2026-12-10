// Spec Pack Engine: brand-independent virtual PC profiles.
// Three layers are kept apart:
//   physical    hardware facts (core counts, memory capacity, GPU type …)
//   parameters  abstract model inputs (per-core throughput tables, bandwidth …) — via a model/illustrative record
//   measured    directly measured performance metrics on the anchor reference device
// Throughput is never derived from core counts, and GPU performance is never derived from VRAM.
import { CLASSES } from "../../engine/evidence.mjs";

export const PHYSICAL_FIELDS = {
  "cpu.performanceCores": { label: "성능 코어", unit: "개", type: "int" },
  "cpu.efficiencyCores": { label: "효율 코어", unit: "개", type: "int" },
  "cpu.logicalThreads": { label: "동시 처리 스레드", unit: "개", type: "int" },
  "memory.capacityGB": { label: "메모리 용량", unit: "GB", type: "number" },
  "gpu.type": { label: "그래픽 종류", unit: "", type: "string" },
  "gpu.vramGB": { label: "그래픽 메모리", unit: "GB", type: "number" },
  "storage.capacityGB": { label: "저장 공간", unit: "GB", type: "number" },
};
export const PARAMETER_FIELDS = {
  "cpu.throughputModel": { label: "CPU 처리 성능 모델", ref: true },
  "gpu.throughput": { label: "GPU 처리 성능", unit: "" },
  "storage.throughputMBps": { label: "저장장치 속도", unit: "MB/s" },
  "storage.latencyMs": { label: "저장장치 지연", unit: "ms" },
};
export const MEASURED_FIELDS = {
  "cpu.singleThreadCUps": { label: "단일 작업 처리량", unit: "CU/s" },
  "cpu.allCoreCUps": { label: "전체 코어 처리량", unit: "CU/s" },
  "memory.streamGBps": { label: "메모리 읽기 처리량", unit: "GB/s" },
};

function checkField(path, f, spec, registry, errs) {
  if (!f || typeof f !== "object") return errs.push(`${path}: missing`);
  if (f.ref !== undefined) {
    const r = registry.get(f.ref);
    if (!r) errs.push(`${path}: ref ${f.ref} not in registry`);
    return;
  }
  if (!CLASSES.includes(f.class)) errs.push(`${path}: class ${f.class}`);
  if (f.class === "Unknown" && f.value !== null) errs.push(`${path}: Unknown must have value null`);
  if (f.class !== "Unknown") {
    if (f.value === null || f.value === undefined) errs.push(`${path}: ${f.class} needs a value`);
    if (!Array.isArray(f.evidence) || !f.evidence.length) errs.push(`${path}: ${f.class} needs evidence`);
    for (const id of f.evidence ?? []) {
      const r = registry.get(id);
      if (!r) errs.push(`${path}: evidence ${id} not in registry`);
      else if (f.class === "Measured" && r.class !== "Measured") errs.push(`${path}: Measured field cites ${r.class} evidence ${id}`);
      else if (f.class === "Illustrative" && r.class !== "Illustrative") errs.push(`${path}: Illustrative field cites ${r.class} evidence ${id}`);
    }
    if (spec?.type === "int" && !Number.isInteger(f.value)) errs.push(`${path}: integer expected`);
    if (spec?.type === "number" && typeof f.value !== "number") errs.push(`${path}: number expected`);
  }
}

export function validatePack(pack, registry) {
  const errs = [];
  const p = `pack ${pack?.id}`;
  if (!/^[a-z0-9-]+$/.test(pack?.id ?? "")) errs.push(`${p}: id`);
  if (pack.virtual !== true) errs.push(`${p}: every pack must be virtual`);
  if (pack.purchaseValidated !== false) errs.push(`${p}: purchaseValidated must be false until a purchase-grade validation exists`);
  for (const k of Object.keys(PHYSICAL_FIELDS)) checkField(`${p}.physical.${k}`, pack.physical?.[k], PHYSICAL_FIELDS[k], registry, errs);
  for (const k of Object.keys(PARAMETER_FIELDS)) checkField(`${p}.parameters.${k}`, pack.parameters?.[k], PARAMETER_FIELDS[k], registry, errs);
  for (const [k, f] of Object.entries(pack.measured ?? {})) {
    if (!MEASURED_FIELDS[k]) errs.push(`${p}.measured.${k}: unknown field`);
    const r = registry.get(f.ref);
    if (!r || r.class !== "Measured") errs.push(`${p}.measured.${k}: must reference Measured evidence`);
    else if (pack.anchor && r.device !== pack.anchor.device) errs.push(`${p}.measured.${k}: evidence from other device ${r.device}`);
  }
  if (pack.anchor && !registry.doc.devices?.[pack.anchor.device]) errs.push(`${p}: anchor device unknown`);
  for (const [w, id] of Object.entries(pack.models ?? {})) {
    const r = registry.get(id);
    if (!r) {
      errs.push(`${p}.models.${w}: ${id} missing`);
      continue;
    }
    const hw = r.hardware;
    if (!hw) errs.push(`${p}.models.${w}: record has no hardware`);
    else {
      const pc = pack.physical["cpu.performanceCores"].value,
        ec = pack.physical["cpu.efficiencyCores"].value;
      if (hw.pCores !== pc || hw.eCores !== ec) errs.push(`${p}.models.${w}: model topology ${hw.pCores}+${hw.eCores} != physical ${pc}+${ec}`);
      if (!Array.isArray(hw.pSpeed) || hw.pSpeed.length !== hw.pCores) errs.push(`${p}.models.${w}: per-core throughput table required (core count alone is not a throughput)`);
    }
    if (pack.anchor && r.device && r.device !== pack.anchor.device) errs.push(`${p}.models.${w}: model from other device`);
    if (!pack.anchor && r.kind !== "illustrative") errs.push(`${p}.models.${w}: unanchored pack must use an illustrative record`);
  }
  return errs;
}

export const KNOWN_PROFILES = { "dev-tsc": ["default", "ecore-clamp"], "render-tile-32": ["default"], "blender-scene": ["default"] };

/** Packs whose required evidence is absent are excluded (e.g. DEV-1 D4 failure action), never shown with made-up values. */
export function excludedPacks(doc, registry) {
  return doc.packs.filter((p) => p.requiresEvidence && !registry.get(p.requiresEvidence)).map((p) => ({ id: p.id, tier: p.tier, reason: `필요한 근거 ${p.requiresEvidence}가 없습니다.` }));
}

export function loadPacks(doc, registry) {
  if (doc?.schema !== "simbly-spec-pack-set-1") throw Error("unsupported pack set schema");
  const packs = doc.packs.filter((p) => !p.requiresEvidence || registry.get(p.requiresEvidence));
  const errs = packs.flatMap((p) => validatePack(p, registry));
  for (const p of packs)
    for (const [w, prof] of Object.entries(p.profiles ?? {})) {
      if (!KNOWN_PROFILES[w]?.includes(prof)) errs.push(`pack ${p.id}.profiles.${w}: unknown profile ${prof}`);
      if (!p.anchor) errs.push(`pack ${p.id}.profiles.${w}: an execution profile needs an anchor device`);
    }
  const ids = packs.map((p) => p.id);
  if (new Set(ids).size !== ids.length) errs.push("duplicate pack id");
  if (packs.length < 3) errs.push("at least three packs required");
  if (errs.length) throw Error("Invalid spec packs:\n" + errs.join("\n"));
  return packs;
}

/** Overall evidence level of a pack, for a plain-language label. */
export function packEvidenceLevel(pack, registry) {
  if (!pack.anchor) return "Illustrative";
  const m = registry.get(pack.models?.["render-tile-32"]);
  return m?.class === "Modeled" ? "Measured+Modeled" : "Measured";
}

/** Resolve a field (inline or ref) into { value, class, evidence, unit }. */
export function resolveField(field, registry) {
  if (field?.ref) {
    const r = registry.require(field.ref);
    if (r.kind === "device-fact") return { value: r.value, class: r.class, evidence: [r.id], unit: r.unit ?? "" };
    if (r.kind === "model")
      return { value: r.hardware, class: r.class, evidence: [r.id], unit: "", validation: r.validation.status, estimateOnly: r.class === "Unknown", classReason: r.classReason ?? null };
    if (r.kind === "illustrative") return { value: r.hardware ?? r.description, class: "Illustrative", evidence: [r.id], unit: "" };
  }
  return { value: field?.value ?? null, class: field?.class ?? "Unknown", evidence: field?.evidence ?? [], unit: "" };
}

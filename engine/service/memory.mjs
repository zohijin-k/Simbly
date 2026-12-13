// Memory Experience: open / close virtual programs and add work data, then see whether the SAME total demand fits
// in each capacity. Pure arithmetic on user-editable Illustrative demands. Nothing is allocated on the real system,
// and nothing is predicted about compression, swap or slowdown when demand exceeds capacity.
import { evidenced, unknown } from "../evidence.mjs";

/** @param {number} x */
const r2 = (x) => Math.round(x * 100) / 100;

/** Workspace: { open: [programId], data: [dataId], overrides: { [id]: gb } } */
/**
 * @returns {import("./types.d.ts").Workspace}
 */
export function emptyWorkspace() {
  return { open: [], data: [], overrides: {} };
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {string} id
 * @param {Record<string,number>} [overrides]
 */
export function demandOf(config, id, overrides = {}) {
  const [lo, hi] = config.memory.demandRange ?? [0, 64];
  const item = config.memory.programs.find((p) => p.id === id) ?? config.memory.data.find((d) => d.id === id);
  if (!item) throw Error("unknown memory item " + id);
  const v = overrides[id] ?? item.gb;
  if (!(typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi)) throw Error(`${id}: demand must be within [${lo}, ${hi}] GB`);
  return v;
}

/**
 * @param {import("./types.d.ts").Workspace} ws
 * @param {string} id
 */
export function openProgram(ws, id) {
  return ws.open.includes(id) ? ws : { ...ws, open: [...ws.open, id] };
}

/** Closing a program also discards its work data (the data lived inside that program). */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").Workspace} ws
 * @param {string} id
 */
export function closeProgram(config, ws, id) {
  const drop = new Set(config.memory.data.filter((d) => d.program === id).map((d) => d.id));
  return { ...ws, open: ws.open.filter((x) => x !== id), data: ws.data.filter((d) => !drop.has(d)) };
}

/** Adding data opens its program first (you cannot hold photos in a photo editor that is not running). Data can be added repeatedly. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").Workspace} ws
 * @param {string} dataId
 */
export function addData(config, ws, dataId) {
  const d = config.memory.data.find((x) => x.id === dataId);
  if (!d) throw Error("unknown data " + dataId);
  return { ...openProgram(ws, d.program), data: [...ws.data, dataId] };
}

/**
 * @param {import("./types.d.ts").Workspace} ws
 * @param {string} dataId
 */
export function removeData(ws, dataId) {
  const i = ws.data.lastIndexOf(dataId);
  return i < 0 ? ws : { ...ws, data: ws.data.filter((_, k) => k !== i) };
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").Workspace} ws
 * @param {string} id
 * @param {number} gb
 */
export function setDemand(config, ws, id, gb) {
  const overrides = { ...ws.overrides, [id]: gb };
  demandOf(config, id, overrides); // validate
  return { ...ws, overrides };
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").Workspace} ws
 */
export function memoryDemand(config, ws) {
  /** @type {{id:string,label:string,gb:number,kind:"system"|"program"|"data",program?:string,count?:number}[]} */
  const items = [{ id: "system", label: config.memory.systemLabel, gb: config.memory.systemGb, kind: "system" }];
  for (const id of ws.open) {
    const p = config.memory.programs.find((x) => x.id === id);
    if (!p) throw Error("unknown program " + id);
    items.push({ id, label: p.label, gb: demandOf(config, id, ws.overrides), kind: "program" });
  }
  /** @type {Record<string, number>} */
  const counts = {};
  for (const id of ws.data) counts[id] = (counts[id] ?? 0) + 1;
  for (const [id, n] of Object.entries(counts)) {
    // Stored selections are validated against the input catalogue (state-codec); this names the item if one slips through.
    const d = config.memory.data.find((x) => x.id === id);
    if (!d) throw Error("unknown data " + id);
    if (!ws.open.includes(d.program)) throw Error(`${id} requires ${d.program} to be open`);
    items.push({ id, label: n > 1 ? `${d.label} ×${n}` : d.label, gb: r2(demandOf(config, id, ws.overrides) * n), kind: "data", program: d.program, count: n });
  }
  const total = r2(items.reduce((a, x) => a + x.gb, 0));
  return { items, total };
}

/** Same workspace against several capacities. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").Workspace} ws
 * @param {number[]} [capacities]
 */
export function memoryComparison(config, ws, capacities = config.memory.capacities) {
  if (!capacities?.length) throw Error("at least one capacity");
  for (const cap of capacities)
    if (!(typeof cap === "number" && Number.isFinite(cap) && cap > 0)) throw Error(`capacity must be a positive number: ${cap}`);
  const { items, total } = memoryDemand(config, ws);
  /** @param {number} v */
  const ev = (v) => evidenced(v, "Illustrative", config.memory.evidence);
  const rows = capacities.map((cap) => {
    const fits = total <= cap;
    return {
      capacityGb: cap,
      demandGb: ev(total),
      fits,
      remainingGb: fits ? ev(r2(cap - total)) : ev(0),
      overGb: fits ? ev(0) : ev(r2(total - cap)),
      usedFraction: total / cap,
      // Deliberately Unknown: what the OS does beyond capacity (compression, swap, slowdown) is not modeled.
      overBehavior: fits ? null : unknown("용량을 넘는 수요에서 운영체제가 메모리 압축·스왑을 쓰며 그 영향(지연 정도)은 검증하지 않아 예측하지 않습니다."),
    };
  });
  const smallestFitting = rows.filter((r) => r.fits).map((r) => r.capacityGb).sort((a, b) => a - b)[0] ?? null;
  return { items, totalGb: total, rows, smallestFitting };
}

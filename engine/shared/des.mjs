// Simbly 2.0 feasibility prototype: deterministic discrete-event resource simulation.
//
// Model class: piecewise-constant-rate fluid simulation (a DES whose events are
// arrivals, tile completions and job completions). Between two events every
// thread progresses at a constant rate, so the exact state at any instant can be
// recovered from the trace by linear interpolation (seek without re-simulating).
//
// No DOM, Node, clock or random dependencies: the same input always yields the
// same trace, in Node and in the browser.
//
// Units: compute work in CU ("compute units", a virtual unit defined by a
// calibration kernel), streaming work in bytes. CU are NOT application seconds,
// FPS, watts or benchmark scores.

export const SIM_ENGINE_VERSION = "simbly-sim-0.1.0";
const EPS = 1e-12;

/**
 * @typedef {{ id: string, label?: string, kind: "compute"|"stream", tiles: number,
 *   tileWork: number, workers: number, arrival?: number }} Job
 *   tileWork is CU for compute, bytes for stream.
 * @typedef {{ id: string, label?: string, kind: "compute"|"stream", threads: number,
 *   arrival?: number }} Background  Runs until every foreground job has finished.
 * @typedef {{ jobs: Job[], background?: Background[], horizon?: number }} Scenario
 * @typedef {{ id: string, label?: string, evidence: string, pCores: number, eCores: number,
 *   pSpeed: number[], eSpeed: number, streamRatePerSpeed: number, memoryBandwidth: number|null }} Hardware
 *   pSpeed[i] = CU/s of one P core when i+1 P cores are active (DVFS table).
 */

/** Canonical JSON (sorted keys) so hashes do not depend on property order. */
export function canonical(v) {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object")
    return (
      "{" +
      Object.keys(v)
        .sort()
        .filter((k) => v[k] !== undefined)
        .map((k) => JSON.stringify(k) + ":" + canonical(v[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(v);
}
/** FNV-1a 64-bit (BigInt) — portable replay fingerprint, not a security hash. */
export function fingerprint(v) {
  let h = 0xcbf29ce484222325n;
  const s = canonical(v);
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, "0");
}

function validate(hw, sc) {
  const pos = (x) => Number.isFinite(x) && x > 0;
  if (!Number.isInteger(hw.pCores) || hw.pCores < 1) throw Error("pCores");
  if (!Number.isInteger(hw.eCores) || hw.eCores < 0) throw Error("eCores");
  if (hw.pSpeed.length !== hw.pCores || !hw.pSpeed.every(pos))
    throw Error("pSpeed must list one positive speed per active P-core count");
  if (hw.eCores && !pos(hw.eSpeed)) throw Error("eSpeed");
  if (!pos(hw.streamRatePerSpeed)) throw Error("streamRatePerSpeed");
  if (hw.memoryBandwidth !== null && !pos(hw.memoryBandwidth))
    throw Error("memoryBandwidth");
  const ids = new Set();
  for (const j of sc.jobs) {
    if (ids.has(j.id)) throw Error("duplicate id " + j.id);
    ids.add(j.id);
    if (!["compute", "stream"].includes(j.kind)) throw Error("kind");
    if (!Number.isInteger(j.tiles) || j.tiles < 1) throw Error("tiles");
    if (!Number.isInteger(j.workers) || j.workers < 1) throw Error("workers");
    if (!pos(j.tileWork)) throw Error("tileWork");
  }
  for (const b of sc.background ?? []) {
    if (ids.has(b.id)) throw Error("duplicate id " + b.id);
    ids.add(b.id);
    if (!Number.isInteger(b.threads) || b.threads < 1) throw Error("threads");
  }
  if (!sc.jobs.length) throw Error("at least one foreground job is required");
}

// ---------------------------------------------------------------- policies
// A policy maps the active thread set to a per-thread rate (CU/s or bytes/s)
// plus a per-thread placement explanation. Policies are the replaceable
// "Resource Allocation" module; all of them are deterministic.

function waterFill(caps, total) {
  // Max-min fair split of `total` among demands capped by `caps`.
  const order = caps.map((c, i) => [c, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = new Array(caps.length).fill(0);
  let left = total,
    n = caps.length;
  for (const [c, i] of order) {
    const share = left / n;
    out[i] = Math.min(c, share);
    left -= out[i];
    n--;
  }
  return out;
}

function pSpeedAt(hw, activeP) {
  return hw.pSpeed[Math.max(0, Math.min(activeP, hw.pCores) - 1)];
}

/** Fair share with migration (primary model M3). */
export function fairSharePolicy(threads, hw) {
  const n = threads.length;
  const activeP = Math.min(n, hw.pCores),
    activeE = Math.min(Math.max(n - hw.pCores, 0), hw.eCores);
  const pS = pSpeedAt(hw, activeP);
  const capacity = activeP * pS + activeE * hw.eSpeed;
  const cpuRate = n ? capacity / n : 0;
  return finish(threads, hw, () => cpuRate, {
    activeP,
    activeE,
    capacity,
    pSpeed: pS,
  });
}

/**
 * Static placement: a thread is pinned to a core class when it is admitted
 * (P if a P slot is free, else E, else "shared") and never migrates.
 * When threads outnumber cores, all threads time-share total capacity.
 */
export function staticPolicy(threads, hw) {
  const n = threads.length,
    cores = hw.pCores + hw.eCores;
  const pinned = (c) => threads.filter((t) => t.pin === c).length;
  let freeP = hw.pCores - pinned("P"),
    freeE = hw.eCores - pinned("E");
  // Threads admitted while oversubscribed take whatever slot is free now.
  const cls = threads.map((t) => {
    if (t.pin === "P" || t.pin === "E") return t.pin;
    if (freeP > 0) return freeP--, "P";
    if (freeE > 0) return freeE--, "E";
    return "shared";
  });
  const activeP = Math.min(cls.filter((c) => c === "P").length, hw.pCores),
    activeE = Math.min(cls.filter((c) => c === "E").length, hw.eCores);
  const pS = pSpeedAt(hw, Math.max(activeP, 1));
  const capacity = activeP * pS + activeE * hw.eSpeed;
  return finish(
    threads,
    hw,
    (i) => (n > cores ? capacity / n : cls[i] === "P" ? pS : hw.eSpeed),
    { activeP, activeE, capacity, pSpeed: pS },
  );
}
staticPolicy.pin = (active, hw) => {
  const p = active.filter((t) => t.pin === "P").length,
    e = active.filter((t) => t.pin === "E").length;
  return p < hw.pCores ? "P" : e < hw.eCores ? "E" : "shared";
};

function finish(threads, hw, cpuRateOf, meta) {
  const cpu = threads.map((_, i) => cpuRateOf(i));
  const rates = cpu.slice();
  const streamIdx = threads.flatMap((t, i) => (t.kind === "stream" ? [i] : []));
  let bandwidthUsed = 0,
    bandwidthLimited = false;
  if (streamIdx.length) {
    const caps = streamIdx.map((i) => cpu[i] * hw.streamRatePerSpeed);
    const alloc =
      hw.memoryBandwidth === null ? caps : waterFill(caps, hw.memoryBandwidth);
    streamIdx.forEach((i, k) => {
      rates[i] = alloc[k];
      bandwidthUsed += alloc[k];
      if (alloc[k] < caps[k] - EPS * caps[k]) bandwidthLimited = true;
    });
  }
  return {
    rates,
    resources: {
      ...meta,
      threads: threads.length,
      cores: hw.pCores + hw.eCores,
      oversubscribed: threads.length > hw.pCores + hw.eCores,
      bandwidthUsed,
      bandwidthLimited,
    },
  };
}

export const POLICIES = { fairShare: fairSharePolicy, static: staticPolicy };

// ---------------------------------------------------------------- simulate

/**
 * @param {Hardware} hw
 * @param {Scenario} scenario
 * @param {{ policy?: keyof typeof POLICIES }} [options]
 */
export function simulate(hw, scenario, options = {}) {
  validate(hw, scenario);
  const policyName = options.policy ?? "fairShare";
  const policy = POLICIES[policyName];
  if (!policy) throw Error("unknown policy " + policyName);
  const horizon = scenario.horizon ?? 3600;
  const input = { engine: SIM_ENGINE_VERSION, hw, scenario, policy: policyName };

  const jobs = scenario.jobs.map((j) => ({
    ...j,
    arrival: j.arrival ?? 0,
    nextTile: 0,
    done: 0,
    start: null,
    end: null,
  }));
  const bgs = (scenario.background ?? []).map((b) => ({
    ...b,
    arrival: b.arrival ?? 0,
  }));
  // Deterministic arrival agenda: (time, id).
  const agenda = [
    ...jobs.map((j) => ({ t: j.arrival, id: j.id, type: "job" })),
    ...bgs.map((b) => ({ t: b.arrival, id: b.id, type: "background" })),
  ].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));

  /** @type {{id:string, owner:string, kind:string, background:boolean, tile:number|null, remaining:number, total:number}[]} */
  let active = [];
  const events = [],
    segments = [];
  let t = 0;
  const byId = new Map(jobs.map((j) => [j.id, j]));

  const pinFor = () => (policy.pin ? policy.pin(active, hw) : null);
  const takeTile = (job, threadId) => {
    if (job.nextTile >= job.tiles) return null;
    const tile = job.nextTile++;
    events.push({ t, type: "tile-start", job: job.id, thread: threadId, tile });
    return tile;
  };
  const admit = (a) => {
    if (a.type === "job") {
      const job = byId.get(a.id);
      job.start = t;
      events.push({ t, type: "job-arrival", job: job.id, tiles: job.tiles });
      for (let w = 0; w < job.workers; w++) {
        const id = `${job.id}#${w}`;
        const tile = takeTile(job, id);
        if (tile === null) break;
        active.push({
          id,
          pin: pinFor(),
          owner: job.id,
          kind: job.kind,
          background: false,
          tile,
          remaining: job.tileWork,
          total: job.tileWork,
        });
      }
    } else {
      const b = bgs.find((x) => x.id === a.id);
      events.push({ t, type: "background-start", job: b.id, threads: b.threads });
      for (let w = 0; w < b.threads; w++)
        active.push({
          id: `${b.id}#${w}`,
          pin: pinFor(),
          owner: b.id,
          kind: b.kind,
          background: true,
          tile: null,
          remaining: Infinity,
          total: Infinity,
        });
    }
  };
  const foregroundLeft = () => jobs.some((j) => j.end === null);

  let guard = 0;
  while (foregroundLeft()) {
    if (++guard > 1_000_000) throw Error("event limit exceeded");
    while (agenda.length && agenda[0].t <= t + EPS) admit(agenda.shift());
    if (!foregroundLeft()) break;
    const { rates, resources } = policy(active, hw);
    let dt = agenda.length ? agenda[0].t - t : Infinity;
    active.forEach((th, i) => {
      if (Number.isFinite(th.remaining) && rates[i] > 0)
        dt = Math.min(dt, th.remaining / rates[i]);
    });
    if (!Number.isFinite(dt)) throw Error("simulation cannot make progress");
    if (t + dt > horizon) throw Error("horizon exceeded");
    segments.push({
      t0: t,
      t1: t + dt,
      resources,
      threads: active.map((th, i) => ({
        id: th.id,
        owner: th.owner,
        kind: th.kind,
        background: th.background,
        tile: th.tile,
        remaining0: th.remaining,
        total: th.total,
        rate: rates[i],
      })),
    });
    t += dt;
    const finished = [];
    active.forEach((th, i) => {
      if (!Number.isFinite(th.remaining)) return;
      th.remaining -= rates[i] * dt;
      if (th.remaining <= EPS * Math.max(1, th.total)) finished.push(th);
    });
    finished.sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const th of finished) {
      const job = byId.get(th.owner);
      job.done++;
      events.push({ t, type: "tile-end", job: job.id, thread: th.id, tile: th.tile });
      const next = takeTile(job, th.id);
      if (next === null) {
        active = active.filter((x) => x !== th);
        if (job.done === job.tiles) {
          job.end = t;
          events.push({ t, type: "job-end", job: job.id });
        }
      } else {
        th.tile = next;
        th.remaining = job.tileWork;
      }
    }
  }
  for (const b of bgs) events.push({ t, type: "background-stop", job: b.id });
  const summary = {
    makespan: Math.max(...jobs.map((j) => j.end)),
    jobs: jobs.map((j) => ({
      id: j.id,
      label: j.label ?? j.id,
      start: j.start,
      end: j.end,
      duration: j.end - j.start,
    })),
  };
  const trace = {
    engine: SIM_ENGINE_VERSION,
    policy: policyName,
    inputFingerprint: fingerprint(input),
    hardware: hw,
    scenario,
    segments,
    events,
    summary,
  };
  trace.traceFingerprint = fingerprint({ segments, events, summary });
  return trace;
}

// ---------------------------------------------------------------- replay / adapter

/** Exact state at time t, reconstructed from the trace (Visualization Adapter input). */
export function frameAt(trace, time) {
  const end = trace.summary.makespan;
  const t = Math.max(0, Math.min(time, end));
  const segs = trace.segments;
  let lo = 0,
    hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  const seg = segs[lo];
  const atEnd = t >= end - EPS;
  const threads = atEnd
    ? []
    : seg.threads.map((th) => {
        const remaining = Number.isFinite(th.remaining0)
          ? Math.max(0, th.remaining0 - th.rate * (t - seg.t0))
          : Infinity;
        return {
          ...th,
          progress: Number.isFinite(th.total) ? 1 - remaining / th.total : null,
        };
      });
  const past = trace.events.filter((e) => e.t <= t + EPS);
  const jobs = trace.scenario.jobs.map((j) => {
    const done = past.filter((e) => e.type === "tile-end" && e.job === j.id).length;
    const started = past.filter((e) => e.type === "tile-start" && e.job === j.id).length;
    const running = threads.filter((x) => x.owner === j.id);
    const partial = running.reduce((a, x) => a + (x.progress ?? 0), 0);
    return {
      id: j.id,
      label: j.label ?? j.id,
      kind: j.kind,
      tiles: j.tiles,
      done,
      running: running.length,
      queued: j.tiles - started,
      progress: (done + partial) / j.tiles,
      finished: done === j.tiles,
    };
  });
  return {
    t,
    end,
    resources: atEnd ? null : seg.resources,
    threads,
    jobs,
    explanation: atEnd ? [] : explain(seg, trace.hardware),
  };
}

/** Human-readable reasons for the current rates. Explains the model, not reality. */
export function explain(seg, hw) {
  const r = seg.resources,
    out = [];
  const cores = hw.pCores + hw.eCores;
  out.push({
    code: "threads",
    text: `실행 중 스레드 ${r.threads}개 / 코어 ${cores}개`,
  });
  if (r.oversubscribed)
    out.push({
      code: "oversubscribed",
      text: `스레드가 코어보다 많아 각 스레드가 코어 시간의 ${((cores / r.threads) * 100).toFixed(0)}%만 받습니다.`,
    });
  if (r.activeE > 0)
    out.push({
      code: "efficiency-cores",
      text: `효율 코어 ${r.activeE}개가 사용됩니다. 효율 코어 속도는 성능 코어의 ${((hw.eSpeed / hw.pSpeed[0]) * 100).toFixed(0)}%로 보정되었습니다.`,
    });
  if (r.activeP > 1 && r.pSpeed < hw.pSpeed[0])
    out.push({
      code: "dvfs",
      text: `성능 코어 ${r.activeP}개 동시 사용 시 코어당 속도가 단일 사용 대비 ${((r.pSpeed / hw.pSpeed[0]) * 100).toFixed(0)}%입니다.`,
    });
  if (r.bandwidthLimited)
    out.push({
      code: "memory-bandwidth",
      text: `메모리 스트리밍 작업이 대역폭 상한(${(hw.memoryBandwidth / 1e9).toFixed(0)} GB/s)을 나눠 씁니다.`,
    });
  return out;
}

/** Compare two traces of the SAME scenario on different hardware/policies. */
export function compareTraces(a, b) {
  if (fingerprint(a.scenario) !== fingerprint(b.scenario))
    return { comparable: false, reason: "Different workload scenarios" };
  return {
    comparable: true,
    makespan: { a: a.summary.makespan, b: b.summary.makespan, ratio: b.summary.makespan / a.summary.makespan },
    jobs: a.summary.jobs.map((ja) => {
      const jb = b.summary.jobs.find((x) => x.id === ja.id);
      return { id: ja.id, label: ja.label, a: ja.duration, b: jb.duration, ratio: jb.duration / ja.duration };
    }),
  };
}

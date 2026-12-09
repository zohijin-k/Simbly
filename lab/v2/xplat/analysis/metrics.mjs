// Error, repeatability and drift metrics for cross-hardware evaluation.
import { median, mean } from "../kit/node/common.mjs";
import { scenarioThreads } from "../kit/node/common.mjs";

/** Summary of prediction errors over a set of rows {measured, predicted}. */
export function errorSummary(rows) {
  if (!rows.length) return null;
  const ape = rows.map((r) => Math.abs(r.predicted - r.measured) / r.measured);
  const spe = rows.map((r) => (r.predicted - r.measured) / r.measured);
  const abs = rows.map((r) => Math.abs(r.predicted - r.measured));
  const worstI = ape.indexOf(Math.max(...ape));
  return {
    n: rows.length,
    medianApe: median(ape),
    maxApe: Math.max(...ape),
    meanApe: mean(ape),
    worst: rows[worstI].id,
    maeSeconds: mean(abs),
    rmseSeconds: Math.sqrt(mean(abs.map((x) => x * x))),
    meanSignedPe: mean(spe),
    medianSignedPe: median(spe),
    overPredicted: spe.filter((x) => x > 0).length,
  };
}

/** Concurrency bucket relative to the device topology. */
export function concurrencyBucket(threads, { P, E, logical }) {
  if (threads <= P) return `1-${P} threads (<= P cores)`;
  if (threads <= P + E) return `${P + 1}-${P + E} threads (<= physical cores)`;
  if (threads <= logical) return `${P + E + 1}-${logical} threads (SMT range)`;
  return `>${logical} threads (oversubscribed)`;
}

export function groupBy(rows, key) {
  const g = {};
  for (const r of rows) (g[key(r)] ??= []).push(r);
  return g;
}

/** Spearman rank correlation. */
export function spearman(xs, ys) {
  const rank = (a) => {
    const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]);
    const r = new Array(a.length);
    for (let i = 0; i < idx.length; ) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const rx = rank(xs),
    ry = rank(ys);
  const mx = mean(rx),
    my = mean(ry);
  let n = 0,
    dx = 0,
    dy = 0;
  for (let i = 0; i < rx.length; i++) {
    n += (rx[i] - mx) * (ry[i] - my);
    dx += (rx[i] - mx) ** 2;
    dy += (ry[i] - my) ** 2;
  }
  return dx && dy ? n / Math.sqrt(dx * dy) : null;
}

/** Repeatability (per-scenario CV) and drift (normalised value vs run order). */
export function repeatability(protocol, observed, runs, threshold = 0.05) {
  const cvs = protocol.scenarios.map((s) => ({ id: s.id, cv: observed[s.id].cv }));
  const metric = (r) => (r.pool ? r.pool.jobSeconds : r.makespan);
  const norm = runs.map((r) => ({ order: r.order, v: metric(r) / observed[r.scenario].median }));
  const half = Math.floor(runs.length / 2);
  const firstHalf = norm.filter((x) => x.order < half).map((x) => x.v);
  const secondHalf = norm.filter((x) => x.order >= half).map((x) => x.v);
  // Start skew = latest task start after the shared go signal (derived from task starts, so older Mac files work too).
  const skews = runs.filter((r) => r.tasks.length).map((r) => {
    const skew = Math.max(...r.tasks.map((t) => t.start));
    return { id: r.scenario, skew, rel: skew / r.makespan };
  });
  return {
    fractionCvAtMostThreshold: cvs.filter((c) => c.cv <= threshold).length / cvs.length,
    threshold,
    maxCv: Math.max(...cvs.map((c) => c.cv)),
    aboveThreshold: cvs.filter((c) => c.cv > threshold).map((c) => ({ id: c.id, cv: c.cv })),
    drift: {
      spearmanOrderVsNormalisedValue: spearman(norm.map((x) => x.order), norm.map((x) => x.v)),
      meanNormalisedFirstHalf: firstHalf.length ? mean(firstHalf) : null,
      meanNormalisedSecondHalf: secondHalf.length ? mean(secondHalf) : null,
      note: "Positive rho / second half > first half = runs got slower over the session (e.g. sustained power or thermal limits).",
    },
    startSkew: skews.length
      ? { medianSeconds: median(skews.map((s) => s.skew)), maxSeconds: Math.max(...skews.map((s) => s.skew)), maxFractionOfMakespan: Math.max(...skews.map((s) => s.rel)) }
      : null,
  };
}

export { scenarioThreads };

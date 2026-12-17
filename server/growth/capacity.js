// Weekly capacity: how many hours of planned work a person really finishes, learned from their own history.
//
// Stages (more history, more model):
//   0-1 weeks  not enough data: say so, fall back to a standard week
//   2-7 weeks  recency-weighted average of finished hours, with a band from the spread of past weeks
//   8+ weeks   ridge regression of finished hours on the week's context (busy, travelling, low energy,
//              deadlines, a hard-work period), plus the 20th and 80th percentiles of its leave-one-out errors
//
// "Finished" = hours of blocks ticked Done (Partly counts half). Everything here is pure and tested.

export const MIN_WEEKS = 2;
export const RIDGE_WEEKS = 8;
const r1 = (n) => Math.round(n * 10) / 10;

/** Weighted mean; the newest value has weight 1, each step back is multiplied by `decay`. Input is oldest first. */
export function weightedMean(values, decay = 0.8) {
  let num = 0; let den = 0;
  for (let i = values.length - 1, w = 1; i >= 0; i--, w *= decay) { num += values[i] * w; den += w; }
  return den ? num / den : null;
}

/** q in 0..1, linear interpolation. */
export function quantile(values, q) {
  if (!values.length) return null;
  const a = [...values].sort((x, y) => x - y);
  const pos = (a.length - 1) * q; const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

/** Solve A x = b (small, dense) by Gaussian elimination with partial pivoting. */
export function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** Ridge regression with an unpenalised intercept. X rows are feature arrays. Returns { intercept, coef }. */
export function ridgeFit(X, y, lambda = 1) {
  const n = X.length; const p = X[0].length;
  const D = X.map((row) => [1, ...row]);
  const A = Array.from({ length: p + 1 }, () => new Array(p + 1).fill(0));
  const b = new Array(p + 1).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= p; j++) {
      b[j] += D[i][j] * y[i];
      for (let k = 0; k <= p; k++) A[j][k] += D[i][j] * D[i][k];
    }
  }
  for (let j = 1; j <= p; j++) A[j][j] += lambda;
  const w = solve(A, b);
  return w ? { intercept: w[0], coef: w.slice(1) } : null;
}
const predict = (m, x) => m.intercept + m.coef.reduce((s, c, i) => s + c * x[i], 0);

export const FEATURES = [
  ['busy', 'Busy or deadline week', (c) => (c.weekType === 'busy' ? 1 : 0)],
  ['travel', 'Travelling', (c) => (c.weekType === 'travel' ? 1 : 0)],
  ['light', 'Light week', (c) => (c.weekType === 'light' ? 1 : 0)],
  ['lowEnergy', 'Low energy', (c) => (c.energy === 'low' ? 1 : 0)],
  ['highEnergy', 'High energy', (c) => (c.energy === 'high' ? 1 : 0)],
  ['deadlines', 'Each hard deadline', (c) => Math.min(5, c.deadlines || 0)],
  ['hard', 'Hard-work period', (c) => (c.hard ? 1 : 0)],
];
const featureRow = (ctx) => FEATURES.map(([, , f]) => f(ctx || {}));

/**
 * history: [{ planned, done, ctx:{weekType,energy,deadlines,hard} }] oldest first (planned = calendar hours, done = finished hours)
 * thisWeek: { ctx, planned }  the week being looked at
 */
export function capacity({ history, thisWeek }) {
  const rows = history.filter((w) => w.planned > 0);
  const n = rows.length;
  const plan = thisWeek?.planned ?? 0;
  if (n < MIN_WEEKS) return { method: 'none', weeks: n, plan: r1(plan), verdict: 'unknown', typical: null, reliable: null, effects: [] };

  const done = rows.map((w) => w.done);
  let expected; let lo; let hi; let method; let effects = [];
  if (n < RIDGE_WEEKS) {
    expected = weightedMean(done);
    const sd = Math.sqrt(done.reduce((s, v) => s + (v - expected) ** 2, 0) / Math.max(1, n - 1));
    const band = Math.max(sd, expected * 0.1);
    lo = Math.max(0, expected - 0.85 * band); hi = expected + 0.85 * band; method = 'average';
  } else {
    const table = rows.map((w) => featureRow(w.ctx));
    // only features that actually differ between the person's weeks can be learned
    const keep = FEATURES.map((_, j) => j).filter((j) => table.some((r) => r[j] !== table[0][j]));
    const X = table.map((r) => keep.map((j) => r[j]));
    const fit = (A, y) => (A[0].length ? ridgeFit(A, y, 1.5) : null);
    const model = fit(X, done);
    if (!model) { expected = weightedMean(done); lo = quantile(done, 0.2); hi = quantile(done, 0.8); method = 'average'; } else {
      const loo = rows.map((_, i) => {
        const m = fit(X.filter((__, k) => k !== i), done.filter((__, k) => k !== i));
        return m ? done[i] - predict(m, X[i]) : 0;
      });
      const f = featureRow(thisWeek?.ctx); const xr = keep.map((j) => f[j]);
      // never promise more than the best week they have actually had, plus a little
      const ceil = Math.max(...done) * 1.1;
      expected = Math.min(ceil, Math.max(0, predict(model, xr)));
      lo = Math.max(0, Math.min(expected, expected + quantile(loo, 0.2))); hi = Math.min(ceil, Math.max(expected, expected + quantile(loo, 0.8))); method = 'ridge';
      effects = keep.map((j, k) => ({ key: FEATURES[j][0], label: FEATURES[j][1], hours: r1(model.coef[k]) })).filter((e) => Math.abs(e.hours) >= 0.5 && e.key !== 'highEnergy' && e.key !== 'light');
    }
  }
  const reliable = r1(lo);
  const gap = r1(plan - expected);
  const verdict = plan <= hi ? (plan > expected * 1.1 ? 'stretch' : 'fits') : 'over';
  return { method, weeks: n, plan: r1(plan), expected: r1(expected), typical: { lo: r1(lo), hi: r1(hi) }, reliable, gap, verdict, effects };
}

/**
 * Per-area advice. areas: [{id,name,target,importance,done[] oldest first}] (done in the area's own unit).
 * Suggests a lower target when the person usually finishes well under half to two thirds of it, never for the most important areas.
 */
export function areaAdvice(areas) {
  return areas.map((a) => {
    const vals = (a.done || []).filter((v) => v !== null && v !== undefined);
    if (vals.length < 2) return { id: a.id, name: a.name, target: a.target, usual: null, ratio: null, suggestion: null };
    const usual = weightedMean(vals);
    const ratio = a.target > 0 ? usual / a.target : null;
    let suggestion = null;
    if (ratio !== null && ratio < 0.65 && (a.importance || 2) < 3) suggestion = { kind: 'lower', target: Math.max(0.5, Math.round(usual * 1.3 * 2) / 2) };
    else if (ratio !== null && ratio < 0.65) suggestion = { kind: 'keep', note: 'it is a high priority' };
    else if (ratio !== null && ratio >= 1.15) suggestion = { kind: 'raise', target: Math.round(usual * 2) / 2 };
    return { id: a.id, name: a.name, target: a.target, usual: r1(usual), ratio: ratio === null ? null : Math.round(ratio * 100) / 100, suggestion };
  });
}

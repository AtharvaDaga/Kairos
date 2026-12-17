// Results next to effort.
//
// Effort is what a person did (hours, sessions, days). A result is what came of it: marks, the share of
// applications that got a reply, or how a week felt (health, mental peace, time with people...).
// A domain only counts as a success when the results back the effort up:
//
//   success = 40% effort + 60% result      (effort only, flagged, when no result is logged yet)
//
// Everything here is a pure function so it can be tested without a database.
import { tipsFor } from './advice.js';
import { fmtNum } from './engine.js';

export const OUTCOME_KINDS = ['rating', 'percent', 'number'];
export const RATING_MAX = 5;
export const EFFORT_SHARE = 0.4;
const CARRY_WEEKS = 2; // a result logged recently still counts for the weeks after it

// Starter results. Everyone can rename, retarget, add or hide them on the Targets page.
export const DEFAULT_OUTCOMES = [
  { id: 'marks', domain: 'pro', area_id: 'uni', name: 'Marks and grades', kind: 'percent', unit: '%', target: 70, lower_better: false, auto: null },
  { id: 'response', domain: 'pro', area_id: 'search', name: 'Job response rate', kind: 'percent', unit: '%', target: 20, lower_better: false, auto: 'job_response' },
  { id: 'health', domain: 'per', area_id: null, name: 'Health', kind: 'rating', unit: '/ 5', target: 4, lower_better: false, auto: null },
  { id: 'fitness', domain: 'per', area_id: 'ex', name: 'Exercise and fitness', kind: 'rating', unit: '/ 5', target: 4, lower_better: false, auto: null },
  { id: 'diet_felt', domain: 'per', area_id: 'diet', name: 'Diet', kind: 'rating', unit: '/ 5', target: 4, lower_better: false, auto: null },
  { id: 'peace', domain: 'per', area_id: null, name: 'Mental peace', kind: 'rating', unit: '/ 5', target: 4, lower_better: false, auto: null },
  { id: 'spirit', domain: 'spi', area_id: 'med', name: 'Spiritual connection', kind: 'rating', unit: '/ 5', target: 4, lower_better: false, auto: null },
  { id: 'social', domain: 'soc', area_id: 'fam', name: 'Time with people', kind: 'rating', unit: '/ 5', target: 4, lower_better: false, auto: null },
];

const r1 = (n) => Math.round(n * 10) / 10;
const clamp01 = (n) => Math.max(0, Math.min(1, n));

/** 0..1 for one logged value against its target (null when there is no value). */
export function resultScore(o, value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  const v = Number(value);
  const t = Number(o.target) || 0;
  if (o.kind === 'rating') {
    if (t <= 1) return clamp01(v >= t ? 1 : 0);
    return clamp01((v - 1) / (t - 1));
  }
  if (o.lower_better) return v <= 0 ? 1 : clamp01(t / v);
  return t > 0 ? clamp01(v / t) : null;
}

/** The value counting for a week: that week's own log, else the latest log from the weeks just before. */
export function valueAt(series, idx) {
  for (let back = 0; back <= CARRY_WEEKS; back++) {
    const v = series[idx - back];
    if (v !== null && v !== undefined) return { value: v, stale: back > 0 };
  }
  return { value: null, stale: false };
}

/** Combines effort and result (both 0..100 or null) into the success score of a domain. */
export function combine(effort, result) {
  if (result === null || result === undefined) return effort ?? null;
  if (effort === null || effort === undefined) return r1(result);
  return r1(EFFORT_SHARE * effort + (1 - EFFORT_SHARE) * result);
}

/** Mean result score (0..100) of a domain for week index idx, or null when nothing is logged. */
export function domainResult(outcomes, seriesById, idx, domain) {
  const scores = [];
  for (const o of outcomes.filter((x) => x.domain === domain && x.active !== false)) {
    const { value } = valueAt(seriesById[o.id] || [], idx);
    const s = resultScore(o, value);
    if (s !== null) scores.push(s);
  }
  return scores.length ? r1((100 * scores.reduce((a, b) => a + b, 0)) / scores.length) : null;
}

const fmtVal = (o, v) => (o.kind === 'rating' ? `${fmtNum(v)} out of ${RATING_MAX}` : `${fmtNum(v)}${o.unit === '%' ? '%' : o.unit ? ` ${o.unit}` : ''}`);
const fmtGoal = (o) => (o.kind === 'rating' ? `${fmtNum(o.target)} out of ${RATING_MAX}` : `${fmtNum(o.target)}${o.unit === '%' ? '%' : o.unit ? ` ${o.unit}` : ''}`);

/**
 * Compares what was done with what came of it.
 *  outcomes   [{id,name,domain,area_id,kind,unit,target,lower_better,active}]
 *  seriesById { outcomeId: [value|null per week, oldest first] }
 *  idx        index of the week being looked at
 *  areas      this week's scored areas [{id,name,pct,done,target,unit}]
 *  effort     { pro: 0..100|null, ... }  domain effort for the week
 *  tod        { morning:{n,pct}, evening:{n,pct} } how often blocks get finished by time of day (optional)
 */
export function diagnose({ outcomes, seriesById, idx, areas, effort, tod }) {
  const out = [];
  const morningBetter = !!(tod && tod.morning?.n >= 4 && tod.evening?.n >= 4 && tod.morning.pct - tod.evening.pct >= 15);
  for (const o of outcomes.filter((x) => x.active !== false)) {
    const series = seriesById[o.id] || [];
    const { value, stale } = valueAt(series, idx);
    if (value === null) {
      out.push({ outcomeId: o.id, domain: o.domain, kind: 'log', severity: 1, title: `How did "${o.name}" go?`, body: 'Log a result for it and I can tell whether your effort is paying off.', tips: [] });
      continue;
    }
    const R = resultScore(o, value);
    const area = o.area_id ? areas.find((a) => a.id === o.area_id) : null;
    const E = area && area.pct !== null && area.pct !== undefined ? area.pct : effort?.[o.domain] !== null && effort?.[o.domain] !== undefined ? effort[o.domain] / 100 : null;
    const effortText = area ? `${fmtNum(area.done)} of ${fmtNum(area.target)} ${area.unit} of ${area.name}` : 'your effort in this domain';
    const base = { outcomeId: o.id, domain: o.domain, areaId: area?.id || null, value, stale, result: Math.round(R * 100), effort: E === null ? null : Math.round(E * 100) };

    // a result that has slipped three weeks running (judged on the logged values, not the capped scores)
    const raw = [series[idx - 2], series[idx - 1], series[idx]];
    const dir = o.lower_better ? -1 : 1;
    const slipped = raw.every((v) => v !== null && v !== undefined)
      && dir * (raw[0] - raw[1]) > 0 && dir * (raw[1] - raw[2]) > 0 && R < 1;
    if (slipped) {
      out.push({ ...base, kind: 'falling', severity: 3, title: `${o.name} has slipped three weeks in a row`, body: `It is now ${fmtVal(o, value)} against a goal of ${fmtGoal(o)}. Catch it early: change one thing this week.`, tips: tipsFor(o, E !== null && E >= 0.75 ? 'approach' : 'time', { morningBetter }) });
      continue;
    }
    if (E === null) {
      if (R < 0.85) out.push({ ...base, kind: 'nodata', severity: 1, title: `${o.name}: ${fmtVal(o, value)} against a goal of ${fmtGoal(o)}`, body: 'I cannot see how much effort went into this yet. Tag your blocks with an area and tick them off, and I can tell whether it is time or approach.', tips: [] });
      continue;
    }
    if (E >= 0.75 && R < 0.65) {
      out.push({ ...base, kind: 'approach', severity: 4, title: `${o.name}: the effort is there, the result is not`, body: `You put in ${effortText}, yet ${o.name.toLowerCase()} is ${fmtVal(o, value)} against a goal of ${fmtGoal(o)}. More hours alone is unlikely to fix it. How you spend them probably is.`, tips: tipsFor(o, 'approach') });
    } else if (E < 0.6 && R < 0.65) {
      out.push({ ...base, kind: 'time', severity: 3, title: `${o.name}: it needs more time first`, body: `Only ${Math.round(E * 100)}% of the planned effort happened (${effortText}), and the result is ${fmtVal(o, value)} against ${fmtGoal(o)}. Here the result follows the effort, so start by protecting the time.`, tips: tipsFor(o, 'time', { morningBetter }) });
    } else if (E < 0.6 && R >= 0.85) {
      out.push({ ...base, kind: 'efficient', severity: 0, title: `${o.name}: a good result on less effort`, body: `${fmtVal(o, value)} against a goal of ${fmtGoal(o)}, with ${Math.round(E * 100)}% of the planned effort. Your target for ${area?.name || 'this'} may be higher than you need. Protect what is working.`, tips: [] });
    } else if (E >= 0.75 && R >= 0.85) {
      out.push({ ...base, kind: 'working', severity: 0, title: `${o.name}: it is working`, body: `${fmtVal(o, value)} against a goal of ${fmtGoal(o)}, with the effort to match. Keep doing what you are doing.`, tips: [] });
    } else if (R < 0.85) {
      out.push({ ...base, kind: 'close', severity: 1, title: `${o.name}: getting there`, body: `${fmtVal(o, value)} against a goal of ${fmtGoal(o)}. A small push on ${area?.name || 'the habits behind it'} should close the gap.`, tips: tipsFor(o, E >= 0.75 ? 'approach' : 'time', { morningBetter }).slice(0, 2) });
    }
  }
  return out.sort((a, b) => b.severity - a.severity);
}

// The Kairos scoring model. Pure functions: feed in a week of activity, get scores out.
//
//   area score   = min(100, done / target x 100)            (overachieving is capped)
//   domain score = importance-weighted average of its areas
//   life score   = weighted sum of the four domain scores
//   focus rank   = importance x gap x domain weight x (2 if the domain is neglected)
//
// "done" counts Done as 100%, Partly as 50%, Skipped / not ticked as 0.

import { DOMAIN_IDS, DOMAINS } from './areas.js';

export const FACTOR = { done: 1, partly: 0.5, skipped: 0, planned: 0 };
export const BANDS = [
  { min: 85, id: 'good', label: 'Thriving' },
  { min: 70, id: 'ok', label: 'On track' },
  { min: 50, id: 'warn', label: 'Needs focus' },
  { min: -1, id: 'bad', label: 'Neglected' },
];
export function grade(score) {
  if (score === null || score === undefined) return { id: 'mute', label: 'No data' };
  const b = BANDS.find((x) => score >= x.min) || BANDS[BANDS.length - 1];
  return { id: b.id, label: b.label };
}

const r1 = (n) => Math.round(n * 10) / 10;

/** How much one area got done this week, plus how much was planned. */
export function areaProgress(area, tasks, extra = {}) {
  const mine = tasks.filter((t) => t.area === area.id);
  let done = 0;
  let planned = 0;
  if (area.kind === 'hours') {
    for (const t of mine) {
      const f = FACTOR[t.status] ?? 0;
      planned += t.duration / 60;
      if (t.status === 'skipped') continue;
      done += (t.actual != null ? t.actual : t.duration * f) / 60;
    }
  } else if (area.kind === 'days') {
    const perDay = new Map();
    for (const t of mine) {
      planned += 1;
      perDay.set(t.day, Math.min(1, (perDay.get(t.day) || 0) + (FACTOR[t.status] ?? 0)));
    }
    for (const d of extra.habitDays || []) perDay.set(d, 1);
    for (const d of extra.mealDays || []) perDay.set(d, 1);
    done = [...perDay.values()].reduce((a, b) => a + b, 0);
  } else {
    for (const t of mine) {
      planned += 1;
      done += FACTOR[t.status] ?? 0;
    }
    done += (extra.habitDays || []).length + (extra.mealCount || 0);
  }
  return { done: r1(done), planned: r1(planned) };
}

/**
 * week = { tasks:[{day,duration,area,status,actual}], habitDays:{areaId:[dayIdx]}, mealDays:{areaId:[dayIdx]}, mealCount:{areaId:n} }
 */
export function scoreWeek({ areas, weights, tasks = [], habitDays = {}, mealDays = {}, mealCount = {} }) {
  const out = [];
  for (const a of areas.filter((x) => x.active !== false)) {
    const { done, planned } = areaProgress(a, tasks, { habitDays: habitDays[a.id], mealDays: mealDays[a.id], mealCount: mealCount[a.id] });
    const pct = a.target > 0 ? Math.min(1, done / a.target) : null;
    out.push({ ...a, done, planned, pct });
  }
  const domains = {};
  for (const d of DOMAIN_IDS) {
    const list = out.filter((a) => a.domain === d && a.pct !== null);
    const wsum = list.reduce((n, a) => n + a.importance, 0);
    domains[d] = { score: wsum ? r1((100 * list.reduce((n, a) => n + a.importance * a.pct, 0)) / wsum) : null };
  }
  const present = DOMAIN_IDS.filter((d) => domains[d].score !== null);
  const wTotal = present.reduce((n, d) => n + (weights[d] ?? 0), 0);
  const life = wTotal ? r1(present.reduce((n, d) => n + (weights[d] ?? 0) * domains[d].score, 0) / wTotal) : null;
  const hasData = tasks.some((t) => t.area) || Object.values(habitDays).some((x) => x?.length) || Object.values(mealDays).some((x) => x?.length) || Object.values(mealCount).some((x) => x > 0);
  return { areas: out, domains, life, hasData };
}

/**
 * A domain is "neglected" when its latest score is under 40, or it fell 8+ points over 4 weeks.
 * history = array of domain scores (oldest first, null when a week had no data).
 */
export function isNeglected(history) {
  const n = history.length;
  const last = history[n - 1];
  if (last === null || last === undefined) return false;
  const prev = history[n - 5];
  return last < 40 || (prev !== null && prev !== undefined && prev - last >= 8);
}

export function fmtNum(n) { return Number.isInteger(n) ? String(n) : String(r1(n)); }

/** Ranks where to focus next. areaHist = { areaId: [pct per week, oldest first] }. */
export function focusRanking({ week, weights, domainHistory, areaHist = {} }) {
  const neglected = Object.fromEntries(DOMAIN_IDS.map((d) => [d, isNeglected(domainHistory[d] || [])]));
  const items = [];
  for (const a of week.areas) {
    if (a.pct === null) continue;
    const gap = 1 - a.pct;
    if (gap <= 0.001) continue;
    const score = a.importance * gap * (weights[a.domain] ?? 0) * (neglected[a.domain] ? 2 : 1);
    items.push({ areaId: a.id, name: a.name, domain: a.domain, score: Math.round(score * 1000) / 1000, gap, neglected: neglected[a.domain], reason: reasonFor(a, areaHist[a.id] || [], neglected[a.domain], domainHistory[a.domain] || []) });
  }
  items.sort((x, y) => y.score - x.score);
  return { items, neglected };
}

function reasonFor(a, hist, neglected, dh) {
  const parts = [];
  if (a.done === 0) parts.push(`Nothing logged yet against a target of ${fmtNum(a.target)} ${a.unit}.`);
  else parts.push(`${fmtNum(a.done)} of ${fmtNum(a.target)} ${a.unit} this week.`);
  const recent = hist.slice(-4).filter((x) => x !== null && x !== undefined);
  const below = recent.filter((x) => x < 0.7).length;
  if (recent.length >= 3 && below >= 3) parts.push(`Below target in ${below} of the last ${recent.length} weeks.`);
  if (neglected && dh.length >= 5 && dh[dh.length - 5] !== null && dh[dh.length - 5] - dh[dh.length - 1] >= 8) {
    parts.push(`${DOMAINS[a.domain].label} fell ${Math.round(dh[dh.length - 5] - dh[dh.length - 1])} points in 4 weeks.`);
  } else if (neglected && dh[dh.length - 1] < 40) {
    parts.push(`${DOMAINS[a.domain].label} is under 40, so it gets extra weight.`);
  }
  return parts.join(' ');
}

/** What can wait: areas already on target with the lowest importance. */
export function deferList(week) {
  return week.areas.filter((a) => a.pct !== null && a.pct >= 0.9).sort((a, b) => a.importance - b.importance).slice(0, 3).map((a) => ({ areaId: a.id, name: a.name, domain: a.domain, pct: a.pct }));
}

const COMPLETE = { done: 1, partly: 0.5, skipped: 0, planned: 0 };
export function completionRate(list) {
  if (!list.length) return null;
  return list.reduce((n, t) => n + (COMPLETE[t.status] ?? 0), 0) / list.length;
}

/**
 * Turns past tasks into habits-of-the-week facts: when you actually finish things.
 * pastTasks = [{day,start,status,area}] from completed weeks (oldest first doesn't matter).
 */
export function timePatterns(pastTasks, areaFilter) {
  const list = pastTasks.filter((t) => t.area && (!areaFilter || areaFilter(t.area)));
  const byDay = Array.from({ length: 7 }, (_, d) => ({ day: d, n: 0, pct: null, rate: null }));
  for (let d = 0; d < 7; d++) {
    const r = completionRate(list.filter((t) => t.day === d));
    byDay[d] = { day: d, n: list.filter((t) => t.day === d).length, pct: r === null ? null : Math.round(r * 100) };
  }
  const bucket = (f) => { const l = list.filter(f); const r = completionRate(l); return { n: l.length, pct: r === null ? null : Math.round(r * 100) }; };
  return {
    byDay,
    tod: { morning: bucket((t) => t.start < 720), afternoon: bucket((t) => t.start >= 720 && t.start < 1080), evening: bucket((t) => t.start >= 1080) },
  };
}

/** Plain-language observations, each with a tone: good | warn | ok. */
export function buildInsights({ patterns, week, domainHistory, areaHist, areas }) {
  const out = [];
  const { morning, evening } = patterns.tod;
  if (morning.n >= 4 && evening.n >= 4 && morning.pct - evening.pct >= 15) {
    out.push({ tone: 'warn', title: 'Evenings are where plans slip', body: `Blocks after 6 PM were finished ${evening.pct}% of the time; morning blocks ${morning.pct}%. Move your most important blocks to the morning.` });
  }
  for (const a of week.areas) {
    const h = (areaHist[a.id] || []).filter((x) => x !== null && x !== undefined);
    if (h.length >= 4 && h.slice(-4).every((x) => x >= 0.9) && a.pct !== null) {
      out.push({ tone: 'good', title: `${a.name}: 90%+ for ${h.slice(-4).length} weeks`, body: 'Nothing to change here. Keep protecting those hours.' });
      break;
    }
  }
  const zero = week.areas.find((a) => {
    const h = (areaHist[a.id] || []).slice(-8).filter((x) => x !== null && x !== undefined);
    return h.length >= 5 && h.filter((x) => x === 0).length >= 3;
  });
  if (zero) out.push({ tone: 'warn', title: `${zero.name} comes in bursts`, body: `Zero in at least 3 of your last 8 weeks. A small slot every weekday is easier to keep than one big weekly one.` });
  for (const d of DOMAIN_IDS) {
    const h = (domainHistory[d] || []).filter((x) => x !== null && x !== undefined);
    let run = 0;
    for (let i = h.length - 1; i > 0 && h[i] < h[i - 1]; i--) run++;
    if (run >= 3) { out.push({ tone: 'warn', title: `${DOMAINS[d].label} has fallen ${run} weeks in a row`, body: `From ${Math.round(h[h.length - 1 - run])} to ${Math.round(h[h.length - 1])}. Give it a fixed, small slot in your plan this week.` }); break; }
  }
  const best = patterns.byDay.filter((x) => x.pct !== null && x.n >= 3).sort((a, b) => b.pct - a.pct)[0];
  if (best && out.length < 5) out.push({ tone: 'ok', title: `${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][best.day]} is your strongest day`, body: `${best.pct}% of planned blocks were completed. Put your hardest block there.` });
  return out.slice(0, 5);
}

/** A short written weekly review (used by the Growth page, Alber and the Sunday email). */
export function writeReview({ life, prevLife, domains, prevDomains, focus, weights }) {
  if (life === null) return 'No activity is logged for this week yet. Tag your blocks with an area and tick them off, and I will score the week.';
  const delta = prevLife === null || prevLife === undefined ? null : Math.round(life - prevLife);
  const parts = [`Your Life score was ${Math.round(life)} (${grade(life).label})${delta === null ? '' : delta === 0 ? ', unchanged' : delta > 0 ? `, up ${delta}` : `, down ${-delta}`}.`];
  const ranked = DOMAIN_IDS.filter((d) => domains[d].score !== null).sort((a, b) => domains[b].score - domains[a].score);
  if (ranked.length > 1) {
    parts.push(`Strongest: ${DOMAINS[ranked[0]].label} (${Math.round(domains[ranked[0]].score)}). Weakest: ${DOMAINS[ranked[ranked.length - 1]].label} (${Math.round(domains[ranked[ranked.length - 1]].score)}).`);
  }
  const top = focus.slice(0, 3);
  if (top.length) parts.push(`Next week, focus on ${top.map((f) => f.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`);
  return parts.join(' ');
}

/** Seven cells for the heatmap: 'd' (done), 'p' (partly) or '' (nothing). */
export function dayCells(area, tasks, extra = {}) {
  const mine = tasks.filter((t) => t.area === area.id);
  const cells = [];
  for (let d = 0; d < 7; d++) {
    let v = 0;
    for (const t of mine.filter((x) => x.day === d)) {
      v += area.kind === 'hours' ? ((t.status === 'skipped' ? 0 : t.actual != null ? (t.actual > 0 ? 1 : 0) : FACTOR[t.status] ?? 0)) : FACTOR[t.status] ?? 0;
    }
    if ((extra.habitDays || []).includes(d) || (extra.mealDays || []).includes(d)) v = Math.max(v, 1);
    if ((extra.habitPartial || []).includes(d)) v = Math.max(v, 0.5);
    cells.push(v >= 1 ? 'd' : v > 0 ? 'p' : '');
  }
  return cells;
}

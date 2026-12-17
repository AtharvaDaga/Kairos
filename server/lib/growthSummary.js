// Builds the full Growth payload for one person and one week. Shared by the
// Growth page, Alber, the Sunday email and the admin overview.
import { q } from '../db.js';
import { DOMAINS, DOMAIN_IDS } from '../growth/areas.js';
import { scoreWeek, grade, focusRanking, deferList, timePatterns, buildInsights, writeReview, dayCells } from '../growth/engine.js';
import { getAreas, getOutcomes, loadOutcomeLogs, loadWeeks } from './data.js';
import { combine, diagnose, domainResult, resultScore, valueAt } from '../growth/outcomes.js';
import { addDays, isoWeek, nowInTz, mondayOf, rangeLabel, weekTitle } from './dates.js';

const N = 12;
const r1 = (n) => (n === null || n === undefined ? null : Math.round(n * 10) / 10);

export function lastCompletedMonday(tz) {
  return addDays(mondayOf(nowInTz(tz).date), -7);
}

export async function pipelineFor(userId) {
  const { rows: tr } = await q("SELECT id, fields FROM trackers WHERE user_id = $1 AND template_key = 'job_applications' ORDER BY id LIMIT 1", [userId]);
  if (!tr[0]) return null;
  const { rows } = await q('SELECT data FROM tracker_rows WHERE tracker_id = $1', [tr[0].id]);
  const st = (r) => String(r.data?.status || '');
  const applied = rows.filter((r) => ['Applied', 'Response', 'Interview', 'Offer'].includes(st(r)) || (st(r) === 'Closed' && r.data?.applied_on)).length;
  const responses = rows.filter((r) => ['Response', 'Interview', 'Offer'].includes(st(r))).length;
  const interviews = rows.filter((r) => ['Interview', 'Offer'].includes(st(r))).length;
  const offers = rows.filter((r) => st(r) === 'Offer').length;
  return {
    trackerId: tr[0].id,
    stages: [
      { label: 'Roles saved', n: rows.length }, { label: 'Applications sent', n: applied },
      { label: 'Responses', n: responses }, { label: 'Interviews', n: interviews }, { label: 'Offers', n: offers },
    ],
    responseRate: applied ? Math.round((responses / applied) * 100) : null,
    rows: rows.length,
  };
}

// Every domain counts the same: what a person gets out of each one is measured by results, not by a fixed weight.
const EQUAL = Object.fromEntries(DOMAIN_IDS.map((d) => [d, 1 / DOMAIN_IDS.length]));
const mean = (list) => { const v = list.filter((x) => x !== null && x !== undefined); return v.length ? r1(v.reduce((a, b) => a + b, 0) / v.length) : null; };

export async function growthSummary(user, weekMonday) {
  const mondays = Array.from({ length: N }, (_, i) => addDays(weekMonday, (i - (N - 1)) * 7));
  const weights = EQUAL;
  const [areas, outcomes] = await Promise.all([getAreas(user.id), getOutcomes(user.id)]);
  const data = await loadWeeks(user.id, mondays);
  const logs = await loadOutcomeLogs(user.id, mondays);
  const scored = mondays.map((m) => scoreWeek({ areas, weights, ...data.get(m) }));
  const cur = scored[N - 1];
  const prev = scored[N - 2];

  // results: one value per week per outcome (null when nothing was logged)
  const seriesById = Object.fromEntries(outcomes.map((o) => [o.id, mondays.map((m) => (logs[o.id]?.[m] ? Number(logs[o.id][m].value) : null))]));
  const pipe = outcomes.some((o) => o.auto === 'job_response') ? await pipelineFor(user.id) : null;
  for (const o of outcomes) {
    if (o.auto === 'job_response' && pipe?.responseRate !== null && pipe && pipe.stages[1].n >= 5 && seriesById[o.id][N - 1] === null) seriesById[o.id][N - 1] = pipe.responseRate;
  }
  const effortOf = (s, d) => (s.hasData ? r1(s.domains[d].score) : null);
  const resultHist = Object.fromEntries(DOMAIN_IDS.map((d) => [d, mondays.map((_, i) => domainResult(outcomes, seriesById, i, d))]));
  const successHist = Object.fromEntries(DOMAIN_IDS.map((d) => [d, scored.map((s, i) => combine(effortOf(s, d), resultHist[d][i]))]));
  const dHist = successHist;
  const lifeHist = mondays.map((_, i) => mean(DOMAIN_IDS.map((d) => successHist[d][i])));
  const areaHist = Object.fromEntries(areas.map((a) => [a.id, scored.map((s) => (s.hasData ? s.areas.find((x) => x.id === a.id)?.pct ?? null : null))]));
  const focus = focusRanking({ week: cur, weights, domainHistory: dHist, areaHist });
  const today = nowInTz(user.tz).date;
  const curMonday = mondayOf(today);

  // time patterns come from finished weeks only
  const pastWeeks = mondays.filter((m) => m < curMonday).slice(-8);
  const past = pastWeeks.flatMap((m) => data.get(m).tasks);
  const patterns = Object.fromEntries(DOMAIN_IDS.map((d) => [d, timePatterns(past, (aid) => areas.find((a) => a.id === aid)?.domain === d)]));
  patterns.all = timePatterns(past);

  const domains = {};
  for (const d of DOMAIN_IDS) {
    const score = successHist[d][N - 1];
    const prevScore = successHist[d][N - 2];
    const effort = effortOf(cur, d);
    const result = resultHist[d][N - 1];
    domains[d] = {
      id: d, label: DOMAINS[d].label, weight: weights[d], score, prev: prevScore,
      delta: score !== null && prevScore !== null ? Math.round(score - prevScore) : null,
      grade: grade(score), neglected: focus.neglected[d], spark: dHist[d],
      effort, result, effortOnly: score !== null && result === null,
    };
  }
  const life = lifeHist[N - 1];
  const prevLife = lifeHist[N - 2];
  const hasResults = outcomes.some((o) => valueAt(seriesById[o.id], N - 1).value !== null);

  const outAreas = cur.areas.map((a) => {
    const hist = scored.slice(-8).map((s, i) => {
      const x = s.areas.find((y) => y.id === a.id);
      return { week: `W${isoWeek(mondays[N - 8 + i]).week}`, done: s.hasData ? x?.done ?? 0 : null, pct: s.hasData ? x?.pct ?? null : null };
    });
    const prevArea = prev.areas.find((y) => y.id === a.id);
    return {
      id: a.id, name: a.name, domain: a.domain, kind: a.kind, unit: a.unit, target: a.target, importance: a.importance,
      done: a.done, planned: a.planned, pct: a.pct, delta: prev.hasData && prevArea ? r1(a.done - prevArea.done) : null,
      hist, hit: hist.filter((h) => h.pct !== null && h.pct >= 1).length, weeksWithData: hist.filter((h) => h.pct !== null).length,
    };
  });

  // hours per week stacked by professional area (hour-based areas only)
  const hourAreas = areas.filter((a) => a.kind === 'hours' && a.domain === 'pro');
  const hoursByWeek = {
    weeks: mondays.map((m) => `W${isoWeek(m).week}`),
    series: hourAreas.map((a) => ({ areaId: a.id, name: a.name, values: scored.map((s) => (s.hasData ? s.areas.find((x) => x.id === a.id)?.done ?? 0 : null)) })),
    target: hourAreas.reduce((n, a) => n + a.target, 0),
  };

  // heat map of the selected week (areas counted in days / times)
  const week = data.get(weekMonday);
  const heat = areas.filter((a) => a.kind !== 'hours').slice(0, 8).map((a) => ({
    areaId: a.id, name: a.name, domain: a.domain,
    cells: dayCells(a, week.tasks, { habitDays: week.habitDays[a.id], habitPartial: week.habitPartial[a.id], mealDays: week.mealDays[a.id] }),
  }));

  const effort = Object.fromEntries(DOMAIN_IDS.map((d) => [d, domains[d].effort]));
  const diagnosis = diagnose({ outcomes, seriesById, idx: N - 1, areas: cur.hasData ? cur.areas : [], effort, tod: patterns.all.tod });
  const outOutcomes = outcomes.map((o) => {
    const { value, stale } = valueAt(seriesById[o.id], N - 1);
    const s = resultScore(o, value);
    return {
      id: o.id, name: o.name, domain: o.domain, areaId: o.area_id, kind: o.kind, unit: o.unit, target: Number(o.target), lowerBetter: o.lower_better, auto: o.auto,
      value, stale, loggedThisWeek: logs[o.id]?.[weekMonday] !== undefined, score: s === null ? null : Math.round(s * 100),
      note: logs[o.id]?.[weekMonday]?.note || '',
      history: mondays.slice(-8).map((m, i) => ({ week: `W${isoWeek(m).week}`, value: seriesById[o.id][N - 8 + i] })),
    };
  });

  const insights = buildInsights({ patterns: patterns.all, week: cur, domainHistory: dHist, areaHist, areas });
  let review = writeReview({ life, prevLife, domains: Object.fromEntries(DOMAIN_IDS.map((d) => [d, { score: domains[d].score }])), focus: focus.items, weights });
  const top = diagnosis.find((x) => x.severity >= 3);
  if (top) review += ` The thing to look at first: ${top.title.toLowerCase()}.`;
  else if (life !== null && !hasResults) review += ' Add this week\'s results so I can tell whether your effort is paying off.';

  return {
    week: { id: weekMonday, title: weekTitle(weekMonday), range: rangeLabel(weekMonday), inProgress: weekMonday >= curMonday, isFuture: weekMonday > curMonday },
    hasData: cur.hasData || hasResults, hasAnyData: scored.some((s) => s.hasData) || Object.values(seriesById).some((v) => v.some((x) => x !== null)), hasResults,
    life: { score: life, prev: prevLife, delta: life !== null && prevLife !== null ? Math.round(life - prevLife) : null, grade: grade(life), history: lifeHist },
    weights, domains, areas: outAreas, outcomes: outOutcomes, diagnosis,
    history: { weeks: mondays.map((m) => `W${isoWeek(m).week}`), life: lifeHist, domains: dHist },
    hoursByWeek, heat, focus: focus.items.slice(0, 5), defer: deferList(cur), patterns, insights, review,
  };
}

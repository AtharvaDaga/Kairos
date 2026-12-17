// Loads a person's past weeks and runs the capacity model on them.
import { q } from '../db.js';
import { getAreas } from './data.js';
import { loadWeeks } from './data.js';
import { addDays, mondayOf, nowInTz } from './dates.js';
import { areaProgress } from '../growth/engine.js';
import { areaAdvice, capacity } from '../growth/capacity.js';

const finished = (t) => (t.status === 'done' ? 1 : t.status === 'partly' ? 0.5 : 0) * ((t.actual || t.duration) / 60);

export async function capacityFor(user, weekId) {
  const cur = mondayOf(nowInTz(user.tz).date);
  const target = weekId || cur;
  const mondays = Array.from({ length: 12 }, (_, i) => addDays(cur, -7 * (12 - i))); // 12 past weeks, oldest first
  const data = await loadWeeks(user.id, mondays);
  const { rows: pr } = await q('SELECT week_id, data FROM weekly_priorities WHERE user_id = $1 AND week_id = ANY($2::date[])', [user.id, [...mondays, target]]);
  const ctxOf = (wk) => { const d = pr.find((r) => r.week_id === wk)?.data || {}; return { weekType: d.weekType || 'normal', energy: d.energy || 'medium', deadlines: (d.deadlines || []).length, hard: false }; };
  const areas = await getAreas(user.id);
  const history = [];
  const perArea = Object.fromEntries(areas.map((a) => [a.id, []]));
  for (const m of mondays) {
    const w = data.get(m);
    const tagged = w.tasks.filter((t) => t.area);
    // a week only counts once the person ticked something off; an untouched week is a week that was never reviewed, not a week of zero
    if (tagged.length && tagged.some((t) => t.status !== 'planned')) {
      history.push({ week: m, planned: tagged.reduce((s, t) => s + t.duration / 60, 0), done: tagged.reduce((s, t) => s + finished(t), 0), ctx: ctxOf(m) });
      for (const a of areas) perArea[a.id].push(areaProgress(a, w.tasks, { habitDays: w.habitDays[a.id], mealDays: w.mealDays[a.id], mealCount: w.mealCount[a.id] }).done);
    }
  }
  const planned = areas.reduce((s, a) => s + (a.target || 0) * (a.hpu || 0), 0);
  const cap = capacity({ history, thisWeek: { ctx: ctxOf(target), planned } });
  const advice = areaAdvice(areas.map((a) => ({ id: a.id, name: a.name, target: a.target, importance: a.importance, done: perArea[a.id] })));
  return { ...cap, week: target, history: history.slice(-8).map((h) => ({ week: h.week, planned: Math.round(h.planned * 10) / 10, done: Math.round(h.done * 10) / 10 })), areas: advice };
}

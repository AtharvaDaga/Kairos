// Shared database reads used by several routes.
import { q } from '../db.js';
import { DEFAULT_WEIGHTS } from '../growth/areas.js';
import { addDays } from './dates.js';

export const mapTask = (r) => ({
  id: r.id, day: r.day, start: r.start, duration: r.duration, title: r.title, notes: r.notes,
  priority: r.priority, category: r.category, area: r.area, status: r.status, actual: r.actual, source: r.source,
});

export async function getAreas(userId, { all = false } = {}) {
  const { rows } = await q(
    `SELECT id, name, domain, kind, unit, target, importance, hpu, active, sort, from_box FROM user_areas
     WHERE user_id = $1 ${all ? '' : 'AND active'} ORDER BY sort, name`,
    [userId],
  );
  return rows;
}

export async function getWeights(userId) {
  const { rows } = await q("SELECT value FROM user_settings WHERE user_id = $1 AND key = 'domainWeights'", [userId]);
  return { ...DEFAULT_WEIGHTS, ...(rows[0]?.value || {}) };
}

export async function getOutcomes(userId, { all = false } = {}) {
  const { rows } = await q(
    `SELECT id, domain, area_id, name, kind, unit, target, lower_better, auto, active, sort FROM outcomes
     WHERE user_id = $1 ${all ? '' : 'AND active'} ORDER BY sort, name`,
    [userId],
  );
  return rows;
}

/** { outcomeId: { 'YYYY-MM-DD' monday: value } } for the given weeks. */
export async function loadOutcomeLogs(userId, mondays) {
  const { rows } = await q('SELECT outcome_id, week_id, value, note FROM outcome_logs WHERE user_id = $1 AND week_id = ANY($2::date[])', [userId, mondays]);
  const out = {};
  for (const r of rows) (out[r.outcome_id] ||= {})[r.week_id] = { value: r.value, note: r.note };
  return out;
}

export async function getSettings(userId) {
  const { rows } = await q('SELECT key, value FROM user_settings WHERE user_id = $1', [userId]);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function getProfile(userId) {
  const { rows } = await q('SELECT diet, exercise, set_at FROM profiles WHERE user_id = $1', [userId]);
  const r = rows[0] || { diet: {}, exercise: {}, set_at: null };
  return { diet: r.diet, exercise: r.exercise, setAt: r.set_at };
}

/**
 * Everything the scoring engine needs for a list of weeks (Monday dates).
 * Returns Map monday -> { tasks, habitDays, habitPartial, mealDays, mealCount }
 */
export async function loadWeeks(userId, mondays) {
  const out = new Map(mondays.map((m) => [m, { tasks: [], habitDays: {}, habitPartial: {}, mealDays: {}, mealCount: {} }]));
  if (!mondays.length) return out;
  const lo = mondays.reduce((a, b) => (a < b ? a : b));
  const hi = addDays(mondays.reduce((a, b) => (a > b ? a : b)), 6);
  const { rows: tasks } = await q(
    `SELECT id, week_id AS wk, day_index AS day, start_min AS start, duration_min AS duration, title, area, status, actual_min AS actual
     FROM tasks WHERE user_id = $1 AND week_id = ANY($2::date[])`,
    [userId, mondays],
  );
  for (const t of tasks) out.get(t.wk)?.tasks.push(t);

  const { rows: logs } = await q(
    `SELECT h.area_id, h.per_day, l.day, l.count FROM habit_logs l JOIN habits h ON h.id = l.habit_id
     WHERE h.user_id = $1 AND l.day BETWEEN $2 AND $3 AND l.count > 0`,
    [userId, lo, hi],
  );
  const mondaySet = new Set(mondays);
  for (const l of logs) {
    if (!l.area_id) continue;
    const idx = Math.round((Date.parse(l.day) - Date.parse(lo)) / 86400000);
    const mon = addDays(lo, Math.floor(idx / 7) * 7);
    if (!mondaySet.has(mon)) continue;
    const d = ((idx % 7) + 7) % 7;
    const w = out.get(mon);
    const bucket = l.count >= l.per_day ? w.habitDays : w.habitPartial;
    (bucket[l.area_id] ||= []).push(d);
  }

  const { rows: ticks } = await q(
    `SELECT week_id AS wk, day_index AS day, slot FROM meal_ticks WHERE user_id = $1 AND week_id = ANY($2::date[])`,
    [userId, mondays],
  );
  for (const w of mondays) {
    const mine = ticks.filter((t) => t.wk === w);
    const perDay = new Map();
    for (const t of mine) perDay.set(t.day, (perDay.get(t.day) || 0) + 1);
    const good = [...perDay.entries()].filter(([, n]) => n >= 3).map(([d]) => d);
    if (good.length) out.get(w).mealDays.diet = good;
    const cooked = mine.filter((t) => t.slot === 'lunch' || t.slot === 'dinner').length;
    if (cooked) out.get(w).mealCount.cook = cooked;
  }
  return out;
}

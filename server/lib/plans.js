// The "Plan" area's data: where the plan comes from (sources), its success, and PDF import.
import { q } from '../db.js';
import { getOutcomes, loadOutcomeLogs, loadWeeks, getProfile } from './data.js';
import { addDays, mondayOf, nowInTz } from './dates.js';
import { areaProgress } from '../growth/engine.js';
import { resultScore } from '../growth/outcomes.js';

// Free starter plans everyone can pick. Success is the average across people who used the plan (shown once 20+ have).
export const STARTER_PLANS = [
  { key: 'balanced_veg_1800', title: 'Balanced vegetarian 1,800', type: 'diet', note: 'Free · reviewed by a dietitian · India and Australia' },
  { key: 'strength_3', title: 'Strength, 3 days', type: 'exercise', note: 'Free · reviewed' },
  { key: 'beginner_walking', title: 'Beginner walking', type: 'exercise', note: 'Free · reviewed' },
  { key: 'exam_simple_meals', title: 'Exam-season simple meals', type: 'diet', note: 'Free · quick meals for heavy weeks' },
];
const MIN_USERS = 20;

async function starterSuccess(key) {
  const r = (await q(
    `SELECT count(*)::int AS n, round(avg((success->>'success')::numeric)) AS avg
     FROM plan.plans WHERE body->>'starterKey' = $1 AND success ? 'success'`, [key])).rows[0];
  return r.n >= MIN_USERS ? Number(r.avg) : null;
}

export async function planSources(user) {
  const active = (await q(
    `SELECT p.id, p.kind, p.source, p.title, p.status, p.updated_at, u.name AS pro_name, pr.profession
     FROM plan.plans p LEFT JOIN users u ON u.id = p.pro_id LEFT JOIN practitioners pr ON pr.user_id = p.pro_id
     WHERE p.owner_id = $1 AND p.status = 'active' ORDER BY p.updated_at DESC LIMIT 1`, [user.id])).rows[0];
  const starters = [];
  for (const s of STARTER_PLANS) starters.push({ ...s, success: await starterSuccess(s.key) });
  return {
    active: active ? { id: active.id, kind: active.kind, source: active.source, title: active.title, proName: active.pro_name, profession: active.profession, updatedAt: active.updated_at } : null,
    starters,
  };
}

export async function useStarter(user, key) {
  const s = STARTER_PLANS.find((x) => x.key === key);
  if (!s) throw Object.assign(new Error('Unknown plan.'), { status: 400 });
  await q("UPDATE plan.plans SET status = 'archived' WHERE owner_id = $1 AND status = 'active'", [user.id]);
  const { rows } = await q(
    `INSERT INTO plan.plans (owner_id, kind, source, title, status, body) VALUES ($1,$2,'alber',$3,'active',$4::jsonb) RETURNING id`,
    [user.id, s.type, s.title, JSON.stringify({ starterKey: key })]);
  return { id: rows[0].id };
}

// Plan success: adherence (plan items you ticked) + result (your logged numbers vs goal).
export async function planSuccess(user) {
  const cur = mondayOf(nowInTz(user.tz).date);
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(cur, -7 * (11 - i)));
  const [data, outcomes, logs] = await Promise.all([loadWeeks(user.id, weeks), getOutcomes(user.id), loadOutcomeLogs(user.id, weeks)]);
  const active = (await q("SELECT id, title, kind, source, pro_id, (SELECT name FROM users WHERE id = plan.plans.pro_id) AS pro_name FROM plan.plans WHERE owner_id = $1 AND status = 'active' ORDER BY updated_at DESC LIMIT 1", [user.id])).rows[0];

  const adherenceFor = (m) => {
    const w = data.get(m); const t = w.tasks.filter((x) => x.area);
    if (!t.length) return null;
    const done = t.reduce((s, x) => s + (x.status === 'done' ? 1 : x.status === 'partly' ? 0.5 : 0), 0);
    return Math.round((done / t.length) * 100);
  };
  const resultFor = (m) => {
    const scored = outcomes.map((o) => { const v = logs[o.id]?.[m]?.value; const s = v == null ? null : resultScore(o, v); return s; }).filter((s) => s != null);
    return scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 100) : null;
  };
  const series = weeks.map((m) => {
    const a = adherenceFor(m); const r = resultFor(m);
    const success = r == null ? a : a == null ? r : Math.round(0.4 * a + 0.6 * r);
    return { week: m, adherence: a, result: r, success };
  });
  const last = [...series].reverse().find((s) => s.success != null) || { adherence: null, result: null, success: null };
  const prev = [...series].reverse().filter((s) => s.success != null)[1];
  const delta = prev && last.success != null ? last.success - prev.success : null;
  // results you track: latest value vs goal
  const results = [];
  for (const o of outcomes) {
    let value = null; let at = null;
    for (const m of [...weeks].reverse()) { if (logs[o.id]?.[m]?.value != null) { value = Number(logs[o.id][m].value); at = m; break; } }
    const prevVal = (() => { let seen = false; for (const m of [...weeks].reverse()) { const v = logs[o.id]?.[m]?.value; if (v == null) continue; if (!seen) { seen = true; continue; } return Number(v); } return null; })();
    results.push({ id: o.id, name: o.name, unit: o.unit, kind: o.kind, target: Number(o.target), value, delta: value != null && prevVal != null ? Math.round((value - prevVal) * 10) / 10 : null });
  }
  // model message: a rule on effort vs result
  let message = null; let tag = null;
  if (last.adherence != null && last.result != null) {
    const flatResult = series.filter((s) => s.result != null).slice(-3);
    const resultFlat = flatResult.length >= 3 && Math.abs(flatResult[flatResult.length - 1].result - flatResult[0].result) <= 3;
    if (last.adherence >= 70 && resultFlat && last.result < 70) { tag = 'Change your approach'; message = `You tick ${last.adherence}% of the plan, yet your result has not moved for 3 weeks. More effort alone is unlikely to help — ask your practitioner to review the plan.`; }
    else if (last.adherence < 50) { tag = 'More time'; message = `You ticked ${last.adherence}% of the plan. The plan may be sound; the gap is time. Try fewer, firmer slots.`; }
    else { tag = 'On track'; message = `Adherence ${last.adherence}% and result ${last.result}. Keep going — the numbers are moving the right way.`; }
  }
  const peers = active ? await starterSuccess((await q("SELECT body->>'starterKey' AS k FROM plan.plans WHERE id = $1", [active.id])).rows[0]?.k) : null;
  return {
    active: active ? { id: active.id, title: active.title, kind: active.kind, source: active.source, proName: active.pro_name } : null,
    success: last.success, adherence: last.adherence, result: last.result, delta,
    series: series.map((s) => ({ week: s.week, adherence: s.adherence, result: s.result, success: s.success })),
    results, message, tag, peers,
  };
}

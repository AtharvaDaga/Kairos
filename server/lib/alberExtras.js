// Gives Alber facts about your growth and this week's priorities, so advice
// can say "your Spiritual score is falling" instead of only reading the calendar.
import { q } from '../db.js';
import { growthSummary, lastCompletedMonday } from './growthSummary.js';
import { mondayOf, nowInTz } from './dates.js';

export async function alberExtras(user) {
  const sum = await growthSummary(user, lastCompletedMonday(user.tz));
  if (!sum.hasAnyData) return { hasData: false };
  const cur = mondayOf(nowInTz(user.tz).date);
  const { rows } = await q('SELECT data, skipped FROM weekly_priorities WHERE user_id = $1 AND week_id = $2', [user.id, cur]);
  return {
    hasData: true,
    life: sum.life.score,
    lifeDelta: sum.life.delta,
    domains: Object.values(sum.domains).map((d) => ({ label: d.label, score: d.score, delta: d.delta, neglected: d.neglected })),
    focus: sum.focus.slice(0, 3).map((f) => ({ name: f.name, reason: f.reason })),
    defer: sum.defer.map((d) => d.name),
    insights: sum.insights.slice(0, 3).map((i) => i.title),
    results: sum.diagnosis.filter((x) => x.severity >= 3).slice(0, 2).map((x) => ({ title: x.title, tip: x.tips?.[0] || '' })),
    priorities: rows[0] && !rows[0].skipped ? (rows[0].data.items || []).map((i) => i.title) : null,
  };
}

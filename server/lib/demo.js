// Optional sample history so the Growth charts are not empty on day one.
// Everything it writes is tagged source = 'demo' and can be removed with one click.
import { addDays } from './dates.js';

// start -> end completion ratio over the 12 sample weeks
const RATIO = {
  job: [0.85, 0.95], search: [0.35, 0.5], uni: [0.8, 0.9], study: [0.5, 0.62], proj: [0.45, 0.5], net: [0.3, 0.34],
  ex: [0.7, 0.75], diet: [0.6, 0.71], cook: [0.7, 0.8], sleep: [0.65, 0.71], med: [0.65, 0.3], refl: [0.45, 0.43],
  fam: [0.85, 0.75], comm: [0.6, 0],
};
const MINUTES = { ex: 60, net: 30, comm: 120, cook: 45 };
const CHUNK = { job: 5, uni: 2, study: 1.5, proj: 2, search: 1.5, fam: 2 };

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export async function removeDemo(c, userId) {
  await c.query("DELETE FROM tasks WHERE user_id = $1 AND source = 'demo'", [userId]);
  await c.query("DELETE FROM habit_logs WHERE source = 'demo' AND habit_id IN (SELECT id FROM habits WHERE user_id = $1)", [userId]);
  await c.query("DELETE FROM meal_ticks WHERE user_id = $1 AND source = 'demo'", [userId]);
}

export async function seedDemo(c, user, curMonday) {
  await removeDemo(c, user.id);
  const { rows: areas } = await c.query('SELECT * FROM user_areas WHERE user_id = $1 AND active ORDER BY sort', [user.id]);
  const { rows: habits } = await c.query('SELECT id, area_id FROM habits WHERE user_id = $1 AND area_id IS NOT NULL', [user.id]);
  const rand = rng(user.id * 7919 + 13);
  let added = 0;
  const weeks = 12;
  for (let w = 0; w < weeks; w++) {
    const monday = addDays(curMonday, -7 * (weeks - w));
    const t = w / (weeks - 1);
    const cursor = Array(7).fill(8 * 60);
    let seq = 0;
    const place = async (pref, dur, minStart, title, area, status, cat) => {
      for (let k = 0; k < 7; k++) {
        const d = (pref + k) % 7;
        const s = Math.max(cursor[d], minStart);
        if (s + dur > 22 * 60) continue;
        cursor[d] = s + dur + 10;
        await c.query(
          `INSERT INTO tasks (id, user_id, week_id, day_index, start_min, duration_min, title, area, status, source, category)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'demo',$10)`,
          [`demo-${monday}-${seq++}`, user.id, monday, d, s, dur, title, area, status, cat],
        );
        added++;
        return;
      }
    };
    let ai = 0;
    for (const a of areas) {
      ai++;
      const [r0, r1] = RATIO[a.id] || [0.6, 0.6];
      const ratio = Math.max(0, Math.min(1, r0 + (r1 - r0) * t + (rand() - 0.5) * 0.24));
      const target = Number(a.target);
      const cat = a.domain === 'per' ? 'health' : a.domain === 'pro' ? 'focus' : 'personal';
      if (['med', 'refl', 'sleep'].includes(a.id)) {
        const h = habits.find((x) => x.area_id === a.id);
        if (!h) continue;
        const days = Math.round(7 * ratio);
        for (let d = 0; d < days; d++) await c.query(`INSERT INTO habit_logs (habit_id, day, count, source) VALUES ($1,$2,1,'demo') ON CONFLICT DO NOTHING`, [h.id, addDays(monday, (d * 3 + ai) % 7)]);
        continue;
      }
      if (a.id === 'diet') {
        const days = Math.round(7 * ratio);
        for (let d = 0; d < days; d++) for (const slot of ['breakfast', 'lunch', 'dinner', 'snack']) await c.query(`INSERT INTO meal_ticks (user_id, week_id, day_index, slot, source) VALUES ($1,$2,$3,$4,'demo') ON CONFLICT DO NOTHING`, [user.id, monday, d, slot]);
        continue;
      }
      if (a.kind === 'hours') {
        const chunk = CHUNK[a.id] || 2;
        let planned = target;
        let doneLeft = target * ratio;
        let i = 0;
        while (planned > 0.01) {
          const h = Math.min(chunk, planned);
          planned -= h;
          const doneNow = doneLeft >= h - 0.01;
          const partly = !doneNow && doneLeft > 0.4;
          const dur = Math.round(h * 4) * 15;
          const status = doneNow ? 'done' : partly ? 'partly' : 'skipped';
          doneLeft = Math.max(0, doneLeft - h);
          await place((i * 2 + ai) % 7, dur, status === 'done' ? 8 * 60 : 18 * 60 + 30, a.name, a.id, status, cat);
          i++;
        }
      } else {
        const n = Math.max(1, Math.round(target));
        const doneN = Math.round(target * ratio);
        for (let i = 0; i < n; i++) {
          const status = i < doneN ? 'done' : 'skipped';
          await place((i * 2 + ai) % 7, MINUTES[a.id] || 45, status === 'done' ? 8 * 60 : 18 * 60 + 30, a.name, a.id, status, cat);
        }
      }
    }
  }
  return added;
}

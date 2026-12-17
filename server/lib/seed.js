import { STARTER_AREAS, STARTER_BOXES, STARTER_HABITS, DEFAULT_WEIGHTS } from '../growth/areas.js';
import { DEFAULT_OUTCOMES } from '../growth/outcomes.js';
import { syncBoxOutcomes } from './boxes.js';
import { DEFAULT_DIET, DEFAULT_EXERCISE } from '../planner/profile.js';

/** Gives a brand-new account its starter areas, habits, profile and Job applications tracker. */
export async function seedUserDefaults(c, userId, { adoptLegacy = false } = {}) {
  let weights = DEFAULT_WEIGHTS;
  const def = await c.query("SELECT value FROM app_settings WHERE key = 'default_weights'");
  if (def.rows[0]) weights = def.rows[0].value;
  await c.query(`INSERT INTO user_settings (user_id, key, value) VALUES ($1, 'domainWeights', $2::jsonb) ON CONFLICT DO NOTHING`, [userId, JSON.stringify(weights)]);

  let i = 0;
  for (const a of STARTER_AREAS) {
    await c.query(
      `INSERT INTO user_areas (user_id, id, name, domain, kind, unit, target, importance, hpu, sort)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
      [userId, a.id, a.name, a.domain, a.kind, a.unit, a.target, a.importance, a.hpu, i++],
    );
  }
  i = 0;
  for (const b of STARTER_BOXES) {
    await c.query('INSERT INTO priority_boxes (user_id, id, title, sub, area_id, sort) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [userId, b.id, b.title, b.sub, b.area_id, i++]);
    await c.query('UPDATE user_areas SET from_box = true WHERE user_id = $1 AND id = $2', [userId, b.area_id]);
  }
  await syncBoxOutcomes(c, userId);
  i = 0;
  for (const h of STARTER_HABITS) {
    await c.query('INSERT INTO habits (user_id, name, area_id, per_day, sort) VALUES ($1,$2,$3,$4,$5)', [userId, h.name, h.area_id, h.per_day, i++]);
  }
  await c.query('INSERT INTO profiles (user_id, diet, exercise) VALUES ($1,$2::jsonb,$3::jsonb) ON CONFLICT DO NOTHING', [userId, JSON.stringify(DEFAULT_DIET), JSON.stringify(DEFAULT_EXERCISE)]);


  if (adoptLegacy) {
    // The old single-user app had no accounts: the first person to sign up inherits that data.
    await c.query('UPDATE tasks SET user_id = $1 WHERE user_id IS NULL', [userId]);
    const old = await c.query(`SELECT key, value FROM settings`).catch(() => ({ rows: [] }));
    for (const r of old.rows) {
      await c.query(`INSERT INTO user_settings (user_id, key, value) VALUES ($1,$2,$3::jsonb) ON CONFLICT DO NOTHING`, [userId, r.key, JSON.stringify(r.value)]);
    }
  }
}

/** The starter results (marks, response rate, health, mental peace...). Safe to run again. */
export async function seedOutcomes(c, userId) {
  let i = 0;
  for (const o of DEFAULT_OUTCOMES) {
    await c.query(
      `INSERT INTO outcomes (user_id, id, domain, area_id, name, kind, unit, target, lower_better, auto, sort)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
      [userId, o.id, o.domain, o.area_id, o.name, o.kind, o.unit, o.target, o.lower_better, o.auto, i++],
    );
  }
}

// Priority boxes: the short list of things that matter to a person. They stay from week to week until
// the person deletes them. Each box points at a growth area and gets its weekly check-in questions.
import { q } from '../db.js';
import { STARTER_AREAS, STARTER_BOXES, DOMAIN_IDS } from '../growth/areas.js';
import { matchBank, draftQuestions } from '../growth/questions.js';

export const MAX_BOXES = Infinity;
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "box";

/** The person's boxes, with their area's domain and kind. Brand-new or old accounts get the two starters once. */
export async function getBoxes(userId, db = { query: q }) {
  const init = await db.query("SELECT 1 FROM user_settings WHERE user_id = $1 AND key = 'boxesInit'", [userId]);
  if (!init.rows[0]) {
    const have = await db.query('SELECT 1 FROM priority_boxes WHERE user_id = $1 LIMIT 1', [userId]);
    if (!have.rows[0]) await ensureStarterBoxes(db, userId);
    await db.query("INSERT INTO user_settings (user_id, key, value) VALUES ($1,'boxesInit','true'::jsonb) ON CONFLICT DO NOTHING", [userId]);
  }
  const { rows } = await db.query(
    `SELECT b.id, b.title, b.sub, b.area_id AS "areaId", b.hours, b.sort, a.domain, a.kind, a.unit, a.target
     FROM priority_boxes b LEFT JOIN user_areas a ON a.user_id = b.user_id AND a.id = b.area_id
     WHERE b.user_id = $1 ORDER BY b.sort, b.title`, [userId]);
  return rows.map((r) => ({ ...r, hours: r.hours === null ? null : Number(r.hours), domain: r.domain || 'pro', kind: r.kind || 'hours' }));
}

export async function ensureStarterBoxes(db, userId) {
  for (const a of STARTER_AREAS.filter((x) => STARTER_BOXES.some((b) => b.area_id === x.id))) {
    await db.query(
      `INSERT INTO user_areas (user_id, id, name, domain, kind, unit, target, importance, hpu, sort, from_box)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,(SELECT COALESCE(max(sort),0)+1 FROM user_areas WHERE user_id = $1), true)
       ON CONFLICT (user_id, id) DO UPDATE SET active = true`, [userId, a.id, a.name, a.domain, a.kind, a.unit, a.target, a.importance, a.hpu]);
  }
  let i = 0;
  for (const b of STARTER_BOXES) {
    await db.query('INSERT INTO priority_boxes (user_id, id, title, sub, area_id, sort) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [userId, b.id, b.title, b.sub, b.area_id, i++]);
  }
  await syncBoxOutcomes(db, userId);
}

/**
 * Make the saved boxes match the list the person finished with. Boxes they removed stop appearing (their history stays);
 * boxes they bring back switch the area and questions back on.
 */
export async function saveBoxes(db, userId, items) {
  const keep = items.map((i) => i.id);
  const gone = (await db.query('SELECT id, area_id FROM priority_boxes WHERE user_id = $1 AND NOT (id = ANY($2::text[]))', [userId, keep])).rows;
  for (const g of gone) {
    await db.query("UPDATE outcomes SET active = false WHERE user_id = $1 AND box_id = $2 AND source IN ('bank','drafted')", [userId, g.id]);
    if (g.area_id) await db.query('UPDATE user_areas SET active = false WHERE user_id = $1 AND id = $2 AND from_box', [userId, g.area_id]);
  }
  await db.query('DELETE FROM priority_boxes WHERE user_id = $1 AND NOT (id = ANY($2::text[]))', [userId, keep]);
  let sort = 0;
  for (const i of items) {
    await db.query(
      `INSERT INTO priority_boxes (user_id, id, title, sub, area_id, hours, sort) VALUES ($1,$2,$3,COALESCE($4,''),$5,$6,$7)
       ON CONFLICT (user_id, id) DO UPDATE SET title = EXCLUDED.title, area_id = EXCLUDED.area_id, hours = EXCLUDED.hours, sort = EXCLUDED.sort`,
      [userId, i.id, i.title, i.sub || null, i.areaId || null, i.hours ?? null, sort++]);
    if (i.areaId) {
      await db.query('UPDATE user_areas SET active = true WHERE user_id = $1 AND id = $2 AND from_box', [userId, i.areaId]);
      await db.query("UPDATE outcomes SET active = true WHERE user_id = $1 AND box_id = $2 AND source IN ('bank','drafted') AND (source = 'bank' OR approved)", [userId, i.id]);
    }
  }
  await db.query("INSERT INTO user_settings (user_id, key, value) VALUES ($1,'boxesInit','true'::jsonb) ON CONFLICT DO NOTHING", [userId]);
  await syncBoxOutcomes(db, userId);
}

const OUTCOME_COLS = '(user_id, id, domain, area_id, name, kind, unit, target, lower_better, auto, sort, source, approved, question, hint, box_id, bank_id)';

async function insertQuestions(db, userId, box, domain, qs, source, approved, bankId) {
  const taken = new Set((await db.query('SELECT id FROM outcomes WHERE user_id = $1', [userId])).rows.map((r) => r.id));
  let n = 0;
  for (const x of qs) {
    let id = slug(`${box.id}_${x.id || x.name}`).slice(0, 40);
    while (taken.has(id)) id += '_';
    taken.add(id);
    const unit = x.kind === 'rating' ? '/ 5' : x.kind === 'percent' ? '%' : x.unit || '';
    await db.query(
      `INSERT INTO outcomes ${OUTCOME_COLS}
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,NULL,(SELECT COALESCE(max(sort),0)+1 FROM outcomes WHERE user_id = $1),$9,$10,$11,$12,$13,$14)`,
      [userId, id, domain, box.areaId || null, String(x.name).slice(0, 40), x.kind, unit, x.target, source, approved, x.text, x.hint || null, box.id, bankId || null]);
    n++;
  }
  return n;
}

/**
 * Every box needs check-in questions. A box that matches the question bank gets the bank's questions straight away.
 * Anything else gets a draft that waits for the person's yes. Safe to run again: boxes that already have questions are left alone.
 */
export async function syncBoxOutcomes(db, userId, { drafts = {} } = {}) {
  const boxes = await getBoxesRaw(db, userId);
  for (const b of boxes) {
    const has = await db.query('SELECT 1 FROM outcomes WHERE user_id = $1 AND (box_id = $2 OR (area_id IS NOT NULL AND area_id = $3)) LIMIT 1', [userId, b.id, b.areaId]);
    if (has.rows[0]) continue;
    const domain = DOMAIN_IDS.includes(b.domain) ? b.domain : 'per';
    const m = await matchBank(b.title);
    if (m.entry) await insertQuestions(db, userId, b, domain, m.entry.questions, 'bank', true, m.entry.id);
    else await insertQuestions(db, userId, b, domain, drafts[b.id] || draftQuestions(b.title), 'drafted', false, null);
  }
}

async function getBoxesRaw(db, userId) {
  const { rows } = await db.query(
    `SELECT b.id, b.title, b.area_id AS "areaId", a.domain FROM priority_boxes b
     LEFT JOIN user_areas a ON a.user_id = b.user_id AND a.id = b.area_id WHERE b.user_id = $1`, [userId]);
  return rows;
}

/** A custom box: makes its growth area now (so the planner can use it) and its questions. `drafts` may come from a model. */
export async function createCustomBox(db, userId, { title, domain, drafts }) {
  const name = String(title || '').trim().slice(0, 40);
  if (!name) throw Object.assign(new Error('Give the box a name.'), { status: 400 });
  const dom = DOMAIN_IDS.includes(domain) ? domain : 'per';
  const taken = new Set([
    ...(await db.query('SELECT id FROM user_areas WHERE user_id = $1', [userId])).rows.map((r) => r.id),
    ...(await db.query('SELECT id FROM priority_boxes WHERE user_id = $1', [userId])).rows.map((r) => r.id),
  ]);
  let id = slug(name);
  while (taken.has(id)) id += '_';
  await db.query(
    `INSERT INTO user_areas (user_id, id, name, domain, kind, unit, target, importance, hpu, sort, from_box)
     VALUES ($1,$2,$3,$4,'hours','h',3,2,1,(SELECT COALESCE(max(sort),0)+1 FROM user_areas WHERE user_id = $1), true)`, [userId, id, name, dom]);
  await db.query('INSERT INTO priority_boxes (user_id, id, title, sub, area_id, sort) VALUES ($1,$2,$3,$4,$5,(SELECT COALESCE(max(sort),0)+1 FROM priority_boxes WHERE user_id = $1))', [userId, id, name, 'Your own priority', id]);
  await syncBoxOutcomes(db, userId, { drafts: { [id]: drafts } });
  const box = (await getBoxes(userId, db)).find((b) => b.id === id);
  const questions = (await db.query('SELECT id, name, question, hint, kind, unit, target, source, approved FROM outcomes WHERE user_id = $1 AND box_id = $2 ORDER BY sort', [userId, id])).rows;
  return { box, questions };
}

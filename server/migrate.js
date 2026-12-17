import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { BUILTIN_TEMPLATES } from './lib/templates.js';
import { DEFAULT_POLICIES } from './lib/policies.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Create / upgrade every table, then make sure the built-in templates exist. */
export async function migrate() {
  const sql = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);
  for (const t of BUILTIN_TEMPLATES) {
    await pool.query(
      `INSERT INTO tracker_templates (key, name, description, fields, board_field, area_id, follow_field, builtin)
       VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,true)
       ON CONFLICT (key) DO UPDATE SET builtin = true`,
      [t.key, t.name, t.description, JSON.stringify(t.fields), t.board_field, t.area_id, t.follow_field],
    );
  }
  await addNewTemplateFields('job_applications');
  // v3: make sure the starting Terms of Use and Privacy notice exist (newest version wins; never overwrites a published one).
  for (const p of DEFAULT_POLICIES) {
    await pool.query(
      `INSERT INTO policies (kind, version, summary, body, effective) VALUES ($1,$2,$3,$4,$5::date)
       ON CONFLICT (kind, version) DO NOTHING`,
      [p.kind, p.version, p.summary, p.body, p.effective],
    );
  }
  // v2.2: accounts that predate priority boxes get their saved priorities as boxes (once).
  await pool.query(`INSERT INTO priority_boxes (user_id, id, title, sub, area_id, hours, sort)
    SELECT w.user_id, i->>'id', i->>'title', '', NULLIF(i->>'areaId',''), NULLIF(i->>'hours','')::numeric, (i->>'rank')::int
    FROM (SELECT DISTINCT ON (user_id) user_id, data FROM weekly_priorities WHERE NOT skipped ORDER BY user_id, week_id DESC) w,
         LATERAL jsonb_array_elements(w.data->'items') i
    WHERE NOT EXISTS (SELECT 1 FROM priority_boxes b WHERE b.user_id = w.user_id)
    ON CONFLICT DO NOTHING`);
}

/**
 * When a built-in template gains columns, add the missing ones to the template row and to trackers people
 * already made from it. Their rows are untouched, and columns they added or renamed themselves stay as they are.
 */
export async function addNewTemplateFields(key) {
  const t = BUILTIN_TEMPLATES.find((x) => x.key === key);
  if (!t) return;
  const merge = (current) => {
    const have = new Set(current.map((f) => f.key));
    const add = t.fields.filter((f) => !have.has(f.key));
    if (!add.length) return null;
    // put each new column next to the column it follows in the template, so the order reads naturally
    const next = [...current];
    for (const f of add) {
      const before = t.fields[t.fields.indexOf(f) - 1];
      const at = before ? next.findIndex((x) => x.key === before.key) : -1;
      if (at >= 0) next.splice(at + 1, 0, f); else next.push(f);
    }
    return next;
  };
  const { rows: tpls } = await pool.query('SELECT id, fields FROM tracker_templates WHERE key = $1', [key]);
  for (const r of tpls) {
    const next = merge(r.fields);
    if (next) await pool.query('UPDATE tracker_templates SET fields = $2::jsonb WHERE id = $1', [r.id, JSON.stringify(next)]);
  }
  const { rows: trs } = await pool.query('SELECT id, fields FROM trackers WHERE template_key = $1', [key]);
  for (const r of trs) {
    const next = merge(r.fields);
    if (next) await pool.query('UPDATE trackers SET fields = $2::jsonb WHERE id = $1', [r.id, JSON.stringify(next)]);
  }
}

import { AsyncRouter } from '../lib/asyncRouter.js';
import { q } from '../db.js';
import { sanitizeFields } from '../lib/templates.js';
import { isIso, nowInTz, addDays, mondayOf } from '../lib/dates.js';

export const trackersRouter = AsyncRouter();

function cleanRow(fields, data = {}) {
  const out = {};
  for (const f of fields) {
    let v = data[f.key];
    if (v === undefined || v === null) { if (f.type === 'checkbox') out[f.key] = false; continue; }
    if (f.type === 'number') { const n = Number(v); if (v !== '' && Number.isFinite(n)) out[f.key] = n; }
    else if (f.type === 'checkbox') out[f.key] = v === true || v === 'true';
    else if (f.type === 'date') { if (v === '' || isIso(String(v))) out[f.key] = String(v); }
    else if (f.type === 'select') { if (v === '' || (f.options || []).includes(String(v))) out[f.key] = String(v); }
    else out[f.key] = String(v).slice(0, f.type === 'longtext' ? 2000 : 300);
  }
  return out;
}

async function owned(req) {
  const { rows } = await q('SELECT * FROM trackers WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  return rows[0] || null;
}
const pub = (t) => ({ id: t.id, name: t.name, templateKey: t.template_key, fields: t.fields, boardField: t.board_field, areaId: t.area_id, followField: t.follow_field, alber: t.alber, planner: t.planner });

trackersRouter.get('/tracker-templates', async (_req, res) => {
  const { rows } = await q('SELECT id, key, name, description, fields, board_field AS "boardField", area_id AS "areaId", follow_field AS "followField", builtin FROM tracker_templates ORDER BY builtin DESC, id');
  res.json({ templates: rows });
});

trackersRouter.get('/trackers', async (req, res) => {
  const { rows } = await q(
    `SELECT t.*, (SELECT count(*)::int FROM tracker_rows r WHERE r.tracker_id = t.id) AS count FROM trackers t WHERE t.user_id = $1 ORDER BY t.sort, t.id`,
    [req.user.id],
  );
  res.json({ trackers: rows.map((t) => ({ ...pub(t), count: t.count })) });
});

trackersRouter.post('/trackers', async (req, res) => {
  const b = req.body || {};
  let base = null;
  if (b.templateKey) base = (await q('SELECT * FROM tracker_templates WHERE key = $1', [b.templateKey])).rows[0];
  const fields = sanitizeFields(b.fields || base?.fields || [{ label: 'Name', type: 'text' }]);
  if (!fields.length) return res.status(400).json({ error: 'Add at least one field.' });
  const name = String(b.name || base?.name || 'New tracker').trim().slice(0, 40);
  const selectKeys = fields.filter((f) => f.type === 'select').map((f) => f.key);
  const boardField = selectKeys.includes(b.boardField ?? base?.board_field) ? (b.boardField ?? base.board_field) : selectKeys[0] || null;
  const dateKeys = fields.filter((f) => f.type === 'date').map((f) => f.key);
  const followField = dateKeys.includes(b.followField ?? base?.follow_field) ? (b.followField ?? base.follow_field) : null;
  const { rows } = await q(
    `INSERT INTO trackers (user_id, name, template_key, fields, board_field, area_id, follow_field, sort)
     VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,(SELECT COALESCE(max(sort),0)+1 FROM trackers WHERE user_id = $1)) RETURNING *`,
    [req.user.id, name, base?.key || null, JSON.stringify(fields), boardField, b.areaId ?? base?.area_id ?? null, followField],
  );
  res.json({ tracker: pub(rows[0]) });
});

trackersRouter.get('/trackers/:id', async (req, res) => {
  const t = await owned(req);
  if (!t) return res.status(404).json({ error: 'Tracker not found.' });
  const { rows } = await q('SELECT id, data, created_at AS "createdAt" FROM tracker_rows WHERE tracker_id = $1 ORDER BY id DESC', [t.id]);
  res.json({ tracker: pub(t), rows });
});

trackersRouter.patch('/trackers/:id', async (req, res) => {
  const t = await owned(req);
  if (!t) return res.status(404).json({ error: 'Tracker not found.' });
  const b = req.body || {};
  const fields = b.fields ? sanitizeFields(b.fields) : t.fields;
  if (!fields.length) return res.status(400).json({ error: 'Add at least one field.' });
  const selectKeys = fields.filter((f) => f.type === 'select').map((f) => f.key);
  const dateKeys = fields.filter((f) => f.type === 'date').map((f) => f.key);
  const board = 'boardField' in b ? b.boardField : t.board_field;
  const follow = 'followField' in b ? b.followField : t.follow_field;
  const { rows } = await q(
    `UPDATE trackers SET name = $3, fields = $4::jsonb, board_field = $5, area_id = $6, follow_field = $7, alber = $8, planner = $9 WHERE id = $1 AND user_id = $2 RETURNING *`,
    [t.id, req.user.id, String(b.name ?? t.name).trim().slice(0, 40) || t.name, JSON.stringify(fields), selectKeys.includes(board) ? board : null,
      'areaId' in b ? b.areaId || null : t.area_id, dateKeys.includes(follow) ? follow : null, typeof b.alber === 'boolean' ? b.alber : t.alber, typeof b.planner === 'boolean' ? b.planner : t.planner],
  );
  res.json({ tracker: pub(rows[0]) });
});

trackersRouter.delete('/trackers/:id', async (req, res) => {
  await q('DELETE FROM trackers WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

trackersRouter.post('/trackers/:id/rows', async (req, res) => {
  const t = await owned(req);
  if (!t) return res.status(404).json({ error: 'Tracker not found.' });
  const data = cleanRow(t.fields, req.body?.data);
  if (t.board_field && !data[t.board_field]) data[t.board_field] = t.fields.find((f) => f.key === t.board_field)?.options?.[0] || '';
  const { rows } = await q('INSERT INTO tracker_rows (tracker_id, user_id, data) VALUES ($1,$2,$3::jsonb) RETURNING id, data', [t.id, req.user.id, JSON.stringify(data)]);
  res.json({ row: rows[0] });
});

trackersRouter.patch('/trackers/:id/rows/:rid', async (req, res) => {
  const t = await owned(req);
  if (!t) return res.status(404).json({ error: 'Tracker not found.' });
  const cur = (await q('SELECT data FROM tracker_rows WHERE id = $1 AND tracker_id = $2', [req.params.rid, t.id])).rows[0];
  if (!cur) return res.status(404).json({ error: 'Row not found.' });
  const data = { ...cur.data, ...cleanRow(t.fields, { ...cur.data, ...(req.body?.data || {}) }) };
  const { rows } = await q('UPDATE tracker_rows SET data = $3::jsonb, updated_at = now() WHERE id = $1 AND tracker_id = $2 RETURNING id, data', [req.params.rid, t.id, JSON.stringify(data)]);
  res.json({ row: rows[0] });
});

trackersRouter.delete('/trackers/:id/rows/:rid', async (req, res) => {
  const t = await owned(req);
  if (!t) return res.status(404).json({ error: 'Tracker not found.' });
  await q('DELETE FROM tracker_rows WHERE id = $1 AND tracker_id = $2', [req.params.rid, t.id]);
  res.json({ ok: true });
});

// Rows whose follow-up / due date falls in the next 14 days (or is overdue).
trackersRouter.get('/trackers/:id/followups', async (req, res) => {
  const t = await owned(req);
  if (!t) return res.status(404).json({ error: 'Tracker not found.' });
  if (!t.follow_field) return res.json({ items: [] });
  const today = nowInTz(req.user.tz).date;
  const { rows } = await q('SELECT id, data FROM tracker_rows WHERE tracker_id = $1 AND COALESCE(data->>$2, \'\') <> \'\' AND data->>$2 <= $3 ORDER BY data->>$2', [t.id, t.follow_field, addDays(today, 14)]);
  const textKey = (t.fields.find((f) => f.type === 'text') || {}).key;
  const items = rows
    .filter((r) => !['Offer', 'Closed', 'Submitted', 'Finished'].includes(String(r.data.status || r.data.stage || '')))
    .map((r) => ({ id: r.id, title: r.data[textKey] || t.name, date: r.data[t.follow_field], overdue: r.data[t.follow_field] < today, thisWeek: r.data[t.follow_field] <= addDays(mondayOf(today), 6) }));
  res.json({ items, field: t.fields.find((f) => f.key === t.follow_field)?.label || 'Date' });
});

import { AsyncRouter } from '../lib/asyncRouter.js';
import { q, tx } from '../db.js';
import { getAreas, getOutcomes, getWeights, loadOutcomeLogs, loadWeeks } from '../lib/data.js';
import { OUTCOME_KINDS, RATING_MAX } from '../growth/outcomes.js';
import { growthSummary, lastCompletedMonday, pipelineFor } from '../lib/growthSummary.js';
import { addDays, isIso, mondayOf, nowInTz, rangeLabel, weekTitle } from '../lib/dates.js';
import { getBoxes } from '../lib/boxes.js';
import { analyseNote, recurringThemes } from '../growth/notes.js';
import { capacityFor } from '../lib/capacityData.js';
import { DOMAIN_IDS } from '../growth/areas.js';
import { seedDemo, removeDemo } from '../lib/demo.js';

export const growthRouter = AsyncRouter();
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'area';

growthRouter.get('/growth', async (req, res) => {
  const week = isIso(req.query.week) ? mondayOf(req.query.week) : lastCompletedMonday(req.user.tz);
  const out = await growthSummary(req.user, week);
  out.pipeline = await pipelineFor(req.user.id);
  // professional hero numbers
  const trackerWeek = out.pipeline ? (await q("SELECT count(*)::int AS n FROM tracker_rows r JOIN trackers t ON t.id = r.tracker_id WHERE t.user_id = $1 AND t.template_key = 'job_applications' AND r.data->>'applied_on' BETWEEN $2 AND $3", [req.user.id, week, addDays(week, 6)])).rows[0].n : 0;
  out.applicationsWeek = trackerWeek;
  res.json(out);
});

// ---------- areas & targets ----------
growthRouter.get('/areas', async (req, res) => {
  const areas = await getAreas(req.user.id, { all: true });
  const weights = await getWeights(req.user.id);
  const cur = mondayOf(nowInTz(req.user.tz).date);
  const mondays = [1, 2, 3, 4].map((i) => addDays(cur, -7 * i));
  const data = await loadWeeks(req.user.id, mondays);
  const { areaProgress } = await import('../growth/engine.js');
  const withAvg = areas.map((a) => {
    const vals = mondays.map((m) => { const w = data.get(m); return w.tasks.some((t) => t.area) ? areaProgress(a, w.tasks, { habitDays: w.habitDays[a.id], mealDays: w.mealDays[a.id], mealCount: w.mealCount[a.id] }).done : null; }).filter((v) => v !== null);
    return { ...a, avg4: vals.length ? Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10 : null };
  });
  res.json({ areas: withAvg, weights, waking: 112 });
});

growthRouter.put('/areas/:id', async (req, res) => {
  const b = req.body || {};
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const { rows } = await q(
    `UPDATE user_areas SET
       name = COALESCE($3, name), target = COALESCE($4, target), importance = COALESCE($5, importance),
       unit = COALESCE($6, unit), hpu = COALESCE($7, hpu), active = COALESCE($8, active), domain = COALESCE($9, domain)
     WHERE user_id = $1 AND id = $2 RETURNING *`,
    [req.user.id, req.params.id, b.name ? String(b.name).slice(0, 40) : null, b.target !== undefined ? num(b.target, 0, 500, 1) : null,
      b.importance !== undefined ? num(b.importance, 0.5, 3, 2) : null, b.unit ? String(b.unit).slice(0, 16) : null,
      b.hpu !== undefined ? num(b.hpu, 0, 24, 1) : null, typeof b.active === 'boolean' ? b.active : null, DOMAIN_IDS.includes(b.domain) ? b.domain : null],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Area not found.' });
  res.json({ area: rows[0] });
});

growthRouter.post('/areas', async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: 'Give the area a name.' });
  const domain = DOMAIN_IDS.includes(b.domain) ? b.domain : 'pro';
  const kind = ['hours', 'days', 'count'].includes(b.kind) ? b.kind : 'hours';
  const existing = (await q('SELECT id FROM user_areas WHERE user_id = $1', [req.user.id])).rows.map((r) => r.id);
  let id = slug(name);
  while (existing.includes(id)) id += '_';
  const unit = String(b.unit || (kind === 'hours' ? 'h' : kind === 'days' ? 'days' : 'times')).slice(0, 16);
  const { rows } = await q(
    `INSERT INTO user_areas (user_id, id, name, domain, kind, unit, target, importance, hpu, sort)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,(SELECT COALESCE(max(sort),0)+1 FROM user_areas WHERE user_id = $1)) RETURNING *`,
    [req.user.id, id, name, domain, kind, unit, Number(b.target) > 0 ? Number(b.target) : 3, Number(b.importance) || 2, kind === 'hours' ? 1 : 0.5],
  );
  res.json({ area: rows[0] });
});

growthRouter.delete('/areas/:id', async (req, res) => {
  await q('UPDATE user_areas SET active = false WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id]);
  res.json({ ok: true });
});

growthRouter.put('/weights', async (req, res) => {
  const b = req.body || {};
  const raw = DOMAIN_IDS.map((d) => Math.max(0, Number(b[d]) || 0));
  const total = raw.reduce((a, c) => a + c, 0);
  if (total <= 0) return res.status(400).json({ error: 'Weights must add up to more than zero.' });
  const w = Object.fromEntries(DOMAIN_IDS.map((d, i) => [d, Math.round((raw[i] / total) * 100) / 100]));
  await q(`INSERT INTO user_settings (user_id, key, value) VALUES ($1,'domainWeights',$2::jsonb) ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`, [req.user.id, JSON.stringify(w)]);
  res.json({ weights: w });
});

// ---------- results (outcomes) ----------
// Things a person measures to see whether the effort is paying off: marks, response rate, how a week felt...
const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v)));

growthRouter.get('/outcomes', async (req, res) => {
  const week = isIso(req.query.week) ? mondayOf(req.query.week) : lastCompletedMonday(req.user.tz);
  const [list, logs, meta] = await Promise.all([getOutcomes(req.user.id, { all: true }), loadOutcomeLogs(req.user.id, [week]),
    q('SELECT id, source, approved, question, box_id FROM outcomes WHERE user_id = $1', [req.user.id])]);
  const info = Object.fromEntries(meta.rows.map((m) => [m.id, m]));
  res.json({
    week,
    outcomes: list.map((o) => ({
      source: info[o.id]?.source || 'user', approved: info[o.id]?.approved !== false, question: info[o.id]?.question || null, boxId: info[o.id]?.box_id || null,
      id: o.id, name: o.name, domain: o.domain, areaId: o.area_id, kind: o.kind, unit: o.unit, target: Number(o.target), lowerBetter: o.lower_better,
      auto: o.auto, active: o.active, value: logs[o.id]?.[week] ? Number(logs[o.id][week].value) : null, note: logs[o.id]?.[week]?.note || '',
    })),
  });
});

growthRouter.post('/outcomes', async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: 'Give the result a name.' });
  const domain = DOMAIN_IDS.includes(b.domain) ? b.domain : 'per';
  const kind = OUTCOME_KINDS.includes(b.kind) ? b.kind : 'rating';
  const existing = (await q('SELECT id FROM outcomes WHERE user_id = $1', [req.user.id])).rows.map((r) => r.id);
  let id = slug(name);
  while (existing.includes(id)) id += '_';
  const unit = kind === 'rating' ? '/ 5' : kind === 'percent' ? '%' : String(b.unit || '').slice(0, 16);
  const target = kind === 'rating' ? clampNum(b.target ?? 4, 2, RATING_MAX) : kind === 'percent' ? clampNum(b.target ?? 70, 1, 100) : clampNum(b.target ?? 1, 0.1, 100000);
  const { rows } = await q(
    `INSERT INTO outcomes (user_id, id, domain, area_id, name, kind, unit, target, lower_better, sort)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,(SELECT COALESCE(max(sort),0)+1 FROM outcomes WHERE user_id = $1)) RETURNING *`,
    [req.user.id, id, domain, b.areaId || null, name, kind, unit, Number.isFinite(target) ? target : 4, kind === 'number' && b.lowerBetter === true],
  );
  res.json({ outcome: rows[0] });
});

growthRouter.put('/outcomes/:id', async (req, res) => {
  const b = req.body || {};
  const cur = (await q('SELECT * FROM outcomes WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id])).rows[0];
  if (!cur) return res.status(404).json({ error: 'Result not found.' });
  const target = b.target !== undefined && Number.isFinite(Number(b.target))
    ? (cur.kind === 'rating' ? clampNum(b.target, 2, RATING_MAX) : cur.kind === 'percent' ? clampNum(b.target, 1, 100) : clampNum(b.target, 0.1, 100000)) : null;
  const { rows } = await q(
    `UPDATE outcomes SET name = COALESCE($3, name), target = COALESCE($4, target), active = COALESCE($5, active),
            area_id = CASE WHEN $6::boolean THEN $7 ELSE area_id END, domain = COALESCE($8, domain)
     WHERE user_id = $1 AND id = $2 RETURNING *`,
    [req.user.id, req.params.id, b.name ? String(b.name).trim().slice(0, 40) : null, target, typeof b.active === 'boolean' ? b.active : null,
      b.areaId !== undefined, b.areaId || null, DOMAIN_IDS.includes(b.domain) ? b.domain : null],
  );
  res.json({ outcome: rows[0] });
});

growthRouter.delete('/outcomes/:id', async (req, res) => {
  await q('UPDATE outcomes SET active = false WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id]);
  res.json({ ok: true });
});

// Log (or clear) a result for one week.
growthRouter.put('/outcomes/:id/log', async (req, res) => {
  const o = (await q('SELECT * FROM outcomes WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id])).rows[0];
  if (!o) return res.status(404).json({ error: 'Result not found.' });
  const week = isIso(req.body?.week) ? mondayOf(req.body.week) : lastCompletedMonday(req.user.tz);
  const raw = req.body?.value;
  if (raw === null || raw === '' || raw === undefined) {
    await q('DELETE FROM outcome_logs WHERE user_id = $1 AND outcome_id = $2 AND week_id = $3', [req.user.id, o.id, week]);
    return res.json({ ok: true, week, value: null });
  }
  const v = Number(raw);
  const max = o.kind === 'rating' ? RATING_MAX : o.kind === 'percent' ? 100 : 1e9;
  const min = o.kind === 'rating' ? 1 : 0;
  if (!Number.isFinite(v) || v < min || v > max) return res.status(400).json({ error: o.kind === 'rating' ? 'Pick a rating from 1 to 5.' : o.kind === 'percent' ? 'Enter a percentage from 0 to 100.' : 'Enter a number, 0 or more.' });
  await q(
    `INSERT INTO outcome_logs (user_id, outcome_id, week_id, value, note) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id, outcome_id, week_id) DO UPDATE SET value = EXCLUDED.value, note = EXCLUDED.note, logged_at = now()`,
    [req.user.id, o.id, week, v, String(req.body?.note || '').slice(0, 300)],
  );
  res.json({ ok: true, week, value: v });
});


// ---------- the weekly check-in ("How did Week N go?") ----------
// The questions come from the person's priority boxes (see lib/boxes.js): a reviewed bank question when the box matches one,
// otherwise a question Alber drafted that waits for a yes. Answers are stored as ordinary outcome logs so trends keep working.
function validAnswer(o, raw) {
  const v = Number(raw);
  const max = o.kind === 'rating' ? RATING_MAX : o.kind === 'percent' ? 100 : 1e9;
  const min = o.kind === 'rating' ? 1 : 0;
  return Number.isFinite(v) && v >= min && v <= max ? v : null;
}
const questionOf = (o, value) => ({
  id: o.id, text: o.question || o.name, hint: o.hint || '', name: o.name, kind: o.kind, unit: o.unit, target: Number(o.target),
  source: o.source, approved: o.approved, value,
});

growthRouter.get('/checkin/:weekId', async (req, res) => {
  if (!isIso(req.params.weekId)) return res.status(400).json({ error: 'Bad week.' });
  const week = mondayOf(req.params.weekId);
  const [boxes, list, logs, note, past] = await Promise.all([
    getBoxes(req.user.id), getOutcomes(req.user.id), loadOutcomeLogs(req.user.id, [week]),
    q('SELECT note, themes, sentiment FROM week_notes WHERE user_id = $1 AND week_id = $2', [req.user.id, week]),
    q('SELECT themes FROM week_notes WHERE user_id = $1 AND week_id < $2 ORDER BY week_id DESC LIMIT 4', [req.user.id, week]),
  ]);
  const meta = (await q('SELECT id, source, approved, question, hint, box_id FROM outcomes WHERE user_id = $1', [req.user.id])).rows;
  const full = list.map((o) => ({ ...o, ...meta.find((m) => m.id === o.id) }));
  const val = (o) => (logs[o.id]?.[week] ? Number(logs[o.id][week].value) : null);
  const groups = boxes.map((b) => ({ boxId: b.id, title: b.title, domain: b.domain, questions: full.filter((o) => o.box_id === b.id).map((o) => questionOf(o, val(o))) })).filter((g) => g.questions.length);
  const loose = full.filter((o) => !o.box_id || !boxes.some((b) => b.id === o.box_id));
  if (loose.length) groups.push({ boxId: null, title: 'Other results you track', domain: null, questions: loose.map((o) => questionOf({ ...o, source: o.source || 'user', approved: true }, val(o))) });
  const answered = groups.reduce((n, g) => n + g.questions.filter((x) => x.value !== null).length, 0);
  res.json({
    week, title: weekTitle(week), range: rangeLabel(week), groups, answered,
    pending: groups.flatMap((g) => g.questions).filter((x) => x.approved === false).length,
    note: note.rows[0]?.note || '', themes: note.rows[0]?.themes || [], recurring: recurringThemes(past.rows),
  });
});

growthRouter.put('/checkin/:weekId', async (req, res) => {
  if (!isIso(req.params.weekId)) return res.status(400).json({ error: 'Bad week.' });
  const week = mondayOf(req.params.weekId);
  const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
  const mine = new Map((await q('SELECT * FROM outcomes WHERE user_id = $1', [req.user.id])).rows.map((o) => [o.id, o]));
  const bad = [];
  await tx(async (c) => {
    for (const [id, raw] of Object.entries(answers)) {
      const o = mine.get(id);
      if (!o) continue;
      if (raw === null || raw === '' || raw === undefined) {
        await c.query('DELETE FROM outcome_logs WHERE user_id = $1 AND outcome_id = $2 AND week_id = $3', [req.user.id, id, week]);
        continue;
      }
      const v = validAnswer(o, raw);
      if (v === null) { bad.push(o.name); continue; }
      await c.query(
        `INSERT INTO outcome_logs (user_id, outcome_id, week_id, value, note) VALUES ($1,$2,$3,$4,'')
         ON CONFLICT (user_id, outcome_id, week_id) DO UPDATE SET value = EXCLUDED.value, logged_at = now()`, [req.user.id, id, week, v]);
    }
    const text = String(req.body?.note || '').trim().slice(0, 600);
    if (text) {
      const a = analyseNote(text);
      await c.query(
        `INSERT INTO week_notes (user_id, week_id, note, themes, sentiment) VALUES ($1,$2,$3,$4::jsonb,$5)
         ON CONFLICT (user_id, week_id) DO UPDATE SET note = EXCLUDED.note, themes = EXCLUDED.themes, sentiment = EXCLUDED.sentiment`,
        [req.user.id, week, text, JSON.stringify(a.themes), a.sentiment]);
    } else if (req.body?.note !== undefined) await c.query('DELETE FROM week_notes WHERE user_id = $1 AND week_id = $2', [req.user.id, week]);
  });
  if (bad.length) return res.status(400).json({ error: `Check the answer for: ${bad.join(', ')}.` });
  res.json({ ok: true, week });
});

// Alber drafted a question for a custom box: keep it, reword it, or stop tracking it.
growthRouter.post('/outcomes/:id/approve', async (req, res) => {
  const o = (await q('SELECT * FROM outcomes WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id])).rows[0];
  if (!o) return res.status(404).json({ error: 'Question not found.' });
  const action = req.body?.action;
  if (action === 'discard') { await q('UPDATE outcomes SET active = false, approved = true WHERE user_id = $1 AND id = $2', [req.user.id, o.id]); return res.json({ ok: true }); }
  if (action !== 'keep' && action !== 'edit') return res.status(400).json({ error: 'Unknown action.' });
  const text = action === 'edit' ? String(req.body?.question || '').trim().slice(0, 120) : null;
  if (action === 'edit' && !text) return res.status(400).json({ error: 'Write the question.' });
  await q('UPDATE outcomes SET approved = true, question = COALESCE($3, question) WHERE user_id = $1 AND id = $2', [req.user.id, o.id, text]);
  res.json({ ok: true });
});

growthRouter.get('/capacity', async (req, res) => {
  const week = isIso(req.query.week) ? mondayOf(req.query.week) : null;
  res.json(await capacityFor(req.user, week));
});

// ---------- habits ----------
growthRouter.get('/habits', async (req, res) => {
  const day = isIso(req.query.day) ? req.query.day : nowInTz(req.user.tz).date;
  const { rows } = await q(
    `SELECT h.id, h.name, h.area_id, h.per_day, h.active, COALESCE(l.count, 0) AS count, a.domain
     FROM habits h LEFT JOIN habit_logs l ON l.habit_id = h.id AND l.day = $2
     LEFT JOIN user_areas a ON a.user_id = h.user_id AND a.id = h.area_id
     WHERE h.user_id = $1 AND h.active ORDER BY h.sort, h.id`,
    [req.user.id, day],
  );
  res.json({ day, habits: rows });
});

growthRouter.put('/habits/:id/log', async (req, res) => {
  const day = isIso(req.body?.day) ? req.body.day : nowInTz(req.user.tz).date;
  const count = Math.max(0, Math.min(99, Math.round(Number(req.body?.count) || 0)));
  const own = await q('SELECT 1 FROM habits WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!own.rows[0]) return res.status(404).json({ error: 'Habit not found.' });
  if (count === 0) await q('DELETE FROM habit_logs WHERE habit_id = $1 AND day = $2', [req.params.id, day]);
  else await q(`INSERT INTO habit_logs (habit_id, day, count) VALUES ($1,$2,$3) ON CONFLICT (habit_id, day) DO UPDATE SET count = EXCLUDED.count, source = 'user'`, [req.params.id, day, count]);
  res.json({ ok: true });
});

growthRouter.post('/habits', async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: 'Give the habit a name.' });
  const { rows } = await q(
    `INSERT INTO habits (user_id, name, area_id, per_day, sort) VALUES ($1,$2,$3,$4,(SELECT COALESCE(max(sort),0)+1 FROM habits WHERE user_id = $1)) RETURNING *`,
    [req.user.id, name, req.body?.areaId || null, Math.max(1, Math.min(50, Math.round(Number(req.body?.perDay) || 1)))],
  );
  res.json({ habit: rows[0] });
});

growthRouter.delete('/habits/:id', async (req, res) => {
  await q('UPDATE habits SET active = false WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

// ---------- demo data ----------
growthRouter.post('/demo', async (req, res) => {
  const n = await tx((c) => seedDemo(c, req.user, mondayOf(nowInTz(req.user.tz).date)));
  res.json({ ok: true, added: n });
});
growthRouter.delete('/demo', async (req, res) => {
  await tx((c) => removeDemo(c, req.user.id));
  res.json({ ok: true });
});

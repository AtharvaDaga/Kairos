import { AsyncRouter } from '../lib/asyncRouter.js';
import { q, tx } from '../db.js';
import { getAreas, getProfile } from '../lib/data.js';
import { addDays, dowMon0, isIso, mondayOf, nowInTz, rangeLabel, weekTitle } from '../lib/dates.js';
import { PRESET_PRIORITIES } from '../growth/areas.js';
import { generatePlan, splitHours, suggestBudget, WAKING } from '../planner/engine.js';
import { swapMeal, shoppingFrom } from '../planner/meals.js';
import { growthSummary, lastCompletedMonday } from '../lib/growthSummary.js';
import { createCustomBox, getBoxes, saveBoxes } from '../lib/boxes.js';
import { draftWithModel } from '../growth/questions.js';
import { ollamaReply } from '../alber/ollama.js';

export const planRouter = AsyncRouter();
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'p';
const SKIP_BLOCKS = new Set(['diet', 'sleep']);

/** Which week the "set your priorities" nudge is about: next week from Sunday 5 PM, otherwise this week. */
export function targetWeekFor(user, now = new Date()) {
  const t = nowInTz(user.tz, now);
  const cur = mondayOf(t.date);
  return t.dow === 6 && t.minutes >= 17 * 60 ? addDays(cur, 7) : cur;
}

const TIMES = ['morning', 'afternoon', 'evening'];
/** Best time(s) of day for hard work. Older saves stored a single word; now it is a list. */
export function cleanTimes(v) {
  const list = (Array.isArray(v) ? v : [v]).filter((x) => TIMES.includes(x));
  return list.length ? TIMES.filter((t) => list.includes(t)) : ['morning'];
}

export function cleanPriorities(body = {}, areaIds = new Set()) {
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 200).map((i, idx) => {
    const title = String(i?.title || '').trim().slice(0, 40);
    const hours = Number(i?.hours);
    return {
      id: String(i?.id || `${slug(title)}_${idx}`).slice(0, 40), key: i?.key ? String(i.key).slice(0, 30) : null, title,
      areaId: areaIds.has(i?.areaId) ? i.areaId : null, hours: Number.isFinite(hours) && hours > 0 ? Math.min(60, Math.round(hours * 2) / 2) : null,
      days: Number.isFinite(Number(i?.days)) ? Math.max(1, Math.min(7, Math.round(Number(i.days)))) : null,
      minutes: Number.isFinite(Number(i?.minutes)) ? Math.max(5, Math.min(120, Math.round(Number(i.minutes)))) : null,
      rank: idx + 1,
    };
  }).filter((i) => i.title);
  const deadlines = (Array.isArray(body.deadlines) ? body.deadlines : []).slice(0, 5).map((d) => ({
    title: String(d?.title || '').trim().slice(0, 50), day: Math.max(0, Math.min(6, Math.round(Number(d?.day) || 0))),
    end: Math.max(6 * 60, Math.min(1439, Math.round(Number(d?.end) || 17 * 60))), forId: d?.forId ? String(d.forId) : null,
  })).filter((d) => d.title);
  return {
    items, deadlines,
    weekType: ['normal', 'busy', 'light', 'travel'].includes(body.weekType) ? body.weekType : 'normal',
    energy: ['low', 'medium', 'high'].includes(body.energy) ? body.energy : 'medium',
    bestTime: cleanTimes(body.bestTime),
    // what Kairos is allowed to plan besides your priorities
    include: { meals: body.include?.meals !== false, exercise: body.include?.exercise !== false },
    notes: String(body.notes || '').slice(0, 500),
  };
}

async function followUpsFor(userId, weekId) {
  const { rows: trs } = await q('SELECT id, name, fields, follow_field, area_id FROM trackers WHERE user_id = $1 AND planner AND follow_field IS NOT NULL', [userId]);
  const out = [];
  for (const t of trs) {
    const { rows } = await q('SELECT data FROM tracker_rows WHERE tracker_id = $1 AND data->>$2 BETWEEN $3 AND $4', [t.id, t.follow_field, weekId, addDays(weekId, 6)]);
    const textKey = (t.fields.find((f) => f.type === 'text') || {}).key;
    for (const r of rows) {
      const st = String(r.data.status || r.data.stage || '');
      if (['Offer', 'Closed', 'Submitted', 'Finished'].includes(st)) continue;
      out.push({ title: String(r.data[textKey] || t.name), day: dowMon0(r.data[t.follow_field]), area: t.area_id || null });
    }
  }
  return out.slice(0, 8);
}

/** Resolve hours for each priority and run the engine. */
export async function buildPlan(user, weekId, prio) {
  const areasList = await getAreas(user.id, { all: true });
  const areas = Object.fromEntries(areasList.map((a) => [a.id, a]));
  const profile = await getProfile(user.id);
  const { rows: fixedRows } = await q(
    `SELECT day_index AS day, start_min AS start, duration_min AS duration, title, area FROM tasks WHERE user_id = $1 AND week_id = $2 AND source <> 'plan'`,
    [user.id, weekId],
  );
  const fixedHours = fixedRows.reduce((n, t) => n + t.duration, 0) / 60;
  const items = prio.items.map((i) => ({ ...i, areaId: i.areaId || 'proj' }));
  const sizable = items.filter((i) => !SKIP_BLOCKS.has(i.areaId) && (areas[i.areaId]?.kind ?? 'hours') !== 'days');
  const budget = suggestBudget({ fixedHours, energy: prio.energy, weekType: prio.weekType });
  // With only one or two priorities the whole budget would be far more than anyone needs, so it scales with how many were picked,
  // and no single priority gets more than a sensible multiple of its weekly target.
  const auto = splitHours(sizable.length, Math.min(budget, 12 * sizable.length));
  sizable.forEach((i, idx) => {
    if (i.hours) return;
    const a = areas[i.areaId];
    // A box the person made keeps to the weekly target they set; older areas may stretch to a multiple of it in a busy week.
    const cap = a?.from_box && a.kind === 'hours' && a.target > 0 ? Math.max(1, Math.round(a.target * 2) / 2) : Math.max(6, Math.round((a?.target || 4) * (a?.kind === 'hours' ? 2.5 : 3) * 2) / 2);
    i.hours = Math.min(auto[idx], cap);
  });

  const today = nowInTz(user.tz);
  const cur = mondayOf(today.date);
  if (weekId < cur) throw Object.assign(new Error('That week is already in the past.'), { status: 400 });
  const now = weekId === cur ? { dayIndex: today.dow, minutes: today.minutes } : null;

  const deadlineFor = (i) => {
    const d = prio.deadlines.find((x) => x.forId === i.id) || (i.rank === 1 ? prio.deadlines.find((x) => !x.forId) : null);
    return d ? { day: d.day, end: d.end, title: d.title } : null;
  };
  const eng = items.map((i) => ({
    id: i.id, title: i.title, area: i.areaId, areaKind: areas[i.areaId]?.kind || 'hours', hours: i.hours, days: i.days, minutes: i.minutes, rank: i.rank, deadline: deadlineFor(i),
  }));
  const plan = generatePlan({
    fixed: fixedRows, priorities: eng, areas, prefs: { energy: prio.energy, weekType: prio.weekType, bestTime: prio.bestTime, include: prio.include },
    profile, followUps: await followUpsFor(user.id, weekId), deadlines: prio.deadlines, now,
  });
  plan.capacity.budget = budget;
  return { plan, items: items.map((i) => ({ id: i.id, hours: i.hours })), budget };
}

planRouter.get('/priorities/status', async (req, res) => {
  const weekId = targetWeekFor(req.user);
  const { rows } = await q('SELECT skipped FROM weekly_priorities WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
  const reminders = (await q("SELECT value FROM user_settings WHERE user_id = $1 AND key = 'reminders'", [req.user.id])).rows[0]?.value;
  res.json({
    weekId, title: weekTitle(weekId), range: rangeLabel(weekId), isSet: !!rows[0] && !rows[0].skipped, skipped: !!rows[0]?.skipped,
    popup: reminders?.popup !== false,
  });
});

/** A new custom box. The questions come from the bank when the title matches; otherwise Alber drafts them (rules, or the local model when one is running). */
planRouter.post('/boxes/custom', async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 40);
  if (!title) return res.status(400).json({ error: 'Give the box a name.' });
  let drafts;
  // Only ask a local model when one is set up, and never wait long for it: the built-in drafting is the fallback.
  const useModel = !!process.env.OLLAMA_MODEL && process.env.KAIROS_NO_MODEL !== '1';
  try {
    drafts = useModel ? await Promise.race([draftWithModel(title, ollamaReply), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 8000))]) : undefined;
  } catch { drafts = undefined; }
  const out = await tx((c) => createCustomBox(c, req.user.id, { title, domain: req.body?.domain, drafts }));
  res.json(out);
});

planRouter.get('/priorities/:weekId', async (req, res) => {
  const { weekId } = req.params;
  if (!isIso(weekId)) return res.status(400).json({ error: 'Bad week.' });
  const areasList = await getAreas(req.user.id, { all: true });
  const { rows } = await q('SELECT data, skipped, set_at FROM weekly_priorities WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
  const sum = await growthSummary(req.user, lastCompletedMonday(req.user.tz));
  const { rows: fx } = await q(`SELECT COALESCE(sum(duration_min),0)::int AS m FROM tasks WHERE user_id = $1 AND week_id = $2 AND source <> 'plan'`, [req.user.id, weekId]);
  const fixedHours = Math.round((fx[0].m / 60) * 10) / 10;
  // suggestions: the areas that need the most attention, mapped to ready-made priorities
  const suggested = [];
  for (const f of sum.focus) {
    const p = PRESET_PRIORITIES.find((x) => x.area === f.areaId);
    if (p && !suggested.includes(p.key)) suggested.push(p.key);
  }
  for (const k of ['assignments', 'applications', 'project']) if (suggested.length < 3 && !suggested.includes(k)) suggested.push(k);
  const today = nowInTz(req.user.tz);
  const thisWeek = mondayOf(today.date);
  res.json({
    weekId, title: weekTitle(weekId), range: rangeLabel(weekId),
    thisWeek, nextWeek: addDays(thisWeek, 7), isCurrent: weekId === thisWeek, todayIndex: weekId === thisWeek ? today.dow : null,
    saved: rows[0] ? { ...rows[0].data, bestTime: cleanTimes(rows[0].data?.bestTime), skipped: rows[0].skipped, setAt: rows[0].set_at } : null,
    presets: PRESET_PRIORITIES.map((p) => ({ ...p, domain: areasList.find((a) => a.id === p.area)?.domain || 'pro', kind: areasList.find((a) => a.id === p.area)?.kind || 'hours' })),
    areas: areasList.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, domain: a.domain, kind: a.kind, unit: a.unit, target: a.target })),
    suggested: suggested.slice(0, 3),
    boxes: await getBoxes(req.user.id),
    lastWeek: { life: sum.life, domains: Object.values(sum.domains).map((d) => ({ id: d.id, label: d.label, score: d.score, delta: d.delta, grade: d.grade, neglected: d.neglected })), review: sum.review, focus: sum.focus.slice(0, 3), hasData: sum.hasAnyData },
    context: { fixedHours, waking: WAKING, budget: suggestBudget({ fixedHours }) },
  });
});

planRouter.put('/priorities/:weekId', async (req, res) => {
  const { weekId } = req.params;
  if (!isIso(weekId)) return res.status(400).json({ error: 'Bad week.' });
  const areaIds = new Set((await getAreas(req.user.id, { all: true })).map((a) => a.id));
  const skip = req.body?.skip === true;
  const data = cleanPriorities(req.body, areaIds);
  if (!skip && !data.items.length) return res.status(400).json({ error: 'Pick at least one priority, or choose "Skip this week".' });
  await tx(async (c) => {
    await c.query(
      `INSERT INTO weekly_priorities (user_id, week_id, data, skipped, set_at) VALUES ($1,$2,$3::jsonb,$4,now())
       ON CONFLICT (user_id, week_id) DO UPDATE SET data = EXCLUDED.data, skipped = EXCLUDED.skipped, set_at = now()`,
      [req.user.id, weekId, JSON.stringify(data), skip],
    );
    // the boxes stay from week to week; skipping a week leaves them as they were
    if (!skip) await saveBoxes(c, req.user.id, data.items);
  });
  res.json({ ok: true, saved: data, boxes: await getBoxes(req.user.id) });
});

// ---------- the auto-plan ----------
planRouter.post('/plan/:weekId/draft', async (req, res) => {
  const { weekId } = req.params;
  if (!isIso(weekId)) return res.status(400).json({ error: 'Bad week.' });
  const areaIds = new Set((await getAreas(req.user.id, { all: true })).map((a) => a.id));
  let prio;
  if (req.body?.items) prio = cleanPriorities(req.body, areaIds);
  else {
    const { rows } = await q('SELECT data FROM weekly_priorities WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
    prio = rows[0] ? cleanPriorities(rows[0].data, areaIds) : null;
  }
  if (!prio || !prio.items.length) return res.status(400).json({ error: 'Set your priorities first.' });
  const { plan, items, budget } = await buildPlan(req.user, weekId, prio);
  if (req.body?.persist) {
    await tx((c) => saveBoxes(c, req.user.id, prio.items));
    await q(
      `INSERT INTO week_plans (user_id, week_id, status, payload, created_at) VALUES ($1,$2,'draft',$3::jsonb,now())
       ON CONFLICT (user_id, week_id) DO UPDATE SET status = 'draft', payload = EXCLUDED.payload, created_at = now()`,
      [req.user.id, weekId, JSON.stringify(plan)],
    );
    await q(
      `INSERT INTO weekly_priorities (user_id, week_id, data, skipped, set_at) VALUES ($1,$2,$3::jsonb,false,now())
       ON CONFLICT (user_id, week_id) DO UPDATE SET data = EXCLUDED.data, skipped = false, set_at = now()`,
      [req.user.id, weekId, JSON.stringify({ ...prio, items: prio.items.map((i) => ({ ...i, hours: items.find((x) => x.id === i.id)?.hours ?? i.hours })) })],
    );
  }
  res.json({ plan, items, budget });
});

planRouter.get('/plan/:weekId', async (req, res) => {
  const { weekId } = req.params;
  if (!isIso(weekId)) return res.status(400).json({ error: 'Bad week.' });
  const { rows } = await q('SELECT status, payload, created_at FROM week_plans WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
  const { rows: ticks } = await q('SELECT day_index AS day, slot FROM meal_ticks WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
  const { rows: pr } = await q('SELECT data, skipped FROM weekly_priorities WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
  const profile = await getProfile(req.user.id);
  res.json({ weekId, title: weekTitle(weekId), range: rangeLabel(weekId), plan: rows[0] ? { status: rows[0].status, createdAt: rows[0].created_at, ...rows[0].payload } : null, ticks, priorities: pr[0] ? { ...pr[0].data, skipped: pr[0].skipped } : null, profile });
});

planRouter.post('/plan/:weekId/accept', async (req, res) => {
  const { weekId } = req.params;
  if (!isIso(weekId)) return res.status(400).json({ error: 'Bad week.' });
  const { rows } = await q('SELECT payload FROM week_plans WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
  if (!rows[0]) return res.status(404).json({ error: 'Build a plan first.' });
  const want = Array.isArray(req.body?.blockIds) ? new Set(req.body.blockIds) : null;
  const today = nowInTz(req.user.tz);
  const cur = mondayOf(today.date);
  if (weekId < cur) return res.status(400).json({ error: 'That week is already in the past.' });
  const inWeek = weekId === cur;
  // Mid-week: keep everything already done, skipped or ahead of you that you touched. Only blocks Kairos planned
  // that are still waiting (and not yet started) are replaced. Blocks from the earlier draft that fall before
  // "now" are not added.
  const blocks = rows[0].payload.blocks.filter((b) => (!want || want.has(b.id)) && (!inWeek || b.day > today.dow || (b.day === today.dow && b.start >= today.minutes)));
  await tx(async (c) => {
    await c.query(
      `DELETE FROM tasks WHERE user_id = $1 AND week_id = $2 AND source = 'plan' AND status = 'planned'
         AND ($3::boolean = false OR day_index > $4 OR (day_index = $4 AND start_min >= $5))`,
      [req.user.id, weekId, inWeek, today.dow, today.minutes],
    );
    for (const b of blocks) {
      await c.query(
        `INSERT INTO tasks (id, user_id, week_id, day_index, start_min, duration_min, title, notes, priority, category, area, status, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,$9,$10,'planned','plan')
         ON CONFLICT DO NOTHING`,
        [`${b.id}-${req.user.id}`.slice(0, 80), req.user.id, weekId, b.day, b.start, b.duration, b.title, b.reason || '', b.category || 'focus', b.area || null],
      );
    }
    await c.query("UPDATE week_plans SET status = 'accepted' WHERE user_id = $1 AND week_id = $2", [req.user.id, weekId]);
  });
  res.json({ ok: true, added: blocks.length, replan: inWeek });
});

planRouter.put('/plan/:weekId/ticks', async (req, res) => {
  const { weekId } = req.params;
  const day = Math.round(Number(req.body?.day));
  const slot = String(req.body?.slot || '');
  if (!isIso(weekId) || !(day >= 0 && day <= 6) || !['breakfast', 'lunch', 'dinner', 'snack'].includes(slot)) return res.status(400).json({ error: 'Bad tick.' });
  if (req.body?.done === false) await q('DELETE FROM meal_ticks WHERE user_id = $1 AND week_id = $2 AND day_index = $3 AND slot = $4', [req.user.id, weekId, day, slot]);
  else await q(`INSERT INTO meal_ticks (user_id, week_id, day_index, slot) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [req.user.id, weekId, day, slot]);
  res.json({ ok: true });
});

planRouter.post('/plan/:weekId/swap', async (req, res) => {
  const { weekId } = req.params;
  const day = Math.round(Number(req.body?.day));
  const slot = String(req.body?.slot || '');
  const { rows } = await q('SELECT payload FROM week_plans WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
  const plan = rows[0]?.payload;
  const meal = plan?.meals?.days?.[day]?.meals?.[slot];
  if (!meal) return res.status(404).json({ error: 'Meal not found.' });
  const profile = await getProfile(req.user.id);
  plan.meals.days[day].meals[slot] = swapMeal(profile.diet, meal, slot);
  plan.meals.shopping = shoppingFrom(plan.meals.days);
  await q('UPDATE week_plans SET payload = $3::jsonb WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId, JSON.stringify(plan)]);
  res.json({ meal: plan.meals.days[day].meals[slot], shopping: plan.meals.shopping });
});

// ---------- v3: plan sources, plan success, PDF import ----------
import { planSources, planSuccess, useStarter } from '../lib/plans.js';
import { parsePlan, STATUS_LABEL } from '../growth/pdfplan.js';
import { createRequire } from 'node:module';
const pdfParse = createRequire(import.meta.url)('pdf-parse/lib/pdf-parse.js');

planRouter.get('/plans/sources', async (req, res) => res.json(await planSources(req.user)));
planRouter.post('/plans/use', async (req, res) => res.json(await useStarter(req.user, String(req.body?.key || ''))));
planRouter.get('/plans/active', async (req, res) => {
  const { rows } = await q(
    `SELECT p.id, p.kind, p.source, p.title, p.updated_at, p.body, u.name AS pro_name
     FROM plan.plans p LEFT JOIN users u ON u.id = p.pro_id
     WHERE p.owner_id = $1 AND p.status = 'active' ORDER BY p.updated_at DESC LIMIT 1`, [req.user.id]);
  const p = rows[0];
  if (!p) return res.json({ plan: null });
  const b = p.body || {};
  let items = [];
  if (Array.isArray(b.days)) items = b.days.flatMap((d) => (d.items || []).map((x) => ({ day: d.day, slot: x.slot, text: x.text })));
  else if (Array.isArray(b.lines)) items = b.lines.map((l) => ({ day: l.day, slot: l.slot, text: [l.item, l.amount].filter(Boolean).join(' · ') }));
  res.json({ plan: { id: p.id, kind: p.kind, source: p.source, title: p.title, proName: p.pro_name, updatedAt: p.updated_at, items } });
});

planRouter.get('/plans/success', async (req, res) => res.json(await planSuccess(req.user)));

// Upload a diet/exercise PDF (base64). Alber reads it; nothing is added until the person confirms.
planRouter.post('/plans/import', async (req, res) => {
  const b = req.body || {};
  const b64 = String(b.data || '').replace(/^data:[^,]+,/, '');
  if (!b64) return res.status(400).json({ error: 'No file was uploaded.' });
  let buf;
  try { buf = Buffer.from(b64, 'base64'); } catch { return res.status(400).json({ error: 'The file could not be read.' }); }
  if (buf.length > 12 * 1024 * 1024) return res.status(400).json({ error: 'That PDF is too large (max 12 MB).' });
  let text = '';
  let pages = 0;
  try { const out = await pdfParse(buf); text = out.text || ''; pages = out.numpages || 0; } catch { return res.status(400).json({ error: 'That did not look like a readable PDF. A text PDF works best; a scanned image does not.' }); }
  const profile = await getProfile(req.user.id);
  const avoid = [...(profile.diet?.avoid || []), ...((profile.prefs?.allergies) || [])];
  const parsed = parsePlan(text, { avoid });
  const kind = /workout|gym|exercise|reps|sets/i.test(text) && /breakfast|lunch|dinner|meal/i.test(text) ? 'mixed' : /workout|gym|exercise/i.test(text) ? 'exercise' : 'diet';
  const { rows } = await q(
    `INSERT INTO plan.imports (owner_id, filename, kind, extracted, status) VALUES ($1,$2,$3,$4::jsonb,'review') RETURNING id`,
    [req.user.id, String(b.filename || 'plan.pdf').slice(0, 120), kind, JSON.stringify({ pages, ...parsed })]);
  res.json({ id: rows[0].id, filename: b.filename || 'plan.pdf', pages, kind, ...parsed, statusLabels: STATUS_LABEL });
});

planRouter.get('/plans/import/:id', async (req, res) => {
  const row = (await q("SELECT * FROM plan.imports WHERE id = $1 AND owner_id = $2", [req.params.id, req.user.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'Import not found.' });
  res.json({ id: row.id, filename: row.filename, kind: row.kind, status: row.status, ...row.extracted, statusLabels: STATUS_LABEL });
});

// Edit a line (the person corrects what Alber read).
planRouter.put('/plans/import/:id/line', async (req, res) => {
  const row = (await q("SELECT * FROM plan.imports WHERE id = $1 AND owner_id = $2 AND status = 'review'", [req.params.id, req.user.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'Import not found.' });
  const i = Number(req.body?.index);
  const ex = row.extracted;
  if (!ex.rows[i]) return res.status(400).json({ error: 'No such line.' });
  const r = ex.rows[i];
  if (req.body.item !== undefined) r.item = String(req.body.item).slice(0, 120);
  if (req.body.amount !== undefined) r.amount = String(req.body.amount).slice(0, 40);
  if (req.body.status !== undefined && STATUS_LABEL[req.body.status]) r.status = req.body.status;
  await q("UPDATE plan.imports SET extracted = $2::jsonb WHERE id = $1", [row.id, JSON.stringify(ex)]);
  res.json({ ok: true, line: r });
});

// Add the checked lines to the person's plan (into the plan schema, not the planner).
planRouter.post('/plans/import/:id/accept', async (req, res) => {
  const row = (await q("SELECT * FROM plan.imports WHERE id = $1 AND owner_id = $2 AND status = 'review'", [req.params.id, req.user.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'Import not found.' });
  const keep = Array.isArray(req.body?.lines) ? new Set(req.body.lines.map(Number)) : null;
  const lines = row.extracted.rows.filter((r, i) => (keep ? keep.has(i) : r.status !== 'unreadable'));
  await q("UPDATE plan.plans SET status = 'archived' WHERE owner_id = $1 AND status = 'active'", [req.user.id]);
  const { rows: pl } = await q(
    `INSERT INTO plan.plans (owner_id, kind, source, title, status, body) VALUES ($1,$2,'imported',$3,'active',$4::jsonb) RETURNING id`,
    [req.user.id, row.kind, String(row.filename).replace(/\.pdf$/i, '').slice(0, 60) || 'My imported plan', JSON.stringify({ lines })]);
  await q("UPDATE plan.imports SET status = 'accepted' WHERE id = $1", [row.id]);
  res.json({ ok: true, planId: pl.id, added: lines.length });
});

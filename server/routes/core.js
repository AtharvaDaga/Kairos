import { AsyncRouter } from '../lib/asyncRouter.js';
import { q, tx } from '../db.js';
import { isIso } from '../lib/dates.js';
import { mapTask, getProfile, getSettings } from '../lib/data.js';
import { cleanDiet, cleanExercise } from '../planner/profile.js';
import { alberChat } from '../alber/index.js';
import { alberExtras } from '../lib/alberExtras.js';
import { mailStatus } from '../mail.js';

export const coreRouter = AsyncRouter();
const CATEGORIES = ['work', 'focus', 'health', 'personal'];
const STATUSES = ['planned', 'done', 'partly', 'skipped'];

// ---------- tasks ----------
coreRouter.get('/weeks/:weekId', async (req, res) => {
  if (!isIso(req.params.weekId)) return res.status(400).json({ error: 'Bad week.' });
  const { rows } = await q(
    `SELECT id, day_index AS day, start_min AS start, duration_min AS duration, title, notes, priority, category,
            area, status, actual_min AS actual, source
     FROM tasks WHERE user_id = $1 AND week_id = $2 ORDER BY day_index, start_min`,
    [req.user.id, req.params.weekId],
  );
  res.json({ tasks: rows.map(mapTask) });
});

function sourceFor(t, old, now) {
  const src = ['user', 'plan', 'demo'].includes(t.source) ? t.source : 'user';
  if (src !== 'plan' || !old) return src;
  const changed = old.day_index !== now.day || old.start_min !== now.start || old.duration_min !== now.duration || old.title !== String(t.title || '').slice(0, 200);
  return changed ? 'user' : 'plan';
}

// Replaces the whole week in one go: the browser always holds the full list for the week it shows.
coreRouter.put('/weeks/:weekId', async (req, res) => {
  const { weekId } = req.params;
  if (!isIso(weekId)) return res.status(400).json({ error: 'Bad week.' });
  const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
  await tx(async (c) => {
    // A block Kairos planned that the person then moved, retimed or renamed is theirs now, so a later
    // re-plan never replaces it.
    const { rows: before } = await c.query(
      `SELECT id, day_index, start_min, duration_min, title FROM tasks WHERE user_id = $1 AND week_id = $2 AND source = 'plan'`,
      [req.user.id, weekId],
    );
    const was = new Map(before.map((r) => [r.id, r]));
    await c.query('DELETE FROM tasks WHERE user_id = $1 AND week_id = $2', [req.user.id, weekId]);
    const seen = new Set();
    for (const t of tasks) {
      if (!t || typeof t.id !== 'string' || seen.has(t.id)) continue;
      seen.add(t.id);
      const start = Math.max(0, Math.min(1439, Math.round(Number(t.start))));
      const duration = Math.max(1, Math.min(1440, Math.round(Number(t.duration))));
      const day = Math.max(0, Math.min(6, Math.round(Number(t.day))));
      if (![start, duration, day].every(Number.isFinite)) continue;
      await c.query(
        `INSERT INTO tasks (id, user_id, week_id, day_index, start_min, duration_min, title, notes, priority, category, area, status, actual_min, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [t.id.slice(0, 80), req.user.id, weekId, day, start, duration, String(t.title || '').slice(0, 200), String(t.notes || '').slice(0, 2000), t.priority === true,
          CATEGORIES.includes(t.category) ? t.category : 'work', t.area ? String(t.area).slice(0, 40) : null, STATUSES.includes(t.status) ? t.status : 'planned',
          Number.isFinite(Number(t.actual)) && t.actual !== null ? Math.max(0, Math.round(Number(t.actual))) : null, sourceFor(t, was.get(t.id), { day, start, duration })],
      );
    }
  });
  res.json({ ok: true });
});

// ---------- preferences ----------
coreRouter.get('/settings', async (req, res) => res.json(await getSettings(req.user.id)));
const SETTINGS_KEYS = new Set(['onboarding', 'theme', 'startHour', 'endHour', 'week', 'page', 'reminders', 'alberVoice', 'alberRate', 'alberVoiceOn']);
coreRouter.put('/settings', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  for (const [key, value] of Object.entries(body)) {
    if (!SETTINGS_KEYS.has(key)) continue;
    await q(
      `INSERT INTO user_settings (user_id, key, value) VALUES ($1,$2,$3::jsonb)
       ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`,
      [req.user.id, key, JSON.stringify(value)],
    );
  }
  res.json({ ok: true });
});

coreRouter.get('/config', async (req, res) => {
  res.json({
    userName: req.user.name.split(' ')[0],
    alberProvider: (process.env.ALBER_PROVIDER || 'auto').toLowerCase(),
    mail: await mailStatus(),
  });
});

// ---------- diet & exercise profile ----------
coreRouter.get('/profile', async (req, res) => res.json(await getProfile(req.user.id)));
coreRouter.put('/profile', async (req, res) => {
  const cur = await getProfile(req.user.id);
  const diet = req.body?.diet ? cleanDiet({ ...cur.diet, ...req.body.diet }) : cur.diet;
  const exercise = req.body?.exercise ? cleanExercise({ ...cur.exercise, ...req.body.exercise }) : cur.exercise;
  await q(
    `INSERT INTO profiles (user_id, diet, exercise, set_at) VALUES ($1,$2::jsonb,$3::jsonb, now())
     ON CONFLICT (user_id) DO UPDATE SET diet = EXCLUDED.diet, exercise = EXCLUDED.exercise, set_at = now()`,
    [req.user.id, JSON.stringify(diet), JSON.stringify(exercise)],
  );
  res.json({ ...(await getProfile(req.user.id)) });
});

// ---------- getting started ----------
// The checklist is worked out from what the person has actually done, so it ticks itself.
coreRouter.get('/onboarding', async (req, res) => {
  const id = req.user.id;
  const [st, profile, pri, plan, ticked, results] = await Promise.all([
    getSettings(id),
    getProfile(id),
    q('SELECT 1 FROM weekly_priorities WHERE user_id = $1 LIMIT 1', [id]),
    q("SELECT 1 FROM tasks WHERE user_id = $1 AND source = 'plan' LIMIT 1", [id]),
    q("SELECT 1 FROM tasks WHERE user_id = $1 AND status IN ('done','partly') AND source <> 'demo' LIMIT 1", [id]),
    q('SELECT 1 FROM outcome_logs WHERE user_id = $1 LIMIT 1', [id]),
  ]);
  const state = { wizardDone: false, dismissed: false, areasDone: false, ...(st.onboarding || {}) };
  const steps = [
    { id: 'profile', label: 'Tell Kairos about your diet and exercise', hint: 'Asked once. Meals and workouts are planned around it.', done: !!profile.setAt, go: 'profile' },
    { id: 'areas', label: 'Check what matters to you and your weekly targets', hint: 'The things you want to spend time on, and how much.', done: !!state.areasDone, go: 'targets' },
    { id: 'priorities', label: 'Set this week\'s priorities', hint: 'Rank what matters most this week. Kairos plans around it.', done: pri.rows.length > 0, go: 'priorities' },
    { id: 'plan', label: 'Review and accept your plan', hint: 'Untick anything you do not want, then add the rest to your planner.', done: plan.rows.length > 0, go: 'priorities' },
    { id: 'tick', label: 'Tick off a block as Done, Partly or Skipped', hint: 'Open the Today tab beside your planner. This is what feeds your scores.', done: ticked.rows.length > 0, go: 'planner' },
    { id: 'results', label: 'Log how a part of your life went', hint: 'Marks, how a week felt... so Kairos can tell if the effort pays off.', done: results.rows.length > 0, go: 'growth' },
  ];
  res.json({ ...state, steps, done: steps.filter((x) => x.done).length, total: steps.length, next: steps.find((x) => !x.done)?.id || null });
});
coreRouter.put('/onboarding', async (req, res) => {
  const cur = (await getSettings(req.user.id)).onboarding || {};
  const b = req.body || {};
  const next = { ...cur };
  for (const k of ['wizardDone', 'dismissed', 'areasDone']) if (typeof b[k] === 'boolean') next[k] = b[k];
  await q(
    `INSERT INTO user_settings (user_id, key, value) VALUES ($1,'onboarding',$2::jsonb) ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [req.user.id, JSON.stringify(next)],
  );
  res.json({ ok: true });
});

// ---------- Alber ----------
coreRouter.post('/alber/chat', async (req, res) => {
  const body = req.body || {};
  const extras = await alberExtras(req.user).catch(() => null);
  res.json(await alberChat({ ...body, context: { ...(body.context || {}), growth: extras } }));
});

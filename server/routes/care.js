// The Care area for an individual: profile and preferences for practitioners, security and privacy,
// the care team, finding a practitioner, and sharing controls. Practitioner-side endpoints live in practitioners.js.
import crypto from 'node:crypto';
import { AsyncRouter } from '../lib/asyncRouter.js';
import { q, tx } from '../db.js';
import { getProfile } from '../lib/data.js';
import { cleanDiet, cleanExercise } from '../planner/profile.js';
import { audit } from '../lib/audit.js';
import { publicUser } from '../auth.js';

export const careRouter = AsyncRouter();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Which parts of an individual's data a practitioner may see. Each is off until the person turns it on.
export const SHARE_KEYS = ['profile', 'hardPeriods', 'food', 'exercise', 'location', 'growth', 'wellbeing'];
export const DEFAULT_SHARES = { profile: true, hardPeriods: true, food: true, exercise: true, location: true, growth: false, wellbeing: false };
export const DEFAULT_SECURITY = { newDeviceEmail: true, idleMinutes: 30, lockout: true };

async function getSetting(userId, key, fallback) {
  const { rows } = await q('SELECT value FROM user_settings WHERE user_id = $1 AND key = $2', [userId, key]);
  return rows[0] ? { ...fallback, ...rows[0].value } : { ...fallback };
}
async function putSetting(userId, key, value) {
  await q(`INSERT INTO user_settings (user_id, key, value) VALUES ($1,$2,$3::jsonb)
           ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`, [userId, key, JSON.stringify(value)]);
}

function completeness(p) {
  const checks = [p.bodyGoal, p.bodyDetail?.height, p.bodyDetail?.weight, p.location, p.region,
    (p.diet?.style), (p.diet?.avoid || []).length >= 0 && p.diet?.cookMinutes, p.exercise?.goal, p.exercise?.level, (p.hardPeriods || []).length];
  const done = checks.filter(Boolean).length;
  return Math.round((done / checks.length) * 100);
}

// ---------- profile & preferences ----------
const AV_VIS = ['everyone', 'care', 'nobody'];
// Profile picture. Stored as a data URL on the user. Visibility is the person's choice; admin sees it during testing.
careRouter.put('/care/avatar', async (req, res) => {
  const data = req.body?.data;
  const vis = AV_VIS.includes(req.body?.visibility) ? req.body.visibility : undefined;
  if (data !== undefined) {
    if (data === null || data === '') {
      await q('UPDATE users SET avatar = NULL WHERE id = $1', [req.user.id]);
    } else {
      if (typeof data !== 'string' || !/^data:image\/(png|jpe?g|webp|gif);base64,/.test(data)) return res.status(400).json({ error: 'Please choose a PNG, JPG or WebP image.' });
      if (data.length > 1_400_000) return res.status(400).json({ error: 'That image is too large. Please use one under about 1 MB.' });
      await q('UPDATE users SET avatar = $2 WHERE id = $1', [req.user.id, data]);
    }
  }
  if (vis) await q('UPDATE users SET avatar_vis = $2 WHERE id = $1', [req.user.id, vis]);
  const u = (await q('SELECT * FROM users WHERE id = $1', [req.user.id])).rows[0];
  res.json({ user: publicUser(u) });
});

careRouter.get('/care/profile', async (req, res) => {
  const base = await getProfile(req.user.id);
  const { rows } = await q('SELECT body_goal, body_detail, hard_periods, location, region, health_notes, prefs FROM profiles WHERE user_id = $1', [req.user.id]);
  const extra = rows[0] || {};
  const shares = await getSetting(req.user.id, 'careShares', DEFAULT_SHARES);
  const p = {
    diet: base.diet || {}, exercise: base.exercise || {},
    bodyGoal: extra.body_goal || '', bodyGoals: extra.body_detail?.goals || [], bodyDetail: extra.body_detail || {},
    hardPeriods: extra.hard_periods || [], location: extra.location || '', region: extra.region || '', healthNotes: extra.health_notes || '',
    prefs: extra.prefs || {}, shares, setAt: base.setAt,
  };
  res.json({ ...p, complete: completeness(p) });
});

careRouter.put('/care/profile', async (req, res) => {
  const b = req.body || {};
  const cur = await getProfile(req.user.id);
  const diet = b.diet ? cleanDiet({ ...cur.diet, ...b.diet }) : cur.diet;
  const exercise = b.exercise ? cleanExercise({ ...cur.exercise, ...b.exercise }) : cur.exercise;
  const str = (v, n = 200) => String(v ?? '').slice(0, n);
  const bodyGoals = Array.isArray(b.bodyGoals) ? b.bodyGoals.slice(0, 12).map((x) => str(x, 24)) : (cur.bodyGoals || []);
  const bodyDetail = {
    goals: bodyGoals,
    height: b.bodyDetail?.height != null ? Number(b.bodyDetail.height) || null : undefined,
    weight: b.bodyDetail?.weight != null ? Number(b.bodyDetail.weight) || null : undefined,
    target: b.bodyDetail?.target != null ? Number(b.bodyDetail.target) || null : undefined,
    by: str(b.bodyDetail?.by, 20), pace: str(b.bodyDetail?.pace, 40),
  };
  const hardPeriods = Array.isArray(b.hardPeriods) ? b.hardPeriods.slice(0, 12).map((h) => ({
    label: str(h.label, 40), level: ['busy', 'heavy'].includes(h.level) ? h.level : 'busy',
    from: str(h.from, 20), to: str(h.to, 20), note: str(h.note, 80),
  })) : undefined;
  await q(
    `INSERT INTO profiles (user_id, diet, exercise, body_goal, body_detail, hard_periods, location, region, health_notes, set_at)
     VALUES ($1,$2::jsonb,$3::jsonb,$4,$5::jsonb,COALESCE($6::jsonb, '[]'::jsonb),$7,$8,$9, now())
     ON CONFLICT (user_id) DO UPDATE SET diet = EXCLUDED.diet, exercise = EXCLUDED.exercise, body_goal = EXCLUDED.body_goal,
       body_detail = EXCLUDED.body_detail, hard_periods = COALESCE($6::jsonb, profiles.hard_periods),
       location = EXCLUDED.location, region = EXCLUDED.region, health_notes = EXCLUDED.health_notes, set_at = now()`,
    [req.user.id, JSON.stringify(diet), JSON.stringify(exercise), str(b.bodyGoal, 40), JSON.stringify(bodyDetail),
      hardPeriods ? JSON.stringify(hardPeriods) : null, str(b.location, 80), str(b.region, 40), str(b.healthNotes, 600)],
  );
  if (b.prefs && typeof b.prefs === 'object') {
    const p = b.prefs;
    const arr = (v, n = 20) => (Array.isArray(v) ? v.slice(0, n).map((x) => String(x).slice(0, 30)) : []);
    const prefs = {
      howIEat: String(p.howIEat || '').slice(0, 20), allergies: arr(p.allergies), cuisines: arr(p.cuisines),
      mealsPerDay: String(p.mealsPerDay || '').slice(0, 20), budget: String(p.budget || '').slice(0, 20), eatingOut: String(p.eatingOut || '').slice(0, 20),
      city: String(p.city || '').slice(0, 60), country: String(p.country || '').slice(0, 60),
      trainWhere: arr(p.trainWhere), injuries: String(p.injuries || '').slice(0, 200),
    };
    await q(`UPDATE profiles SET prefs = $2::jsonb WHERE user_id = $1`, [req.user.id, JSON.stringify(prefs)]);
  }
  if (b.shares && typeof b.shares === 'object') {
    const shares = {};
    for (const k of SHARE_KEYS) shares[k] = b.shares[k] !== undefined ? !!b.shares[k] : DEFAULT_SHARES[k];
    await putSetting(req.user.id, 'careShares', shares);
  }
  res.json({ ok: true });
});

// ---------- security & privacy ----------
careRouter.get('/care/security', async (req, res) => {
  const [sessions, events, consents] = await Promise.all([
    q('SELECT token_hash, device, ip, created_at, last_used FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY last_used DESC', [req.user.id]),
    q('SELECT device, ip, result, at FROM login_events WHERE user_id = $1 ORDER BY at DESC LIMIT 8', [req.user.id]),
    q('SELECT kind, version, agreed, agreed_at FROM consents WHERE user_id = $1 ORDER BY kind', [req.user.id]),
  ]);
  const required = req.user.role === 'admin' || req.user.role === 'dietitian' || req.user.role === 'psychologist';
  const practitioner = req.user.role === 'dietitian' || req.user.role === 'psychologist';
  const defaults = required ? { ...DEFAULT_SECURITY, idleMinutes: 15 } : DEFAULT_SECURITY;
  const settings = await getSetting(req.user.id, 'security', defaults);
  // Role-specific right-hand panel: practitioners see the views they made of clients; admins see their recorded actions.
  let myAccessLog = null; let adminActions = null;
  if (practitioner) {
    myAccessLog = (await q(
      `SELECT a.what, a.at, u.name AS client_name FROM access_log a JOIN users u ON u.id = a.client_id
       WHERE a.pro_id = $1 ORDER BY a.at DESC LIMIT 8`, [req.user.id])).rows.map((r) => ({ what: r.what, at: r.at, name: r.client_name }));
  }
  if (req.user.role === 'admin') {
    adminActions = (await q("SELECT at, action, detail FROM audit_log WHERE actor_id = $1 ORDER BY id DESC LIMIT 8", [req.user.id])).rows;
  }
  res.json({
    role: req.user.role, practitioner, twofa: req.user.twofa, twofaRequired: required,
    email: req.user.email, emailVerified: req.user.email_verified !== false,
    sessions: sessions.rows.map((s) => ({ id: s.token_hash, device: s.device || 'Device', ip: s.ip || '', createdAt: s.created_at, lastUsed: s.last_used, current: s.token_hash === req.tokenHash })),
    events: events.rows.map((e) => ({ device: e.device || 'Unknown device', ip: e.ip, result: e.result, at: e.at })),
    consents: consents.rows,
    settings, myAccessLog, adminActions,
  });
});

careRouter.put('/care/security/settings', async (req, res) => {
  const b = req.body || {};
  const cur = await getSetting(req.user.id, 'security', DEFAULT_SECURITY);
  const next = {
    newDeviceEmail: typeof b.newDeviceEmail === 'boolean' ? b.newDeviceEmail : cur.newDeviceEmail,
    idleMinutes: [0, 15, 30, 60].includes(Number(b.idleMinutes)) ? Number(b.idleMinutes) : cur.idleMinutes,
    lockout: true, // always on
  };
  await putSetting(req.user.id, 'security', next);
  res.json({ settings: next });
});

careRouter.delete('/care/sessions/:id', async (req, res) => {
  if (req.params.id === req.tokenHash) return res.status(400).json({ error: 'That is this device. Use sign out instead.' });
  await q('DELETE FROM sessions WHERE user_id = $1 AND token_hash = $2', [req.user.id, req.params.id]);
  res.json({ ok: true });
});
careRouter.post('/care/sessions/signout-others', async (req, res) => {
  await q('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user.id, req.tokenHash]);
  await audit(req.user, 'sessions.signed-out-others', '');
  res.json({ ok: true });
});

// Withdraw a consent (e.g. storing health info). This also ends any practitioner sharing.
careRouter.post('/care/consents/withdraw', async (req, res) => {
  const kind = String(req.body?.kind || '');
  if (!['health_storage', 'privacy'].includes(kind)) return res.status(400).json({ error: 'That agreement cannot be withdrawn here.' });
  await q('UPDATE consents SET agreed = false, agreed_at = now() WHERE user_id = $1 AND kind = $2', [req.user.id, kind]);
  await q("UPDATE care_links SET status = 'ended', ended_at = now() WHERE client_id = $1 AND status IN ('requested','active')", [req.user.id]);
  await audit(req.user, 'consent.withdrawn', kind);
  res.json({ ok: true });
});

// Download everything (JSON) — the person's own data.
careRouter.get('/care/export', async (req, res) => {
  const uid = req.user.id;
  const tables = {
    profile: 'SELECT diet, exercise, body_goal, body_detail, hard_periods, location, region, health_notes FROM profiles WHERE user_id = $1',
    areas: 'SELECT * FROM user_areas WHERE user_id = $1',
    outcomes: 'SELECT * FROM outcomes WHERE user_id = $1',
    outcome_logs: 'SELECT * FROM outcome_logs WHERE user_id = $1',
    priorities: 'SELECT * FROM weekly_priorities WHERE user_id = $1',
    boxes: 'SELECT * FROM priority_boxes WHERE user_id = $1',
    week_notes: 'SELECT * FROM week_notes WHERE user_id = $1',
    tasks: 'SELECT * FROM tasks WHERE user_id = $1',
    messages: 'SELECT m.id, m.sender_id, m.body, m.created_at FROM messages m JOIN care_links l ON l.id = m.link_id WHERE l.client_id = $1 OR l.pro_id = $1 ORDER BY m.id',
  };
  const out = { account: { name: req.user.name, email: req.user.email, role: req.user.role }, exportedAt: new Date().toISOString() };
  for (const [name, sql] of Object.entries(tables)) out[name] = (await q(sql, [uid])).rows;
  res.setHeader('Content-Disposition', 'attachment; filename="kairos-data.json"');
  res.json(out);
});

// Delete my account and data.
careRouter.delete('/care/account', async (req, res) => {
  if (req.user.role === 'admin') return res.status(400).json({ error: 'Admin accounts are managed from the Admin tab.' });
  await tx(async (c) => {
    await c.query("UPDATE care_links SET status = 'ended', ended_at = now() WHERE client_id = $1 OR pro_id = $1", [req.user.id]);
    await c.query('DELETE FROM users WHERE id = $1', [req.user.id]); // cascades to the person's rows
  });
  res.json({ ok: true });
});

import crypto from 'node:crypto';
import { AsyncRouter } from '../lib/asyncRouter.js';
import { q } from '../db.js';
import { createUser, hashPassword, publicUser } from '../auth.js';
import { audit } from '../lib/audit.js';
import { sanitizeFields } from '../lib/templates.js';
import { nowInTz } from '../lib/dates.js';
import { DEFAULT_WEIGHTS, DOMAIN_IDS } from '../growth/areas.js';
import { growthSummary, lastCompletedMonday } from '../lib/growthSummary.js';
import { notify } from './messages.js';
import { targetWeekFor } from './plan.js';
import { emailDefaults, REMINDER_DEFAULTS } from '../reminders.js';
import { sendMail, mailStatus } from '../mail.js';
import { testEmail } from '../lib/emailTemplates.js';

export const adminRouter = AsyncRouter();
const tempPassword = () => crypto.randomBytes(9).toString('base64url').slice(0, 10) + '7';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function activeAdmins() { return (await q("SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active")).rows[0].n; }

adminRouter.get('/users', async (_req, res) => {
  const { rows } = await q('SELECT * FROM users ORDER BY id');
  const users = [];
  for (const u of rows) {
    let life = null;
    try { life = (await growthSummary(u, lastCompletedMonday(u.tz))).life.score; } catch { /* no data */ }
    const wk = targetWeekFor(u);
    const pr = (await q('SELECT skipped FROM weekly_priorities WHERE user_id = $1 AND week_id = $2', [u.id, wk])).rows[0];
    users.push({ ...publicUser(u), active: u.active, lastSeen: u.last_seen, lastLogin: u.last_login, life, prioritiesWeek: wk, prioritiesSet: !!pr, prioritiesSkipped: !!pr?.skipped });
  }
  res.json({ users });
});

adminRouter.post('/users', async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 60);
  const email = String(b.email || '').trim().toLowerCase();
  if (!name || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'A name and a valid email are required.' });
  const password = b.password ? String(b.password) : tempPassword();
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  try {
    const { user } = await createUser({ name, email, username: b.username ? String(b.username).trim() : null, password, role: b.role === 'admin' ? 'admin' : 'member', tz: b.tz || req.user.tz, mustChange: true });
    await audit(req.user, 'user.created', `${email} (${user.role})`);
    res.json({ user: publicUser(user), tempPassword: b.password ? null : password });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'That email or username is already registered.' });
    throw err;
  }
});

adminRouter.patch('/users/:id', async (req, res) => {
  const id = Number(req.params.id);
  const target = (await q('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  if (!target) return res.status(404).json({ error: 'User not found.' });
  const b = req.body || {};
  const role = b.role === 'admin' || b.role === 'member' ? b.role : target.role;
  const active = typeof b.active === 'boolean' ? b.active : target.active;
  if (id === req.user.id && (!active || role !== 'admin')) return res.status(400).json({ error: 'You cannot disable or demote your own account.' });
  if (target.role === 'admin' && target.active && (role !== 'admin' || !active) && (await activeAdmins()) <= 1) return res.status(400).json({ error: 'There must be at least one active admin.' });
  const { rows } = await q('UPDATE users SET role = $2, active = $3, name = $4 WHERE id = $1 RETURNING *', [id, role, active, String(b.name || target.name).trim().slice(0, 60) || target.name]);
  if (!active) await q('DELETE FROM sessions WHERE user_id = $1', [id]);
  await audit(req.user, 'user.updated', `${target.email}: role ${role}, ${active ? 'active' : 'disabled'}`);
  res.json({ user: publicUser(rows[0]) });
});

adminRouter.post('/users/:id/verify', async (req, res) => {
  const target = (await q('SELECT * FROM users WHERE id = $1', [req.params.id])).rows[0];
  if (!target) return res.status(404).json({ error: 'User not found.' });
  const { rows } = await q('UPDATE users SET email_verified = true WHERE id = $1 RETURNING *', [target.id]);
  await audit(req.user, 'email.verified', `${target.email} (marked by admin)`);
  res.json({ user: publicUser(rows[0]) });
});

adminRouter.post('/users/:id/reset-password', async (req, res) => {
  const target = (await q('SELECT * FROM users WHERE id = $1', [req.params.id])).rows[0];
  if (!target) return res.status(404).json({ error: 'User not found.' });
  const pw = tempPassword();
  await q('UPDATE users SET pass_hash = $2, must_change = true, twofa = false WHERE id = $1', [target.id, await hashPassword(pw)]);
  await q('DELETE FROM sessions WHERE user_id = $1', [target.id]);
  await audit(req.user, 'password.reset', target.email);
  res.json({ tempPassword: pw });
});

adminRouter.delete('/users/:id', async (req, res) => {
  const id = Number(req.params.id);
  const target = (await q('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });
  if (target.role === 'admin' && target.active && (await activeAdmins()) <= 1) return res.status(400).json({ error: 'There must be at least one active admin.' });
  await q('DELETE FROM users WHERE id = $1', [id]);
  await audit(req.user, 'user.deleted', target.email);
  res.json({ ok: true });
});

// ---------- settings ----------
adminRouter.get('/settings', async (_req, res) => {
  const get = async (k, d) => (await q('SELECT value FROM app_settings WHERE key = $1', [k])).rows[0]?.value ?? d;
  res.json({
    allowSignup: (await get('allow_signup', true)) !== false,
    defaultWeights: await get('default_weights', DEFAULT_WEIGHTS),
    emailDefaults: await emailDefaults(),
    mail: await mailStatus(),
  });
});

adminRouter.put('/settings', async (req, res) => {
  const b = req.body || {};
  const put = (k, v) => q('INSERT INTO app_settings (key, value) VALUES ($1,$2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [k, JSON.stringify(v)]);
  if (typeof b.allowSignup === 'boolean') { await put('allow_signup', b.allowSignup); await audit(req.user, 'settings.signup', b.allowSignup ? 'Sign-up opened' : 'Sign-up closed'); }
  if (b.defaultWeights) {
    const raw = DOMAIN_IDS.map((d) => Math.max(0, Number(b.defaultWeights[d]) || 0));
    const total = raw.reduce((a, c) => a + c, 0);
    if (total > 0) { await put('default_weights', Object.fromEntries(DOMAIN_IDS.map((d, i) => [d, Math.round((raw[i] / total) * 100) / 100]))); await audit(req.user, 'settings.weights', 'Default domain weights changed'); }
  }
  if (b.emailDefaults) {
    const e = b.emailDefaults;
    const v = {
      weekly: e.weekly !== false, lastChance: e.lastChance !== false, popup: e.popup !== false, daily: e.daily === true,
      day: Math.max(0, Math.min(6, Math.round(Number(e.day ?? REMINDER_DEFAULTS.day)))), hour: Math.max(0, Math.min(23, Math.round(Number(e.hour ?? REMINDER_DEFAULTS.hour)))), minute: 0,
    };
    await put('email_defaults', v);
    await audit(req.user, 'settings.email', 'Default reminder schedule changed');
  }
  res.json({ ok: true });
});

adminRouter.post('/email/test', async (req, res) => {
  const to = String(req.body?.to || req.user.email);
  const out = await sendMail({ to, ...testEmail({ name: req.user.name.split(' ')[0] }) });
  await audit(req.user, 'email.test', `${to} via ${out.mode}`);
  res.json(out);
});

// ---------- tracker templates ----------
adminRouter.post('/templates', async (req, res) => {
  const b = req.body || {};
  const fields = sanitizeFields(b.fields);
  const name = String(b.name || '').trim().slice(0, 40);
  if (!name || !fields.length) return res.status(400).json({ error: 'A name and at least one field are required.' });
  const key = `custom_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 20)}_${Date.now().toString(36)}`;
  const sel = fields.filter((f) => f.type === 'select').map((f) => f.key);
  const { rows } = await q(
    `INSERT INTO tracker_templates (key, name, description, fields, board_field, area_id, follow_field, builtin) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,false) RETURNING *`,
    [key, name, String(b.description || '').slice(0, 120), JSON.stringify(fields), sel.includes(b.boardField) ? b.boardField : sel[0] || null, b.areaId || null, null],
  );
  await audit(req.user, 'template.created', name);
  res.json({ template: rows[0] });
});

adminRouter.delete('/templates/:id', async (req, res) => {
  const { rows } = await q('DELETE FROM tracker_templates WHERE id = $1 AND NOT builtin RETURNING name', [req.params.id]);
  if (!rows[0]) return res.status(400).json({ error: 'Built-in templates cannot be deleted.' });
  await audit(req.user, 'template.deleted', rows[0].name);
  res.json({ ok: true });
});

adminRouter.get('/audit', async (req, res) => {
  const { rows } = await q('SELECT id, at, actor, action, detail FROM audit_log ORDER BY id DESC LIMIT $1', [Math.min(100, Number(req.query.limit) || 20)]);
  res.json({ items: rows });
});

adminRouter.get('/overview', async (req, res) => {
  const lastSent = (await q("SELECT max(sent_at) AS at FROM reminders_log WHERE kind = 'weekly'")).rows[0].at;
  const sentCount = (await q("SELECT count(*)::int AS n FROM reminders_log WHERE kind = 'weekly' AND sent_at > now() - interval '8 days'")).rows[0].n;
  res.json({ lastWeeklySent: lastSent, weeklySentRecently: sentCount, serverTime: nowInTz(req.user.tz) });
});

// ============================================================================
// v3 admin: counts, practitioner approvals, terms versions, platform, security.
// Admins see numbers and account health only — never anyone's planner, results, notes or messages.
// ============================================================================
const roleLabel = (r, prof) => (r === 'admin' ? 'Admin' : r === 'dietitian' ? (prof === 'nutritionist' ? 'Nutritionist' : 'Dietitian') : r === 'psychologist' ? (prof === 'counsellor' ? 'Counsellor' : 'Psychologist') : 'Individual');

adminRouter.get('/counts', async (_req, res) => {
  const n = async (sql, a = []) => (await q(sql, a)).rows[0].n;
  const accounts = await n("SELECT count(*)::int AS n FROM users WHERE role <> 'admin' OR true");
  const individuals = await n("SELECT count(*)::int AS n FROM users WHERE role IN ('individual','member')");
  const pros = await n('SELECT count(*)::int AS n FROM practitioners');
  const verified = await n("SELECT count(*)::int AS n FROM practitioners WHERE status = 'verified'");
  const pending = await n("SELECT count(*)::int AS n FROM practitioners WHERE status = 'pending'");
  const twofaOn = await n("SELECT count(*)::int AS n FROM users WHERE twofa AND active");
  const active = await n('SELECT count(*)::int AS n FROM users WHERE active');
  res.json({ accounts, individuals, practitioners: pros, verified, pending, twofaPct: active ? Math.round((twofaOn / active) * 100) : 0 });
});

// Accounts table: account health only (no content).
adminRouter.get('/accounts', async (req, res) => {
  const filter = req.query.kind; // individuals | practitioners | all
  const where = filter === 'individuals' ? "WHERE u.role IN ('individual','member')" : filter === 'practitioners' ? "WHERE u.role IN ('dietitian','psychologist')" : '';
  const { rows } = await q(
    `SELECT u.id, u.name, u.email, u.role, u.active, u.twofa, u.email_verified, u.created_at, u.last_login, u.avatar,
            p.profession, p.status AS pro_status,
            (SELECT version FROM consents c WHERE c.user_id = u.id AND c.kind = 'terms' AND c.agreed ORDER BY agreed_at DESC LIMIT 1) AS terms_version,
            (SELECT max(agreed_at) FROM consents c WHERE c.user_id = u.id AND c.kind = 'terms') AS terms_at,
            (SELECT count(*) FROM care_links l WHERE (l.client_id = u.id OR l.pro_id = u.id) AND l.status = 'active') AS care_links
     FROM users u LEFT JOIN practitioners p ON p.user_id = u.id ${where} ORDER BY u.id`);
  const status = (u) => (!u.active ? 'disabled' : !u.email_verified ? 'unverified' : u.pro_status === 'pending' ? 'pending' : u.pro_status === 'rejected' ? 'rejected' : 'active');
  res.json({
    accounts: rows.map((u) => ({
      id: u.id, name: u.name, email: u.email, roleLabel: roleLabel(u.role, u.profession), role: u.role,
      status: status(u), twofa: u.twofa, emailVerified: u.email_verified, joined: u.created_at, lastLogin: u.last_login,
      termsVersion: u.terms_version, termsAt: u.terms_at, careLinks: Number(u.care_links), avatar: u.avatar || null,
    })),
  });
});

// Practitioner approvals.
adminRouter.get('/practitioners', async (_req, res) => {
  const { rows } = await q(
    `SELECT p.user_id AS id, u.name, u.email, p.profession, p.country, p.register, p.reg_number, p.reg_name, p.status, p.expiry, p.review_note, u.twofa
     FROM practitioners p JOIN users u ON u.id = p.user_id ORDER BY (p.status = 'pending') DESC, u.name`);
  const registers = (await q('SELECT country, note FROM registers ORDER BY country')).rows;
  res.json({ practitioners: rows, registers });
});

adminRouter.post('/practitioners/:id/verify', async (req, res) => {
  const id = Number(req.params.id);
  const p = (await q('SELECT * FROM practitioners WHERE user_id = $1', [id])).rows[0];
  if (!p) return res.status(404).json({ error: 'Practitioner not found.' });
  const expiry = req.body?.expiry && /^\d{4}-\d{2}-\d{2}$/.test(req.body.expiry) ? req.body.expiry : null;
  await q("UPDATE practitioners SET status = 'verified', expiry = $2, verified_at = now(), verified_by = $3, review_note = '' WHERE user_id = $1", [id, expiry, req.user.id]);
  await audit(req.user, 'practitioner.verified', `${p.reg_number || id} (${p.profession})`);
  await notify(id, 'verification', 'Your account is verified', 'An admin checked your registration. Your client pages are now unlocked.');
  res.json({ ok: true });
});

adminRouter.post('/practitioners/:id/reject', async (req, res) => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || '').slice(0, 200);
  const { rows } = await q("UPDATE practitioners SET status = 'rejected', review_note = $2 WHERE user_id = $1 RETURNING reg_number", [id, reason]);
  if (!rows[0]) return res.status(404).json({ error: 'Practitioner not found.' });
  await audit(req.user, 'practitioner.rejected', `${rows[0].reg_number || id}: ${reason}`);
  await notify(id, 'verification', 'Your verification was not approved', reason ? `Reason: ${reason}` : 'Please check your registration details and contact support.');
  res.json({ ok: true });
});

// Who is linked to whom (active care links). Admin sees the connection, not the content.
adminRouter.get('/connections', async (_req, res) => {
  const { rows } = await q(
    `SELECT l.id, l.status, l.decided_at, l.requested_at,
            c.id AS client_id, c.name AS client_name, p.id AS pro_id, p.name AS pro_name, pr.profession,
            (SELECT count(*) FROM messages m WHERE m.link_id = l.id) AS messages,
            (SELECT max(created_at) FROM messages m WHERE m.link_id = l.id) AS last_at,
            (SELECT bool_or(flagged) FROM messages m WHERE m.link_id = l.id) AS flagged
     FROM care_links l JOIN users c ON c.id = l.client_id JOIN users p ON p.id = l.pro_id
     LEFT JOIN practitioners pr ON pr.user_id = l.pro_id
     WHERE l.status IN ('active','ended','requested') ORDER BY l.status, p.name`);
  res.json({ connections: rows.map((r) => ({
    linkId: r.id, status: r.status, clientName: r.client_name, proName: r.pro_name,
    profession: r.profession, messages: Number(r.messages), lastAt: r.last_at, flagged: !!r.flagged,
    since: r.decided_at || r.requested_at,
  })) });
});

// Flag a thread so its messages are kept permanently (never purged), or clear the flag.
adminRouter.post('/connections/:linkId/flag', async (req, res) => {
  const on = req.body?.flagged !== false;
  await q('UPDATE messages SET flagged = $2 WHERE link_id = $1', [req.params.linkId, on]);
  await audit(req.user, on ? 'thread.flagged' : 'thread.unflagged', `link ${req.params.linkId}`);
  res.json({ ok: true, flagged: on });
});

// Terms versions and documents.
adminRouter.get('/policies', async (_req, res) => {
  const { rows } = await q('SELECT id, kind, version, summary, effective, created_at FROM policies ORDER BY effective DESC, id DESC');
  const total = (await q('SELECT count(*)::int AS n FROM users')).rows[0].n;
  const withCounts = [];
  for (const p of rows) {
    const accepted = (await q('SELECT count(DISTINCT user_id)::int AS n FROM consents WHERE kind = $1 AND version = $2 AND agreed', [p.kind, p.version])).rows[0].n;
    withCounts.push({ ...p, accepted, total });
  }
  res.json({ policies: withCounts });
});

adminRouter.post('/policies', async (req, res) => {
  const b = req.body || {};
  const kind = ['terms', 'privacy'].includes(b.kind) ? b.kind : 'terms';
  const version = String(b.version || '').trim().slice(0, 12);
  if (!version) return res.status(400).json({ error: 'Give the new version a number (e.g. 1.1).' });
  await q(`INSERT INTO policies (kind, version, summary, body, effective) VALUES ($1,$2,$3,$4,current_date)
           ON CONFLICT (kind, version) DO UPDATE SET summary = EXCLUDED.summary, body = EXCLUDED.body, effective = current_date`,
    [kind, version, String(b.summary || '').slice(0, 4000), String(b.body || '').slice(0, 40000)]);
  await audit(req.user, 'policy.published', `${kind} v${version}`);
  res.json({ ok: true });
});

// Platform counts (anonymous).
adminRouter.get('/platform', async (_req, res) => {
  const n = async (sql) => (await q(sql)).rows[0].n;
  const accounts = await n('SELECT count(*)::int AS n FROM users');
  const careLinks = await n("SELECT count(*)::int AS n FROM care_links WHERE status = 'active'");
  const plansBought = await n("SELECT count(*)::int AS n FROM plan.plans WHERE source = 'alber'");
  const reviewsReported = (await q(
    `SELECT r.id, r.rating, r.report_reason, u.name AS pro_name, p.profession FROM reviews r
     JOIN users u ON u.id = r.pro_id LEFT JOIN practitioners p ON p.user_id = r.pro_id
     WHERE r.reported AND NOT r.hidden ORDER BY r.created_at DESC LIMIT 20`)).rows;
  res.json({
    accounts, careLinks, plansBought,
    avgSuccess: null,
    reported: reviewsReported.map((r) => ({ id: r.id, rating: r.rating, reason: r.report_reason, about: `${r.pro_name} (${roleLabel(r.profession === 'psychologist' || r.profession === 'counsellor' ? 'psychologist' : 'dietitian', r.profession)})` })),
  });
});

adminRouter.post('/reviews/:id/moderate', async (req, res) => {
  const keep = req.body?.action === 'keep';
  await q('UPDATE reviews SET reported = false, hidden = $2 WHERE id = $1', [req.params.id, !keep]);
  await audit(req.user, keep ? 'review.kept' : 'review.removed', `review ${req.params.id}`);
  res.json({ ok: true });
});

// Security overview (adoption, protection facts, audit).
adminRouter.get('/security', async (_req, res) => {
  const pct = async (roles) => {
    const total = (await q('SELECT count(*)::int AS n FROM users WHERE role = ANY($1) AND active', [roles])).rows[0].n;
    const on = (await q('SELECT count(*)::int AS n FROM users WHERE role = ANY($1) AND active AND twofa', [roles])).rows[0].n;
    return total ? Math.round((on / total) * 100) : 100;
  };
  const audit = (await q("SELECT at, actor, action, detail FROM audit_log ORDER BY id DESC LIMIT 12")).rows;
  res.json({
    adoption: { admin: await pct(['admin']), practitioner: await pct(['dietitian', 'psychologist']), individual: await pct(['individual', 'member']) },
    audit,
  });
});

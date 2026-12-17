import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { AsyncRouter } from './lib/asyncRouter.js';
import { q, tx } from './db.js';
import { seedUserDefaults } from './lib/seed.js';
import { audit } from './lib/audit.js';
import { validTz } from './lib/dates.js';
import { sendMail, smtpConfigured } from './mail.js';
import { verifyEmail, loginCodeEmail } from './lib/emailTemplates.js';
import { issueCode, resendWait, checkCode, findByToken, dropCode, attemptFail } from './lib/authCodes.js';

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1 };

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [algo, N, r, p, salt, hash] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const want = Buffer.from(hash, 'base64');
    const got = await scrypt(password, Buffer.from(salt, 'base64'), want.length, { N: Number(N), r: Number(r), p: Number(p) });
    return crypto.timingSafeEqual(want, got);
  } catch {
    return false;
  }
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** A short, human label for a browser/app from its User-Agent, for the "signed-in devices" list. */
export function deviceLabel(ua = '') {
  const s = String(ua);
  const os = /Windows/.test(s) ? 'Windows' : /Macintosh|Mac OS/.test(s) ? 'Mac' : /Android/.test(s) ? 'Android' : /iPhone|iPad|iOS/.test(s) ? 'iOS' : /Linux/.test(s) ? 'Linux' : '';
  const app = /KairosApp|Electron/.test(s) ? 'Kairos app' : /Edg\//.test(s) ? 'Edge' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : 'Browser';
  return [app, os].filter(Boolean).join(' · ') || 'Device';
}
export function reqMeta(req) {
  return { device: deviceLabel(req?.headers?.['user-agent']), ip: String(req?.ip || req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim() };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-z0-9._-]{3,30}$/i;

export const PRACTITIONER_ROLES = ['dietitian', 'psychologist'];
export const isPractitioner = (role) => PRACTITIONER_ROLES.includes(role);
export const isIndividual = (role) => role === 'member' || role === 'individual';
// 2-step sign-in is required for admins and practitioners, optional (recommended) for individuals.
export const twoFaRequired = (role) => role === 'admin' || isPractitioner(role);

export function publicUser(u) {
  const required = twoFaRequired(u.role);
  return {
    id: u.id, name: u.name, email: u.email, username: u.username, role: u.role, tz: u.tz, mustChange: u.must_change, createdAt: u.created_at,
    emailVerified: u.email_verified !== false,
    twofa: required || !!u.twofa, twofaAvailable: true, twofaRequired: required,
    practitioner: isPractitioner(u.role), individual: isIndividual(u.role),
    avatar: u.avatar || null, avatarVis: u.avatar_vis || 'care',
  };
}

const appBase = () => process.env.APP_URL || `http://localhost:${process.env.PORT || 8787}`;
// Everyone except the first admin confirms their email; 2-step follows twoFaRequired / the member's own choice.
const needsChecks = (u) => true;

/** Emails a verification link + code. Returns { sent, outbox } and never throws. */
export async function sendVerification(user) {
  try {
    const { code, token } = await issueCode(user.id, 'verify');
    const r = await sendMail({ to: user.email, ...verifyEmail({ name: user.name.split(' ')[0], code, url: `${appBase()}/?verify=${encodeURIComponent(token)}` }) });
    return { sent: true, outbox: r.mode === 'outbox' };
  } catch (err) {
    console.error('Could not send the verification email:', err.message);
    return { sent: false, outbox: !smtpConfigured() };
  }
}
async function sendLoginCode(user) {
  const { code, token } = await issueCode(user.id, 'login');
  const r = await sendMail({ to: user.email, ...loginCodeEmail({ name: user.name.split(' ')[0], code }) });
  return { challenge: token, outbox: r.mode === 'outbox' };
}

async function newSession(userId, remember, meta = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const days = remember ? 30 : 1;
  await q(`INSERT INTO sessions (token_hash, user_id, expires_at, device, ip) VALUES ($1, $2, now() + ($3 || ' days')::interval, $4, $5)`,
    [sha(token), userId, String(days), meta.device || '', meta.ip || '']);
  await q('DELETE FROM sessions WHERE expires_at < now()');
  return token;
}

export async function logLogin(userId, email, result, meta = {}) {
  await q('INSERT INTO login_events (user_id, email, device, ip, result) VALUES ($1,$2,$3,$4,$5)', [userId || null, email || '', meta.device || '', meta.ip || '', result]).catch(() => {});
}

/** Express middleware: attaches req.user from the Bearer token, or answers 401. */
export async function requireAuth(req, res, next) {
  try {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m) return res.status(401).json({ error: 'Please sign in.' });
    const { rows } = await q(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
      [sha(m[1])],
    );
    if (!rows[0]) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    req.user = rows[0];
    req.tokenHash = sha(m[1]);
    q("UPDATE users SET last_seen = now() WHERE id = $1 AND (last_seen IS NULL OR last_seen < now() - interval '1 minute')", [rows[0].id]).catch(() => {});
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
  return next();
}

// --- very small login rate limiter: 8 failures per 10 minutes per ip+login ---
const fails = new Map();
const WINDOW = 10 * 60 * 1000;
function limited(key) {
  const now = Date.now();
  const list = (fails.get(key) || []).filter((t) => now - t < WINDOW);
  fails.set(key, list);
  return list.length >= 8;
}
function noteFail(key) { fails.set(key, [...(fails.get(key) || []), Date.now()]); }

export async function signupAllowed() {
  const { rows } = await q("SELECT value FROM app_settings WHERE key = 'allow_signup'");
  return rows[0] ? rows[0].value !== false : true;
}

const SIGNUP_ROLES = ['individual', 'dietitian', 'psychologist'];

/** Creates an account. The very first account becomes the admin and adopts any data from the old single-user version. */
export async function createUser({ name, email, username, password, role, tz, mustChange = false, consents = [], practitioner = null }) {
  const hash = await hashPassword(password);
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(4242)');
    const { rows: cnt } = await c.query('SELECT count(*)::int AS n FROM users');
    const first = cnt[0].n === 0;
    const wanted = SIGNUP_ROLES.includes(role) ? role : (role === 'admin' ? 'admin' : 'individual');
    const finalRole = first ? 'admin' : wanted;
    const twofa = twoFaRequired(finalRole); // practitioners and admins always use 2-step
    const { rows } = await c.query(
      `INSERT INTO users (name, email, username, pass_hash, role, tz, must_change, email_verified, twofa)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [name, email, username || null, hash, finalRole, validTz(tz) ? tz : 'UTC', mustChange, first, twofa],
    );
    const user = rows[0];
    // individuals and admins get the planner defaults; practitioners get an empty account plus a pending profile.
    if (isPractitioner(finalRole)) {
      await c.query(
        `INSERT INTO practitioners (user_id, profession, country, register, reg_number, reg_name, status)
         VALUES ($1,$2,$3,$4,$5,$6,'pending') ON CONFLICT (user_id) DO NOTHING`,
        [user.id, practitioner?.profession || (finalRole === 'dietitian' ? 'dietitian' : 'psychologist'),
          practitioner?.country || 'AU', practitioner?.register || '', practitioner?.regNumber || '', practitioner?.regName || name],
      );
    } else {
      await seedUserDefaults(c, user.id, { adoptLegacy: first });
    }
    for (const con of consents) {
      await c.query(
        `INSERT INTO consents (user_id, kind, version, agreed) VALUES ($1,$2,$3,true)
         ON CONFLICT (user_id, kind, version) DO NOTHING`, [user.id, con.kind, con.version || '']);
    }
    // Practitioners also accept the practitioner terms when they sign up.
    if (isPractitioner(finalRole)) {
      const tv = consents.find((con) => con.kind === 'terms')?.version || '';
      await c.query(`INSERT INTO consents (user_id, kind, version, agreed) VALUES ($1,'practitioner_terms',$2,true) ON CONFLICT (user_id, kind, version) DO NOTHING`, [user.id, tv]);
    }
    return { user, first };
  });
}

export const authRouter = AsyncRouter();

authRouter.get('/status', async (_req, res) => {
  const { rows } = await q('SELECT count(*)::int AS n FROM users');
  res.json({ hasUsers: rows[0].n > 0, allowSignup: rows[0].n === 0 ? true : await signupAllowed() });
});

// The live Terms of Use and Privacy notice (public: the sign-up form and the "Terms in brief" pop-up use it).
export function parseSummary(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [head, ...rest] = l.split('::');
    return { head: head.trim(), body: rest.join('::').trim() };
  });
}
authRouter.get('/policies', async (_req, res) => {
  const { rows } = await q('SELECT kind, version, summary, body, effective FROM policies ORDER BY effective DESC, id DESC');
  const live = (kind) => rows.find((r) => r.kind === kind) || null;
  const shape = (p) => p && ({ kind: p.kind, version: p.version, effective: p.effective, summary: parseSummary(p.summary), body: p.body });
  res.json({ terms: shape(live('terms')), privacy: shape(live('privacy')) });
});

authRouter.post('/register', async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 60);
  const email = String(b.email || '').trim().toLowerCase();
  const username = b.username ? String(b.username).trim() : '';
  const password = String(b.password || '');
  const { rows } = await q('SELECT count(*)::int AS n FROM users');
  if (rows[0].n > 0 && !(await signupAllowed())) return res.status(403).json({ error: 'Sign-up is closed. Ask your admin to create your account.' });
  if (!name) return res.status(400).json({ error: 'Please enter your name.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (username && !USERNAME_RE.test(username)) return res.status(400).json({ error: 'Username: 3-30 letters, numbers, dot, dash or underscore.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  // Require the two mandatory agreements (except for the very first admin bootstrap).
  const firstEver = rows[0].n === 0;
  const consents = Array.isArray(b.consents) ? b.consents : [];
  const agreed = (kind) => consents.some((c) => c.kind === kind && c.agreed !== false);
  if (!firstEver && (!agreed('terms') || !agreed('health_storage'))) {
    return res.status(400).json({ error: 'Please accept the Terms of Use and agree to Kairos storing your health information.' });
  }
  const role = ['individual', 'dietitian', 'psychologist'].includes(b.role) ? b.role : 'individual';
  if (isPractitioner(role) && !firstEver) {
    const p = b.practitioner || {};
    if (!String(p.regNumber || '').trim() || !String(p.register || '').trim()) {
      return res.status(400).json({ error: 'Please enter your registration body and number so we can verify you.' });
    }
  }
  try {
    const { user, first } = await createUser({ name, email, username, password, tz: b.tz, role, consents: consents.filter((c) => c.agreed !== false), practitioner: b.practitioner });
    await audit(user, 'account.created', first ? 'First account (admin)' : `Self sign-up: ${email} (${user.role})`);
    if (needsChecks(user) && !user.email_verified) {
      const mail = await sendVerification(user);
      return res.json({ needsVerify: true, email: user.email, emailSent: mail.sent, outbox: mail.outbox });
    }
    const token = await newSession(user.id, b.remember !== false, reqMeta(req));
    await logLogin(user.id, user.email, 'ok', reqMeta(req));
    res.json({ token, user: publicUser(user), first });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'That email or username is already registered.' });
    throw err;
  }
});

authRouter.post('/login', async (req, res) => {
  const login = String(req.body?.login || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const key = `${req.ip}|${login}`;
  if (limited(key)) { await logLogin(null, login, 'blocked', reqMeta(req)); return res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' }); }
  const { rows } = await q('SELECT * FROM users WHERE lower(email) = $1 OR lower(username) = $1', [login]);
  const u = rows[0];
  if (!u || !u.active || !(await verifyPassword(password, u.pass_hash))) {
    noteFail(key);
    await logLogin(u?.id, login, 'wrong', reqMeta(req));
    return res.status(401).json({ error: 'That email, username or password is not right.' });
  }
  fails.delete(key);
  if (needsChecks(u) && !u.email_verified) {
    const mail = (await resendWait(u.id, 'verify')) > 0 ? { sent: true, outbox: !smtpConfigured() } : await sendVerification(u);
    return res.status(403).json({ error: 'Please confirm your email address first. We sent you a link and a code.', code: 'unverified', email: u.email, emailSent: mail.sent, outbox: mail.outbox });
  }
  if (needsChecks(u) && (u.twofa || twoFaRequired(u.role))) {
    const { challenge, outbox } = await sendLoginCode(u);
    return res.json({ needs2fa: true, challenge, email: u.email, outbox });
  }
  res.json(await finishLogin(u, req.body, reqMeta(req)));
});

async function finishLogin(u, body = {}, meta = {}) {
  if (body.tz && validTz(body.tz) && u.tz === 'UTC') await q('UPDATE users SET tz = $2 WHERE id = $1', [u.id, body.tz]);
  await q('UPDATE users SET last_login = now() WHERE id = $1', [u.id]);
  const token = await newSession(u.id, body.remember !== false, meta);
  await logLogin(u.id, u.email, 'ok', meta);
  return { token, user: publicUser((await q('SELECT * FROM users WHERE id = $1', [u.id])).rows[0]) };
}

// Second step of a 2-step sign-in: the emailed 6-digit code.
authRouter.post('/login/code', async (req, res) => {
  const b = req.body || {};
  const u = await findByToken('login', b.challenge);
  if (!u || !u.active) return res.status(400).json({ error: 'That sign-in has expired. Please start again.' });
  if (!(await checkCode(u.id, 'login', b.code))) {
    const left = 5 - ((u.attempts || 0) + 1);
    return res.status(400).json({ error: left > 0 ? 'That code is not right.' : 'Too many wrong codes. Please sign in again.' });
  }
  res.json(await finishLogin(u, b, reqMeta(req)));
});

// Confirming an email address: either the link token from the email or email + 6-digit code.
authRouter.post('/verify', async (req, res) => {
  const b = req.body || {};
  let u = null;
  if (b.token) {
    u = await findByToken('verify', b.token);
    if (!u) return res.status(400).json({ error: 'This activation link has expired or was already used. Sign in and we will send a new one.' });
    await dropCode(u.id, 'verify');
  } else {
    const email = String(b.email || '').trim().toLowerCase();
    u = (await q('SELECT * FROM users WHERE lower(email) = $1', [email])).rows[0];
    if (!u || !(await checkCode(u.id, 'verify', b.code))) {
      if (u) await attemptFail(u.id, 'verify');
      return res.status(400).json({ error: 'That code is not right, or it has expired.' });
    }
  }
  if (!u.active) return res.status(403).json({ error: 'This account is disabled.' });
  await q('UPDATE users SET email_verified = true WHERE id = $1', [u.id]);
  await audit(u, 'email.verified', u.email);
  res.json(await finishLogin({ ...u, email_verified: true }, b, reqMeta(req)));
});

authRouter.post('/verify/resend', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const u = (await q('SELECT * FROM users WHERE lower(email) = $1', [email])).rows[0];
  // Same answer whether or not the address exists, so this cannot be used to find accounts.
  if (u && u.active && needsChecks(u) && !u.email_verified) {
    const wait = await resendWait(u.id, 'verify');
    if (wait > 0) return res.status(429).json({ error: `Please wait ${wait} seconds before asking for another email.` });
    const mail = await sendVerification(u);
    return res.json({ ok: true, emailSent: mail.sent, outbox: mail.outbox });
  }
  res.json({ ok: true, emailSent: true, outbox: !smtpConfigured() });
});

// Turning 2-step sign-in on or off (members only). Needs the current password.
authRouter.put('/2fa', requireAuth, async (req, res) => {
  if (twoFaRequired(req.user.role) && !req.body?.enabled) return res.status(400).json({ error: '2-step sign-in is required for your account and cannot be turned off.' });
  if (!(await verifyPassword(String(req.body?.password || ''), req.user.pass_hash))) return res.status(400).json({ error: 'Your password is not right.' });
  const on = !!req.body?.enabled;
  const { rows } = await q('UPDATE users SET twofa = $2 WHERE id = $1 RETURNING *', [req.user.id, on]);
  await audit(req.user, on ? '2fa.enabled' : '2fa.disabled', '');
  res.json({ user: publicUser(rows[0]) });
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  await q('DELETE FROM sessions WHERE token_hash = $1', [req.tokenHash]);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

authRouter.put('/profile', requireAuth, async (req, res) => {
  const b = req.body || {};
  const name = String(b.name ?? req.user.name).trim().slice(0, 60) || req.user.name;
  // Members keep the address they verified; an admin can change it from the Admin tab.
  const email = req.user.role === 'admin' ? String(b.email ?? req.user.email).trim().toLowerCase() : req.user.email;
  const tz = validTz(b.tz) ? b.tz : req.user.tz;
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  try {
    const { rows } = await q('UPDATE users SET name = $2, email = $3, tz = $4 WHERE id = $1 RETURNING *', [req.user.id, name, email, tz]);
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'That email is already registered.' });
    throw err;
  }
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const { current, next } = req.body || {};
  if (!(await verifyPassword(String(current || ''), req.user.pass_hash))) return res.status(400).json({ error: 'Your current password is not right.' });
  if (String(next || '').length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  await q('UPDATE users SET pass_hash = $2, must_change = false WHERE id = $1', [req.user.id, await hashPassword(String(next))]);
  await q('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user.id, req.tokenHash]);
  await audit(req.user, 'password.changed', '');
  res.json({ ok: true });
});

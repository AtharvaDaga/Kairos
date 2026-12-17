// Care: the individual's side (directory, request, care team, access log, reviews) and the practitioner's
// side (requests inbox, clients, client profile, plan builder, templates, public profile, notes).
import { AsyncRouter } from '../lib/asyncRouter.js';
import { q, tx } from '../db.js';
import { getProfile } from '../lib/data.js';
import { audit } from '../lib/audit.js';
import { growthSummary, lastCompletedMonday } from '../lib/growthSummary.js';
import { notify } from './messages.js';

export const practitionersRouter = AsyncRouter();

const PRO_LABEL = { dietitian: 'Dietitian', nutritionist: 'Nutritionist', psychologist: 'Psychologist', counsellor: 'Counsellor' };
const kindOf = (prof) => (prof === 'psychologist' || prof === 'counsellor' ? 'psychologist' : 'dietitian');
const num = (v) => (v == null ? null : Number(v));
const isPro = (u) => u.role === 'dietitian' || u.role === 'psychologist';

// Rating + success figures for a practitioner (shown only once there are enough linked clients/reviews).
async function stats(proId) {
  const r = (await q(
    `SELECT count(*)::int AS reviews, round(avg(rating)::numeric,1) AS rating,
            round(100.0*avg(CASE WHEN reached THEN 1 ELSE 0 END)) AS success,
            count(*) FILTER (WHERE reached IS NOT NULL)::int AS withGoal
     FROM reviews WHERE pro_id = $1 AND NOT hidden`, [proId])).rows[0];
  return { reviews: r.reviews, rating: r.reviews ? num(r.rating) : null, success: r.withgoal >= 5 ? num(r.success) : null };
}

// ---------------- individual: find a practitioner ----------------
practitionersRouter.get('/care/directory', async (req, res) => {
  const kind = ['dietitian', 'psychologist'].includes(req.query.kind) ? req.query.kind : null;
  const prof = kind === 'dietitian' ? ['dietitian', 'nutritionist'] : kind === 'psychologist' ? ['psychologist', 'counsellor'] : null;
  const country = ['IN', 'AU'].includes(req.query.country) ? req.query.country : null;
  const { rows } = await q(
    `SELECT p.user_id AS id, u.name, p.profession, p.headline, p.bio, p.specialties, p.languages, p.country, p.location, p.fee_note, p.expiry
     FROM practitioners p JOIN users u ON u.id = p.user_id
     WHERE p.status = 'verified' AND p.accepting AND u.active
       ${prof ? 'AND p.profession = ANY($1)' : ''} ${country ? `AND p.country = $${prof ? 2 : 1}` : ''}
     ORDER BY u.name`, [...(prof ? [prof] : []), ...(country ? [country] : [])]);
  const out = [];
  for (const r of rows) {
    const s = await stats(r.id);
    out.push({
      id: r.id, name: r.name, profession: r.profession, proLabel: PRO_LABEL[r.profession] || r.profession, kind: kindOf(r.profession),
      headline: r.headline, specialties: r.specialties || [], languages: r.languages || [], country: r.country, location: r.location,
      fee: r.fee_note, validTo: r.expiry, verified: true, ...s,
    });
  }
  res.json({ practitioners: out });
});

practitionersRouter.get('/care/practitioner/:id', async (req, res) => {
  const id = Number(req.params.id);
  const p = (await q(
    `SELECT p.*, u.name FROM practitioners p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1 AND p.status = 'verified'`, [id])).rows[0];
  if (!p) return res.status(404).json({ error: 'Practitioner not found.' });
  const reviews = (await q(
    `SELECT r.rating, r.body, r.created_at, floor(EXTRACT(EPOCH FROM age(now(), l.requested_at))/604800)::int AS weeks
     FROM reviews r LEFT JOIN care_links l ON l.client_id = r.client_id AND l.pro_id = r.pro_id
     WHERE r.pro_id = $1 AND NOT r.hidden ORDER BY r.created_at DESC LIMIT 12`, [id])).rows;
  const link = (await q("SELECT id, status FROM care_links WHERE client_id = $1 AND pro_id = $2", [req.user.id, id])).rows[0];
  res.json({
    id, name: p.name, profession: p.profession, proLabel: PRO_LABEL[p.profession] || p.profession, kind: kindOf(p.profession),
    headline: p.headline, bio: p.bio, specialties: p.specialties || [], languages: p.languages || [], country: p.country, location: p.location,
    fee: p.fee_note, register: p.register, regNumber: p.reg_number, validTo: p.expiry, checkedAt: p.verified_at,
    ...(await stats(id)),
    reviewList: reviews.map((r) => ({ rating: r.rating, body: r.body, weeks: r.weeks })),
    link: link ? { id: link.id, status: link.status } : null,
  });
});

// Send a request to a practitioner, sharing the chosen categories.
practitionersRouter.post('/care/request/:id', async (req, res) => {
  const proId = Number(req.params.id);
  const pro = (await q("SELECT u.role, p.profession FROM users u JOIN practitioners p ON p.user_id = u.id WHERE u.id = $1 AND p.status = 'verified' AND u.active", [proId])).rows[0];
  if (!pro) return res.status(404).json({ error: 'Practitioner not found.' });
  if (!req.body?.accept) return res.status(400).json({ error: 'Please accept the terms before sending a request.' });
  // One active/pending link per practitioner kind at a time.
  const kind = kindOf(pro.profession);
  const existing = (await q(
    `SELECT l.id FROM care_links l JOIN practitioners p ON p.user_id = l.pro_id
     WHERE l.client_id = $1 AND l.status IN ('requested','active') AND (CASE WHEN p.profession IN ('psychologist','counsellor') THEN 'psychologist' ELSE 'dietitian' END) = $2`,
    [req.user.id, kind])).rows[0];
  if (existing) return res.status(400).json({ error: `You already have a ${kind === 'psychologist' ? 'psychologist' : 'dietitian/nutritionist'} link. End it first to request another.` });
  const shares = {};
  for (const k of ['profile', 'hardPeriods', 'food', 'exercise', 'location', 'growth', 'wellbeing']) shares[k] = !!req.body?.shares?.[k];
  await q(
    `INSERT INTO care_links (client_id, pro_id, status, message, shares, requested_at) VALUES ($1,$2,'requested',$3,$4::jsonb, now())
     ON CONFLICT (client_id, pro_id) DO UPDATE SET status = 'requested', message = EXCLUDED.message, shares = EXCLUDED.shares, requested_at = now(), decided_at = NULL, ended_at = NULL`,
    [req.user.id, proId, String(req.body?.message || '').slice(0, 600), JSON.stringify(shares)]);
  res.json({ ok: true });
});

// ---------------- individual: my care team ----------------
practitionersRouter.get('/care/team', async (req, res) => {
  const { rows } = await q(
    `SELECT l.id, l.pro_id, l.status, l.shares, l.message, l.requested_at, l.decided_at, u.name AS pro_name, p.profession, p.expiry
     FROM care_links l JOIN users u ON u.id = l.pro_id LEFT JOIN practitioners p ON p.user_id = l.pro_id
     WHERE l.client_id = $1 AND l.status IN ('requested','active') ORDER BY l.requested_at DESC`, [req.user.id]);
  res.json({
    links: rows.map((r) => ({
      id: r.id, proId: r.pro_id, status: r.status, shares: r.shares || {}, message: r.message,
      proName: r.pro_name, profession: r.profession || 'practitioner', proLabel: PRO_LABEL[r.profession] || 'Practitioner',
      kind: kindOf(r.profession), since: r.decided_at || r.requested_at, validTo: r.expiry,
    })),
  });
});

// Change what a linked practitioner can see.
practitionersRouter.put('/care/link/:id/shares', async (req, res) => {
  const link = (await q('SELECT * FROM care_links WHERE id = $1 AND client_id = $2', [req.params.id, req.user.id])).rows[0];
  if (!link) return res.status(404).json({ error: 'Link not found.' });
  const shares = { ...link.shares };
  for (const k of Object.keys(req.body?.shares || {})) shares[k] = !!req.body.shares[k];
  await q('UPDATE care_links SET shares = $2::jsonb WHERE id = $1', [link.id, JSON.stringify(shares)]);
  res.json({ ok: true, shares });
});

practitionersRouter.post('/care/link/:id/end', async (req, res) => {
  const { rows } = await q("UPDATE care_links SET status = 'ended', ended_at = now() WHERE id = $1 AND client_id = $2 RETURNING pro_id", [req.params.id, req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Link not found.' });
  res.json({ ok: true });
});

practitionersRouter.get('/care/access-log', async (req, res) => {
  const { rows } = await q(
    `SELECT a.what, a.at, u.name AS pro_name FROM access_log a JOIN users u ON u.id = a.pro_id
     WHERE a.client_id = $1 ORDER BY a.at DESC LIMIT 20`, [req.user.id]);
  res.json({ events: rows.map((r) => ({ what: r.what, at: r.at, proName: r.pro_name })) });
});

// My own review of a practitioner, if I wrote one.
practitionersRouter.get('/care/practitioner/:id/review', async (req, res) => {
  const r = (await q('SELECT rating, reached, body FROM reviews WHERE pro_id = $1 AND client_id = $2', [req.params.id, req.user.id])).rows[0];
  res.json({ review: r ? { rating: r.rating, reached: r.reached, body: r.body } : null });
});

// Leave a review (only for a practitioner you are/were linked to).
practitionersRouter.post('/care/practitioner/:id/review', async (req, res) => {
  const proId = Number(req.params.id);
  const link = (await q("SELECT id FROM care_links WHERE client_id = $1 AND pro_id = $2 AND status IN ('active','ended')", [req.user.id, proId])).rows[0];
  if (!link) return res.status(400).json({ error: 'You can review a practitioner you have been linked to.' });
  const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating) || 0)));
  if (!rating) return res.status(400).json({ error: 'Give a rating from 1 to 5.' });
  await q(
    `INSERT INTO reviews (pro_id, client_id, rating, reached, body) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (pro_id, client_id) DO UPDATE SET rating = EXCLUDED.rating, reached = EXCLUDED.reached, body = EXCLUDED.body, created_at = now()`,
    [proId, req.user.id, rating, typeof req.body?.reached === 'boolean' ? req.body.reached : null, String(req.body?.body || '').slice(0, 600)]);
  res.json({ ok: true });
});

// ============================================================================
// Practitioner side: only for verified dietitian/psychologist accounts.
// ============================================================================
function requirePro(req, res, next) {
  if (!isPro(req.user)) return res.status(403).json({ error: 'Practitioners only.' });
  return next();
}
async function myStatus(userId) {
  return (await q('SELECT status, expiry FROM practitioners WHERE user_id = $1', [userId])).rows[0] || { status: 'pending' };
}
async function logView(proId, clientId, what) {
  await q('INSERT INTO access_log (client_id, pro_id, what) VALUES ($1,$2,$3)', [clientId, proId, what]).catch(() => {});
}

// What the practitioner sees about themselves (verification, profile, counts).
practitionersRouter.get('/pro/me', requirePro, async (req, res) => {
  const p = (await q('SELECT * FROM practitioners WHERE user_id = $1', [req.user.id])).rows[0] || {};
  const requests = (await q("SELECT count(*)::int AS n FROM care_links WHERE pro_id = $1 AND status = 'requested'", [req.user.id])).rows[0].n;
  const clients = (await q("SELECT count(*)::int AS n FROM care_links WHERE pro_id = $1 AND status = 'active'", [req.user.id])).rows[0].n;
  const s = await stats(req.user.id);
  res.json({
    status: p.status || 'pending', profession: p.profession, proLabel: PRO_LABEL[p.profession] || 'Practitioner', kind: kindOf(p.profession),
    headline: p.headline || '', bio: p.bio || '', specialties: p.specialties || [], languages: p.languages || [], location: p.location || '',
    fee: p.fee_note || '', accepting: p.accepting, register: p.register, regNumber: p.reg_number, validTo: p.expiry, reviewNote: p.review_note,
    requests, clients, ...s, twofa: req.user.twofa,
  });
});

practitionersRouter.put('/pro/profile', requirePro, async (req, res) => {
  const b = req.body || {};
  const arr = (v) => (Array.isArray(v) ? v.slice(0, 12).map((x) => String(x).slice(0, 30)) : []);
  await q(
    `UPDATE practitioners SET headline = $2, bio = $3, specialties = $4::jsonb, languages = $5::jsonb, location = $6, fee_note = $7, accepting = $8 WHERE user_id = $1`,
    [req.user.id, String(b.headline || '').slice(0, 120), String(b.bio || '').slice(0, 1000), JSON.stringify(arr(b.specialties)), JSON.stringify(arr(b.languages)), String(b.location || '').slice(0, 80), String(b.fee || '').slice(0, 60), b.accepting !== false]);
  res.json({ ok: true });
});

// Requests inbox: people asking to link, with what they chose to share.
practitionersRouter.get('/pro/requests', requirePro, async (req, res) => {
  const { rows } = await q(
    `SELECT l.id, l.message, l.shares, l.requested_at, u.id AS client_id, u.name FROM care_links l JOIN users u ON u.id = l.client_id
     WHERE l.pro_id = $1 AND l.status = 'requested' ORDER BY l.requested_at DESC`, [req.user.id]);
  const out = [];
  for (const r of rows) out.push({ id: r.id, clientId: r.client_id, name: r.name, message: r.message, shares: r.shares || {}, at: r.requested_at, shared: await sharedProfile(req.user.id, r.client_id, r.shares, false) });
  res.json({ requests: out });
});

practitionersRouter.post('/pro/requests/:id/decide', requirePro, async (req, res) => {
  const link = (await q("SELECT * FROM care_links WHERE id = $1 AND pro_id = $2 AND status = 'requested'", [req.params.id, req.user.id])).rows[0];
  if (!link) return res.status(404).json({ error: 'Request not found.' });
  const accept = req.body?.action === 'accept';
  await q(`UPDATE care_links SET status = $2, decided_at = now() WHERE id = $1`, [link.id, accept ? 'active' : 'declined']);
  res.json({ ok: true });
});

// Clients (active links).
practitionersRouter.get('/pro/clients', requirePro, async (req, res) => {
  const { rows } = await q(
    `SELECT l.id, l.shares, l.decided_at, u.id AS client_id, u.name FROM care_links l JOIN users u ON u.id = l.client_id
     WHERE l.pro_id = $1 AND l.status = 'active' ORDER BY u.name`, [req.user.id]);
  res.json({ clients: rows.map((r) => ({ linkId: r.id, clientId: r.client_id, name: r.name, shares: r.shares || {}, since: r.decided_at })) });
});

// Build the data a practitioner may see about a client, honouring the client's share choices.
export async function sharedProfile(proId, clientId, shares, record = true) {
  const s = shares || {};
  const prof = (await q('SELECT body_goal, body_detail, hard_periods, location, region, health_notes, diet, exercise, prefs FROM profiles WHERE user_id = $1', [clientId])).rows[0] || {};
  const out = { shares: s };
  if (s.profile) { out.bodyGoal = prof.body_goal; out.bodyDetail = prof.body_detail; out.healthNotes = prof.health_notes; }
  if (s.food) out.food = { diet: prof.diet, prefs: { howIEat: prof.prefs?.howIEat, allergies: prof.prefs?.allergies, cuisines: prof.prefs?.cuisines } };
  if (s.exercise) out.exercise = prof.exercise;
  if (s.hardPeriods) out.hardPeriods = prof.hard_periods;
  if (s.location) out.location = { city: prof.prefs?.city || prof.location, country: prof.prefs?.country || prof.region };
  if (s.growth) {
    try { const g = await growthSummary({ id: clientId, tz: 'UTC' }, lastCompletedMonday('UTC')); out.growth = { life: g.life, domains: Object.values(g.domains).map((d) => ({ id: d.id, label: d.label, score: d.score })) }; } catch { /* no data */ }
  }
  if (record) await logView(proId, clientId, s.growth ? 'plan progress' : s.wellbeing ? 'wellbeing' : 'profile');
  return out;
}

practitionersRouter.get('/pro/client/:id', requirePro, async (req, res) => {
  const link = (await q("SELECT * FROM care_links WHERE pro_id = $1 AND client_id = $2 AND status = 'active'", [req.user.id, req.params.id])).rows[0];
  if (!link) return res.status(404).json({ error: 'Not a client of yours.' });
  const u = (await q('SELECT name FROM users WHERE id = $1', [req.params.id])).rows[0];
  const notes = (await q('SELECT id, body, created_at, updated_at FROM care_notes WHERE link_id = $1 ORDER BY created_at DESC', [link.id])).rows;
  const plans = (await q("SELECT id, kind, title, status, updated_at FROM plan.plans WHERE owner_id = $1 AND pro_id = $2 ORDER BY updated_at DESC", [req.params.id, req.user.id])).rows;
  res.json({ clientId: Number(req.params.id), name: u?.name, linkId: link.id, ...(await sharedProfile(req.user.id, Number(req.params.id), link.shares)), notes, plans });
});

// Private notes (only the practitioner ever sees these).
practitionersRouter.post('/pro/client/:id/note', requirePro, async (req, res) => {
  const link = (await q("SELECT id FROM care_links WHERE pro_id = $1 AND client_id = $2 AND status = 'active'", [req.user.id, req.params.id])).rows[0];
  if (!link) return res.status(404).json({ error: 'Not a client of yours.' });
  const body = String(req.body?.body || '').slice(0, 4000);
  if (!body.trim()) return res.status(400).json({ error: 'Write a note first.' });
  const { rows } = await q('INSERT INTO care_notes (link_id, pro_id, body) VALUES ($1,$2,$3) RETURNING id, body, created_at', [link.id, req.user.id, body]);
  res.json({ note: rows[0] });
});

// Plan templates.
practitionersRouter.get('/pro/templates', requirePro, async (req, res) => {
  const { rows } = await q('SELECT id, kind, title, body, created_at FROM plan.templates WHERE pro_id = $1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ templates: rows });
});
practitionersRouter.post('/pro/templates', requirePro, async (req, res) => {
  const b = req.body || {};
  const kind = ['diet', 'exercise', 'mixed'].includes(b.kind) ? b.kind : 'diet';
  const title = String(b.title || '').trim().slice(0, 80);
  if (!title) return res.status(400).json({ error: 'Give the template a title.' });
  const { rows } = await q('INSERT INTO plan.templates (pro_id, kind, title, body) VALUES ($1,$2,$3,$4::jsonb) RETURNING id', [req.user.id, kind, title, JSON.stringify(b.body || {})]);
  res.json({ id: rows[0].id });
});

// Build/save a plan for a client (writes into the separate plan schema).
practitionersRouter.post('/pro/client/:id/plan', requirePro, async (req, res) => {
  const link = (await q("SELECT id FROM care_links WHERE pro_id = $1 AND client_id = $2 AND status = 'active'", [req.user.id, req.params.id])).rows[0];
  if (!link) return res.status(404).json({ error: 'Not a client of yours.' });
  const b = req.body || {};
  const kind = ['diet', 'exercise', 'mixed'].includes(b.kind) ? b.kind : 'diet';
  const { rows } = await q(
    `INSERT INTO plan.plans (owner_id, pro_id, kind, source, title, status, body) VALUES ($1,$2,$3,'practitioner',$4,'active',$5::jsonb) RETURNING id`,
    [req.params.id, req.user.id, kind, String(b.title || 'Your plan').slice(0, 80), JSON.stringify(b.body || {})]);
  await logView(req.user.id, Number(req.params.id), 'plan sent');
  await notify(Number(req.params.id), 'plan', `${req.user.name} sent you a new plan`, `"${String(b.title || 'Your plan').slice(0, 80)}" is ready. Open the Plan tab to see it.`);
  res.json({ id: rows[0].id });
});

// Psychologist wellbeing report (only if the client shares wellbeing).
practitionersRouter.get('/pro/client/:id/wellbeing', requirePro, async (req, res) => {
  const link = (await q("SELECT shares FROM care_links WHERE pro_id = $1 AND client_id = $2 AND status = 'active'", [req.user.id, req.params.id])).rows[0];
  if (!link) return res.status(404).json({ error: 'Not a client of yours.' });
  if (!link.shares?.wellbeing) return res.json({ shared: false });
  const notes = (await q('SELECT week_id, themes, sentiment FROM week_notes WHERE user_id = $1 ORDER BY week_id DESC LIMIT 8', [req.params.id])).rows;
  await logView(req.user.id, Number(req.params.id), 'wellbeing');
  res.json({ shared: true, weeks: notes.map((n) => ({ week: n.week_id, themes: n.themes, sentiment: num(n.sentiment) })) });
});

// Reviews shown on the practitioner's own profile, with reply and report.
practitionersRouter.get('/pro/reviews', requirePro, async (req, res) => {
  const { rows } = await q(
    `SELECT r.id, r.rating, r.body, r.reply, r.created_at,
            floor(EXTRACT(EPOCH FROM age(now(), l.requested_at))/604800)::int AS weeks
     FROM reviews r LEFT JOIN care_links l ON l.client_id = r.client_id AND l.pro_id = r.pro_id
     WHERE r.pro_id = $1 AND NOT r.hidden ORDER BY r.created_at DESC`, [req.user.id]);
  const dist = [0, 0, 0, 0, 0];
  rows.forEach((r) => { dist[r.rating - 1]++; });
  const st = await stats(req.user.id);
  res.json({ reviews: rows.map((r) => ({ id: r.id, rating: r.rating, body: r.body, reply: r.reply, weeks: r.weeks })), distribution: dist.reverse(), rating: st.rating, success: st.success, count: st.reviews });
});
practitionersRouter.post('/pro/reviews/:id/reply', requirePro, async (req, res) => {
  await q('UPDATE reviews SET reply = $3 WHERE id = $1 AND pro_id = $2', [req.params.id, req.user.id, String(req.body?.reply || '').slice(0, 600)]);
  res.json({ ok: true });
});
practitionersRouter.post('/pro/reviews/:id/report', requirePro, async (req, res) => {
  await q('UPDATE reviews SET reported = true, report_reason = $3 WHERE id = $1 AND pro_id = $2', [req.params.id, req.user.id, String(req.body?.reason || 'Reported by practitioner').slice(0, 200)]);
  res.json({ ok: true });
});

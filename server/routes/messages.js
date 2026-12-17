// The Messages hub: one place for care requests, chats with a linked practitioner,
// and system info notices. Only the two people on a care link can read its thread;
// the admin never reads message bodies (it can only see that a thread exists and flag it).
import { AsyncRouter } from '../lib/asyncRouter.js';
import { q } from '../db.js';
import { sharedProfile } from './practitioners.js';

export const messagesRouter = AsyncRouter();

const PRO_LABEL = { dietitian: 'Dietitian', nutritionist: 'Nutritionist', psychologist: 'Psychologist', counsellor: 'Counsellor' };
const kindOf = (prof) => (prof === 'psychologist' || prof === 'counsellor' ? 'psychologist' : 'dietitian');
// Show another person's avatar only if their visibility allows it for someone linked to them.
const avatarOk = (vis) => vis === 'everyone' || vis === 'care';

/** Drop a system info message into someone's hub. Safe to call from anywhere; never throws. */
export async function notify(userId, kind, title, body = '') {
  try { await q('INSERT INTO notices (user_id, kind, title, body) VALUES ($1,$2,$3,$4)', [userId, kind, String(title).slice(0, 120), String(body).slice(0, 1000)]); } catch { /* ignore */ }
}

// A care link the current user is on, with the other person's details. Null if not theirs.
async function myLink(userId, linkId) {
  const { rows } = await q(
    `SELECT l.id, l.status, l.shares, l.client_id, l.pro_id, l.message, l.requested_at, l.decided_at,
            c.name AS client_name, c.avatar AS client_avatar, c.avatar_vis AS client_vis,
            p.name AS pro_name, p.avatar AS pro_avatar, p.avatar_vis AS pro_vis, pr.profession
     FROM care_links l JOIN users c ON c.id = l.client_id JOIN users p ON p.id = l.pro_id
     LEFT JOIN practitioners pr ON pr.user_id = l.pro_id
     WHERE l.id = $1 AND (l.client_id = $2 OR l.pro_id = $2)`, [linkId, userId]);
  const l = rows[0];
  if (!l) return null;
  const iAmPro = l.pro_id === userId;
  return {
    ...l,
    iAmPro,
    otherName: iAmPro ? l.client_name : l.pro_name,
    otherAvatar: iAmPro ? (avatarOk(l.client_vis) ? l.client_avatar : null) : (avatarOk(l.pro_vis) ? l.pro_avatar : null),
    kind: kindOf(l.profession),
    proLabel: PRO_LABEL[l.profession] || 'Practitioner',
  };
}

// How far I have deleted a thread (hides messages up to that id). 0 if never.
async function myCut(userId, linkId) {
  const r = (await q('SELECT up_to_id FROM thread_deletes WHERE link_id = $1 AND user_id = $2', [linkId, userId])).rows[0];
  return r ? Number(r.up_to_id) : 0;
}

// ---- The inbox list ----
messagesRouter.get('/inbox', async (req, res) => {
  const me = req.user.id;
  // Care threads I am on (either side), plus my delete cut and the last/unread message.
  const links = (await q(
    `SELECT l.id, l.status, l.message, l.requested_at, l.decided_at,
            (l.client_id = $1) AS i_am_client,
            CASE WHEN l.client_id = $1 THEN p.name ELSE c.name END AS other_name,
            CASE WHEN l.client_id = $1 THEN (CASE WHEN p.avatar_vis IN ('everyone','care') THEN p.avatar END)
                 ELSE (CASE WHEN c.avatar_vis IN ('everyone','care') THEN c.avatar END) END AS other_avatar,
            pr.profession,
            COALESCE(d.up_to_id, 0) AS cut,
            (SELECT max(id) FROM messages m WHERE m.link_id = l.id) AS last_id,
            (SELECT max(created_at) FROM messages m WHERE m.link_id = l.id) AS last_at,
            (SELECT body FROM messages m WHERE m.link_id = l.id ORDER BY id DESC LIMIT 1) AS last_body,
            (SELECT count(*) FROM messages m WHERE m.link_id = l.id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread
     FROM care_links l
     JOIN users c ON c.id = l.client_id JOIN users p ON p.id = l.pro_id
     LEFT JOIN practitioners pr ON pr.user_id = l.pro_id
     LEFT JOIN thread_deletes d ON d.link_id = l.id AND d.user_id = $1
     WHERE (l.client_id = $1 OR l.pro_id = $1) AND l.status IN ('requested','active','ended')`, [me])).rows;

  const threads = [];
  for (const l of links) {
    const iAmPro = !l.i_am_client;
    const cut = Number(l.cut);
    const lastId = l.last_id ? Number(l.last_id) : 0;
    // A pending request always shows (until decided). Otherwise hide if I deleted past the last message.
    if (l.status !== 'requested' && cut > 0 && lastId <= cut) continue;
    const isIncomingRequest = l.status === 'requested' && iAmPro;
    const unread = lastId > cut ? Number(l.unread) : 0;
    threads.push({
      type: 'care', id: l.id, status: l.status,
      role: iAmPro ? 'pro' : 'client',
      request: l.status === 'requested',
      incoming: isIncomingRequest,
      other: l.other_name, avatar: l.other_avatar,
      proLabel: PRO_LABEL[l.profession] || 'Practitioner', kind: kindOf(l.profession),
      preview: l.status === 'requested' ? (iAmPro ? (l.message || 'Wants to work with you') : 'Waiting for them to accept') : (lastId > cut ? (l.last_body || '') : 'No messages yet'),
      unread: unread + (isIncomingRequest ? 1 : 0),
      at: l.last_at || l.decided_at || l.requested_at,
    });
  }

  const notices = (await q(
    'SELECT id, kind, title, body, created_at, read_at FROM notices WHERE user_id = $1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 100', [me])).rows;
  for (const n of notices) threads.push({
    type: 'notice', id: Number(n.id), kind: n.kind, title: n.title, preview: n.body.slice(0, 80),
    unread: n.read_at ? 0 : 1, at: n.created_at,
  });

  threads.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  res.json({ threads, unread: threads.reduce((s, t) => s + (t.unread || 0), 0) });
});

// Nav badge only.
messagesRouter.get('/inbox/unread', async (req, res) => {
  const me = req.user.id;
  const n = (await q('SELECT count(*)::int AS n FROM notices WHERE user_id = $1 AND deleted_at IS NULL AND read_at IS NULL', [me])).rows[0].n;
  const mm = (await q(
    `SELECT count(*)::int AS n FROM messages m JOIN care_links l ON l.id = m.link_id
     LEFT JOIN thread_deletes d ON d.link_id = l.id AND d.user_id = $1
     WHERE (l.client_id = $1 OR l.pro_id = $1) AND m.sender_id <> $1 AND m.read_at IS NULL AND m.id > COALESCE(d.up_to_id, 0)`, [me])).rows[0].n;
  const rq = (await q("SELECT count(*)::int AS n FROM care_links WHERE pro_id = $1 AND status = 'requested'", [me])).rows[0].n;
  res.json({ total: n + mm + rq });
});

// ---- One care thread ----
messagesRouter.get('/inbox/care/:linkId', async (req, res) => {
  const link = await myLink(req.user.id, Number(req.params.linkId));
  if (!link || !['requested', 'active', 'ended'].includes(link.status)) return res.status(404).json({ error: 'No conversation here.' });
  const cut = await myCut(req.user.id, link.id);
  await q('UPDATE messages SET read_at = now() WHERE link_id = $1 AND sender_id <> $2 AND read_at IS NULL', [link.id, req.user.id]);
  const after = Math.max(cut, Number(req.query.after) || 0);
  const msgs = (await q('SELECT id, sender_id, body, created_at, read_at FROM messages WHERE link_id = $1 AND id > $2 ORDER BY id LIMIT 300', [link.id, after])).rows;
  const out = {
    status: link.status, canSend: link.status === 'active',
    request: link.status === 'requested', incoming: link.status === 'requested' && link.iAmPro,
    other: link.otherName, avatar: link.otherAvatar, kind: link.kind, proLabel: link.proLabel,
    requestMessage: link.message || '',
    messages: msgs.map((m) => ({ id: Number(m.id), mine: m.sender_id === req.user.id, body: m.body, at: m.created_at, read: !!m.read_at })),
  };
  // A practitioner deciding on a request sees what the person chose to share.
  if (link.status === 'requested' && link.iAmPro) out.shared = await sharedProfile(req.user.id, link.client_id, link.shares, false);
  res.json(out);
});

messagesRouter.post('/inbox/care/:linkId/message', async (req, res) => {
  const link = await myLink(req.user.id, Number(req.params.linkId));
  if (!link) return res.status(404).json({ error: 'No conversation here.' });
  if (link.status !== 'active') return res.status(400).json({ error: 'You can message once the link is active.' });
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (!body) return res.status(400).json({ error: 'Write a message first.' });
  const { rows } = await q('INSERT INTO messages (link_id, sender_id, body) VALUES ($1,$2,$3) RETURNING id, created_at', [link.id, req.user.id, body]);
  res.json({ message: { id: Number(rows[0].id), mine: true, body, at: rows[0].created_at, read: false } });
});

// Practitioner accepts a request -> the thread becomes a live chat.
messagesRouter.post('/inbox/care/:linkId/accept', async (req, res) => {
  const link = await myLink(req.user.id, Number(req.params.linkId));
  if (!link || !link.iAmPro || link.status !== 'requested') return res.status(404).json({ error: 'Request not found.' });
  await q("UPDATE care_links SET status = 'active', decided_at = now() WHERE id = $1", [link.id]);
  await notify(link.client_id, 'system', `${req.user.name} accepted your request`, 'You can now message each other and share a plan in Messages.');
  res.json({ ok: true });
});

// Decline (practitioner) or withdraw (client) a pending request.
messagesRouter.post('/inbox/care/:linkId/decline', async (req, res) => {
  const link = await myLink(req.user.id, Number(req.params.linkId));
  if (!link || link.status !== 'requested') return res.status(404).json({ error: 'Request not found.' });
  await q("UPDATE care_links SET status = 'declined', decided_at = now() WHERE id = $1", [link.id]);
  res.json({ ok: true });
});

// Delete a thread from MY hub only. The messages stay (hidden from me) for retention.
messagesRouter.post('/inbox/care/:linkId/delete', async (req, res) => {
  const link = await myLink(req.user.id, Number(req.params.linkId));
  if (!link) return res.status(404).json({ error: 'No conversation here.' });
  const maxId = (await q('SELECT COALESCE(max(id),0) AS m FROM messages WHERE link_id = $1', [link.id])).rows[0].m;
  await q(
    `INSERT INTO thread_deletes (link_id, user_id, up_to_id, deleted_at) VALUES ($1,$2,$3, now())
     ON CONFLICT (link_id, user_id) DO UPDATE SET up_to_id = EXCLUDED.up_to_id, deleted_at = now()`, [link.id, req.user.id, maxId]);
  res.json({ ok: true });
});

// ---- Notices ----
messagesRouter.get('/inbox/notice/:id', async (req, res) => {
  const n = (await q('SELECT id, kind, title, body, created_at FROM notices WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL', [req.params.id, req.user.id])).rows[0];
  if (!n) return res.status(404).json({ error: 'Not found.' });
  await q('UPDATE notices SET read_at = now() WHERE id = $1 AND read_at IS NULL', [n.id]);
  res.json({ notice: { id: Number(n.id), kind: n.kind, title: n.title, body: n.body, at: n.created_at } });
});

messagesRouter.post('/inbox/notice/:id/delete', async (req, res) => {
  await q('UPDATE notices SET deleted_at = now() WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

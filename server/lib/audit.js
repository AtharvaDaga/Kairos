import { q } from '../db.js';

/** Writes one line to the admin activity log. actor can be a user row or a label like 'System'. */
export async function audit(actor, action, detail = '') {
  const isUser = actor && typeof actor === 'object';
  await q('INSERT INTO audit_log (actor_id, actor, action, detail) VALUES ($1, $2, $3, $4)', [
    isUser ? actor.id : null,
    isUser ? actor.name : String(actor || 'System'),
    action,
    String(detail).slice(0, 300),
  ]).catch(() => {});
}

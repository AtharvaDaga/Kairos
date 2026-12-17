// One-time codes for email verification and 2-step sign-in. Only hashes are stored.
import crypto from 'node:crypto';
import { q } from '../db.js';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const codeHash = (userId, code) => sha(`${userId}:${code}`);
export const TTL_MIN = { verify: 60 * 24, login: 10 };
const RESEND_AFTER_S = 30;
const MAX_ATTEMPTS = 5;

/** Makes a fresh 6-digit code (and a link token) for a person and purpose, replacing any older one. */
export async function issueCode(userId, purpose) {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const token = crypto.randomBytes(24).toString('base64url');
  await q(
    `INSERT INTO auth_codes (user_id, purpose, code_hash, token_hash, attempts, expires_at, created_at)
     VALUES ($1,$2,$3,$4,0, now() + ($5 || ' minutes')::interval, now())
     ON CONFLICT (user_id, purpose) DO UPDATE SET code_hash = EXCLUDED.code_hash, token_hash = EXCLUDED.token_hash,
       attempts = 0, expires_at = EXCLUDED.expires_at, created_at = now()`,
    [userId, purpose, codeHash(userId, code), sha(token), String(TTL_MIN[purpose])],
  );
  return { code, token };
}

/** Seconds a person must still wait before another code may be sent (0 = go ahead). */
export async function resendWait(userId, purpose) {
  const { rows } = await q(
    `SELECT GREATEST(0, ceil(extract(epoch FROM (created_at + ($3 || ' seconds')::interval - now()))))::int AS wait
     FROM auth_codes WHERE user_id = $1 AND purpose = $2`,
    [userId, purpose, String(RESEND_AFTER_S)],
  );
  return rows[0]?.wait || 0;
}

/** true when the code is right. Wrong guesses are counted; after 5 the code is thrown away. */
export async function checkCode(userId, purpose, code) {
  const { rows } = await q('SELECT * FROM auth_codes WHERE user_id = $1 AND purpose = $2 AND expires_at > now()', [userId, purpose]);
  const row = rows[0];
  if (!row) return false;
  if (row.attempts >= MAX_ATTEMPTS) return false;
  const ok = crypto.timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(codeHash(userId, String(code || '').replace(/\s/g, ''))));
  if (ok) {
    await q('DELETE FROM auth_codes WHERE user_id = $1 AND purpose = $2', [userId, purpose]);
    return true;
  }
  await q('UPDATE auth_codes SET attempts = attempts + 1 WHERE user_id = $1 AND purpose = $2', [userId, purpose]);
  return false;
}

/** The person a link token (from an email) or a 2-step challenge belongs to. */
export async function findByToken(purpose, token) {
  if (!token) return null;
  const { rows } = await q(
    `SELECT u.*, c.attempts FROM auth_codes c JOIN users u ON u.id = c.user_id
     WHERE c.purpose = $1 AND c.token_hash = $2 AND c.expires_at > now()`,
    [purpose, sha(String(token))],
  );
  return rows[0] || null;
}
export const dropCode = (userId, purpose) => q('DELETE FROM auth_codes WHERE user_id = $1 AND purpose = $2', [userId, purpose]);
export const attemptFail = (userId, purpose) => q('UPDATE auth_codes SET attempts = attempts + 1 WHERE user_id = $1 AND purpose = $2', [userId, purpose]);

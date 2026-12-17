// Locked out? Set a new password for any account straight in the database.
//   node scripts/reset-password.mjs you@example.com "a new password"
import 'dotenv/config';
import { pool } from '../server/db.js';
import { hashPassword } from '../server/auth.js';

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) {
  console.log('Usage: node scripts/reset-password.mjs <email> "<new password, 8+ characters>"');
  process.exit(1);
}
const { rowCount } = await pool.query('UPDATE users SET pass_hash = $2, must_change = false, active = true, email_verified = true, twofa = false WHERE lower(email) = lower($1)', [email, await hashPassword(password)]);
await pool.query('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE lower(email) = lower($1))', [email]);
console.log(rowCount ? `Password updated for ${email}. You can sign in now.` : `No account found for ${email}.`);
await pool.end();

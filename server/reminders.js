// Weekly "set your priorities" reminders. A timer checks every minute who is due.
//   Sunday 8 PM (default)  email asking for next week's priorities
//   Wednesday 6 PM         one last gentle email if this week still has none
//   9 PM (optional)        daily "tick your blocks" email
// If the app was closed at the time, the email goes out when it starts again (up to 2 days later).
import { q } from './db.js';
import { sendMail } from './mail.js';
import { weeklyEmail, lastChanceEmail, dailyEmail } from './lib/emailTemplates.js';
import { addDays, dowMon0, mondayOf, nowInTz, rangeLabel, weekTitle } from './lib/dates.js';
import { growthSummary, lastCompletedMonday } from './lib/growthSummary.js';
import { PRESET_PRIORITIES } from './growth/areas.js';

export const REMINDER_DEFAULTS = { weekly: true, day: 6, hour: 20, minute: 0, lastChance: true, popup: true, daily: false };

export async function emailDefaults() {
  const { rows } = await q("SELECT value FROM app_settings WHERE key = 'email_defaults'");
  return { ...REMINDER_DEFAULTS, ...(rows[0]?.value || {}) };
}

export async function reminderSettings(userId, defaults) {
  const { rows } = await q("SELECT value FROM user_settings WHERE user_id = $1 AND key = 'reminders'", [userId]);
  return { ...(defaults || (await emailDefaults())), ...(rows[0]?.value || {}) };
}

const appUrl = () => (process.env.APP_URL || `http://localhost:${process.env.PORT || 8787}`) + '/?go=priorities';
const sent = async (userId, weekId, kind) => (await q('SELECT 1 FROM reminders_log WHERE user_id = $1 AND week_id = $2 AND kind = $3', [userId, weekId, kind])).rowCount > 0;
const log = (userId, weekId, kind) => q('INSERT INTO reminders_log (user_id, week_id, kind) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, weekId, kind]);
const hasPriorities = async (userId, weekId) => (await q('SELECT 1 FROM weekly_priorities WHERE user_id = $1 AND week_id = $2', [userId, weekId])).rowCount > 0;
const failedAt = new Map();

export async function sendWeeklyFor(user, targetWeek) {
  const sum = await growthSummary(user, lastCompletedMonday(user.tz));
  const suggested = [];
  for (const f of sum.focus) {
    const p = PRESET_PRIORITIES.find((x) => x.area === f.areaId);
    if (p && !suggested.includes(p.title)) suggested.push(p.title);
  }
  const mail = weeklyEmail({
    name: user.name.split(' ')[0], weekTitle: weekTitle(targetWeek), range: rangeLabel(targetWeek),
    last: sum.hasAnyData ? { life: sum.life.score, domains: Object.values(sum.domains) } : null, suggested: suggested.slice(0, 3), url: appUrl(),
  });
  return sendMail({ to: user.email, ...mail });
}

export async function runReminders(now = new Date()) {
  const defaults = await emailDefaults();
  const { rows: users } = await q('SELECT * FROM users WHERE active');
  let count = 0;
  for (const u of users) {
    const st = await reminderSettings(u.id, defaults);
    const t = nowInTz(u.tz, now);
    const guard = async (key, fn) => {
      if (failedAt.get(key) && Date.now() - failedAt.get(key) < 30 * 60000) return;
      try { await fn(); count++; failedAt.delete(key); } catch (err) { failedAt.set(key, Date.now()); console.warn(`Reminder email failed for ${u.email}:`, err.message); }
    };

    if (st.weekly) {
      for (let back = 0; back <= 2; back++) {
        const date = addDays(t.date, -back);
        if (dowMon0(date) !== st.day) continue;
        if (back === 0 && t.minutes < st.hour * 60 + st.minute) continue;
        const target = st.day === 6 ? addDays(mondayOf(date), 7) : mondayOf(date);
        if (await sent(u.id, target, 'weekly') || await hasPriorities(u.id, target)) break;
        await guard(`w${u.id}${target}`, async () => { await sendWeeklyFor(u, target); await log(u.id, target, 'weekly'); });
        break;
      }
    }

    if (st.lastChance && ((t.dow === 2 && t.minutes >= 18 * 60) || t.dow === 3)) {
      const target = mondayOf(t.date);
      if (!(await sent(u.id, target, 'lastchance')) && !(await hasPriorities(u.id, target))) {
        await guard(`l${u.id}${target}`, async () => {
          await sendMail({ to: u.email, ...lastChanceEmail({ name: u.name.split(' ')[0], weekTitle: weekTitle(target), url: appUrl() }) });
          await log(u.id, target, 'lastchance');
        });
      }
    }

    if (st.daily && t.minutes >= 21 * 60 && t.minutes < 23 * 60) {
      const kind = `daily-${t.dow}`;
      const target = mondayOf(t.date);
      if (!(await sent(u.id, target, kind))) {
        const { rows } = await q("SELECT count(*)::int AS n FROM tasks WHERE user_id = $1 AND week_id = $2 AND day_index = $3 AND area IS NOT NULL AND status = 'planned'", [u.id, target, t.dow]);
        await guard(`d${u.id}${target}${t.dow}`, async () => {
          if (rows[0].n > 0) await sendMail({ to: u.email, ...dailyEmail({ name: u.name.split(' ')[0], waiting: rows[0].n, url: appUrl().replace('?go=priorities', '') }) });
          await log(u.id, target, kind);
        });
      }
    }
  }
  return count;
}

// Purge messages both people deleted more than 30 days ago, unless an admin flagged the thread.
// Also drop notices deleted more than 30 days ago.
export async function purgeDeleted() {
  await q(`DELETE FROM messages m USING care_links l
           WHERE m.link_id = l.id AND m.flagged = false
             AND (SELECT count(*) FROM thread_deletes d WHERE d.link_id = l.id AND d.up_to_id >= m.id AND d.deleted_at < now() - interval '30 days') = 2`);
  await q("DELETE FROM notices WHERE deleted_at IS NOT NULL AND deleted_at < now() - interval '30 days'");
}

export function startReminderLoop() {
  purgeDeleted().catch(() => {});
  setInterval(() => purgeDeleted().catch(() => {}), 6 * 60 * 60 * 1000);
  const tick = () => runReminders().catch((err) => console.warn('Reminder check failed:', err.message));
  setTimeout(tick, 20_000);
  return setInterval(tick, 60_000);
}

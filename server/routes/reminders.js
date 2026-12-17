import { AsyncRouter } from '../lib/asyncRouter.js';
import { q } from '../db.js';
import { reminderSettings, sendWeeklyFor, emailDefaults } from '../reminders.js';
import { targetWeekFor } from './plan.js';

export const remindersRouter = AsyncRouter();

remindersRouter.get('/reminders/settings', async (req, res) => {
  res.json({ settings: await reminderSettings(req.user.id), defaults: await emailDefaults(), timezone: req.user.tz });
});

remindersRouter.put('/reminders/settings', async (req, res) => {
  const b = req.body || {};
  const cur = await reminderSettings(req.user.id);
  const next = {
    weekly: typeof b.weekly === 'boolean' ? b.weekly : cur.weekly, lastChance: typeof b.lastChance === 'boolean' ? b.lastChance : cur.lastChance,
    popup: typeof b.popup === 'boolean' ? b.popup : cur.popup, daily: typeof b.daily === 'boolean' ? b.daily : cur.daily,
    day: Number.isInteger(b.day) && b.day >= 0 && b.day <= 6 ? b.day : cur.day, hour: Number.isInteger(b.hour) && b.hour >= 0 && b.hour <= 23 ? b.hour : cur.hour, minute: 0,
  };
  await q(`INSERT INTO user_settings (user_id, key, value) VALUES ($1,'reminders',$2::jsonb) ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`, [req.user.id, JSON.stringify(next)]);
  res.json({ settings: next });
});

// "Send me the weekly email now": useful to check that email is set up.
remindersRouter.post('/reminders/send-now', async (req, res) => {
  res.json(await sendWeeklyFor(req.user, targetWeekFor(req.user)));
});

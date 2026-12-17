import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { migrate } from './migrate.js';
import { authRouter, requireAuth, requireAdmin } from './auth.js';
import { coreRouter } from './routes/core.js';
import { growthRouter } from './routes/growth.js';
import { planRouter } from './routes/plan.js';
import { trackersRouter } from './routes/trackers.js';
import { adminRouter } from './routes/admin.js';
import { remindersRouter } from './routes/reminders.js';
import { careRouter } from './routes/care.js';
import { practitionersRouter } from './routes/practitioners.js';
import { messagesRouter } from './routes/messages.js';
import { startReminderLoop } from './reminders.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const app = express();
app.use(cors());
app.use(express.json({ limit: '16mb' }));

// Simple connectivity check (public).
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/admin', requireAuth, requireAdmin, adminRouter);
for (const r of [coreRouter, growthRouter, planRouter, trackersRouter, remindersRouter, careRouter, practitionersRouter, messagesRouter]) app.use('/api', requireAuth, r);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

// The built React app (npm run build) is served from here, so the desktop app,
// the email links and a plain browser all open the same thing.
const dist = path.join(here, '..', 'dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
});

export async function start() {
  try {
    await migrate();
  } catch (err) {
    console.error('Database setup failed (is Postgres running, and do the .env settings match?):', err.message);
  }
  const port = process.env.PORT || 8787;
  const server = app.listen(port, () => console.log(`Kairos API listening on http://localhost:${port}`));
  if (process.env.KAIROS_NO_REMINDERS !== '1') startReminderLoop();
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await start();

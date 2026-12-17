// Sends email. With SMTP settings in .env it really sends; without them every
// email is written to an "outbox" folder as an HTML file so you can see exactly
// what would have been sent (handy while setting things up).
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';

export const smtpConfigured = () => !!process.env.SMTP_HOST;
let transport = null;

function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

export const outboxDir = () => process.env.MAIL_OUTBOX_DIR || path.join(process.env.KAIROS_DATA_DIR || process.cwd(), 'outbox');
const from = () => process.env.MAIL_FROM || process.env.SMTP_USER || 'Kairos <no-reply@kairos.local>';

export async function sendMail({ to, subject, html, text }) {
  if (smtpConfigured()) {
    await getTransport().sendMail({ from: from(), to, subject, html, text });
    return { mode: 'smtp' };
  }
  const dir = outboxDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${String(to).replace(/[^a-z0-9@._-]/gi, '_')}.html`);
  console.log(`\n[Kairos mail] Saved instead of sent.\n  To: ${to}\n  Subject: ${subject}\n  File: ${file}\n`);
  return { mode: 'outbox', file };
}

export async function mailStatus() {
  return { configured: smtpConfigured(), host: process.env.SMTP_HOST || null, from: smtpConfigured() ? from() : null, outbox: smtpConfigured() ? null : outboxDir() };
}

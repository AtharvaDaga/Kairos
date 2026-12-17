// HTML for the emails. Plain inline styles so every mail client renders them.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const shell = (title, inner, footer) => `<!doctype html><html><body style="margin:0;background:#eef3f0;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#17231f">
<div style="max-width:560px;margin:0 auto;padding:28px 16px"><div style="background:#ffffff;border-radius:18px;border:1px solid #d5e2dc;overflow:hidden">
<div style="padding:16px 26px;background:#0f5444;color:#eafaf4;font-family:Georgia,serif;font-size:20px;letter-spacing:.02em">Kairos</div>
<div style="padding:26px"><h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:27px;line-height:1.15;color:#10281f">${esc(title)}</h1>${inner}</div>
<div style="padding:14px 26px;border-top:1px solid #e3ece7;font-size:11px;color:#66776f;line-height:1.5">${footer}</div></div></div></body></html>`;

const button = (url, label) => `<a href="${esc(url)}" style="display:inline-block;margin:18px 0 6px;padding:13px 26px;border-radius:12px;background:#1c7a62;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px">${esc(label)}</a>`;

export function weeklyEmail({ name, weekTitle, range, last, suggested = [], url }) {
  const doms = (last?.domains || []).filter((d) => d.score !== null).map((d) => {
    const dl = d.delta ? `<span style="color:${d.delta > 0 ? '#17805a' : '#c0344f'};font-size:12px">${d.delta > 0 ? '▲' : '▼'} ${Math.abs(d.delta)}</span>` : '';
    return `<tr><td style="padding:6px 0;border-top:1px solid #e3ece7;font-size:13px">${esc(d.label)}</td><td style="padding:6px 0;border-top:1px solid #e3ece7;text-align:right;font-size:13px"><b>${Math.round(d.score)}</b> ${dl}</td></tr>`;
  }).join('');
  const weak = (last?.domains || []).filter((d) => d.neglected)[0];
  const lastBlock = last && last.life !== null ? `<div style="margin:16px 0;padding:14px 16px;border:1px solid #d5e2dc;border-radius:14px;background:#f8fbf9">
<div style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#66776f">Last week</div>
<div style="margin:4px 0 8px;font-size:14px">Life score <b style="font-size:22px;font-family:Georgia,serif">${Math.round(last.life)}</b></div>
<table style="width:100%;border-collapse:collapse">${doms}</table>
${weak ? `<div style="margin-top:10px;padding:9px 11px;border-radius:10px;background:#fbf0dc;font-size:12px;line-height:1.5">${esc(weak.label)} has been slipping. Worth a place in this week's plan?</div>` : ''}</div>` : '';
  const chips = suggested.length ? `<div style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#66776f;margin-top:14px">Suggested for this week</div><div style="margin-top:6px">${suggested.map((s) => `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 12px;border-radius:999px;border:1px solid #1c7a62;background:#e6f3ee;font-size:12px">${esc(s)}</span>`).join('')}</div>` : '';
  const inner = `<p style="margin:0;font-size:14px;line-height:1.6">Hi ${esc(name)}, ${esc(weekTitle)} (${esc(range)}) is about to start. Take one minute to choose what matters most, and Alber will plan your meals, workouts, applications and study blocks around it.</p>${lastBlock}${chips}${button(url, 'Set my priorities →')}`;
  const text = `Hi ${name},\n\n${weekTitle} (${range}) is about to start. Set your priorities so Alber can plan your week:\n${url}\n`;
  return { subject: `Set your priorities for ${weekTitle}`, html: shell(`Set your priorities for ${weekTitle}`, inner, 'You get this because weekly check-ins are on for your account. Change the day or time in Kairos, under your name (top right) > Your account.'), text };
}

export function lastChanceEmail({ name, weekTitle, url }) {
  const inner = `<p style="margin:0;font-size:14px;line-height:1.6">Hi ${esc(name)}, it is midweek and ${esc(weekTitle)} still has no priorities. It still takes about a minute, and Alber can plan the rest of the week around them.</p>${button(url, 'Set priorities now →')}<p style="font-size:12px;color:#66776f;margin:8px 0 0">This is the last reminder for this week.</p>`;
  return { subject: `Last chance to set your priorities for ${weekTitle}`, html: shell('Still no priorities this week', inner, 'You get this because weekly check-ins are on for your account.'), text: `Hi ${name}, ${weekTitle} still has no priorities. Set them here: ${url}\n` };
}

export function dailyEmail({ name, waiting, url }) {
  const inner = `<p style="margin:0;font-size:14px;line-height:1.6">Hi ${esc(name)}, ${waiting} ${waiting === 1 ? 'block from today is' : 'blocks from today are'} still waiting for a tick. Mark each one Done, Partly or Skipped so your growth score stays honest. It takes about 30 seconds.</p>${button(url, 'Open today’s check-in →')}`;
  return { subject: `Today’s check-in: ${waiting} ${waiting === 1 ? 'block' : 'blocks'} to tick`, html: shell('Today’s check-in', inner, 'Daily check-in emails can be switched off in your reminder settings.'), text: `Hi ${name}, ${waiting} blocks from today still need a tick: ${url}\n` };
}

export function testEmail({ name }) {
  return { subject: 'Kairos test email', html: shell('Email is working', `<p style="margin:0;font-size:14px;line-height:1.6">Hi ${esc(name)}, this is a test message from your Kairos admin console. If you can read it, weekly reminders will reach people.</p>`, 'Sent from the Kairos admin console.'), text: 'Kairos test email: email is working.' };
}

const codeBox = (code) => `<div style="margin:16px 0;padding:14px 0;text-align:center;border:1px solid #d5e2dc;border-radius:14px;background:#f8fbf9;font-family:Consolas,Menlo,monospace;font-size:32px;letter-spacing:.35em;color:#10281f"><b>${esc(code)}</b></div>`;

export function verifyEmail({ name, code, url }) {
  const inner = `<p style="margin:0;font-size:14px;line-height:1.6">Hi ${esc(name)}, welcome to Kairos. Confirm that this email address is yours, either by pressing the button or by typing the code on the sign-in screen.</p>${button(url, 'Activate my account →')}<p style="margin:14px 0 0;font-size:12px;color:#66776f">Or use this code (valid for 24 hours):</p>${codeBox(code)}`;
  return { subject: 'Activate your Kairos account', html: shell('Confirm your email', inner, 'If you did not create a Kairos account you can ignore this message.'), text: `Hi ${name}, activate your Kairos account: ${url}\nOr type this code: ${code} (valid for 24 hours).\n` };
}

export function loginCodeEmail({ name, code }) {
  const inner = `<p style="margin:0;font-size:14px;line-height:1.6">Hi ${esc(name)}, here is your sign-in code. It works once and expires in 10 minutes.</p>${codeBox(code)}<p style="margin:0;font-size:12px;color:#66776f">If this was not you, someone knows your password. Change it after you sign in.</p>`;
  return { subject: `Your Kairos sign-in code: ${code}`, html: shell('Your sign-in code', inner, 'You get this because 2-step sign-in is on for your account. You can turn it off under your name (top right) > Your account.'), text: `Hi ${name}, your Kairos sign-in code is ${code}. It expires in 10 minutes.\n` };
}

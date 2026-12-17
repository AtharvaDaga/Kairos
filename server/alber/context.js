// Turns the planner's tasks into facts Alber can reason about: how busy a day
// is, where the free gaps are, whether a meal or a workout is planned, etc.

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function fmt(min) {
  if (min >= 1440) return '11:59 PM';
  const h = Math.floor(min / 60);
  const m = min % 60;
  const ap = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 || 12;
  return `${h12}${m ? ':' + String(m).padStart(2, '0') : ''} ${ap}`;
}

export function fmtDur(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

const MEAL_RE = /\b(breakfast|brunch|lunch|dinner|supper|meal|eat|snack|cook|cooking|tiffin)\b/i;
const MOVE_RE = /\b(gym|run|running|jog|yoga|workout|exercise|walk|swim|cycle|cycling|stretch|pilates|sport|football|cricket|badminton|training)\b/i;

export function normalizeTasks(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((t) => t && Number.isFinite(t.day) && Number.isFinite(t.start) && Number.isFinite(t.duration))
    .map((t) => ({
      title: String(t.title || 'Untitled').slice(0, 80),
      day: t.day,
      start: t.start,
      end: Math.min(1440, t.start + t.duration),
      duration: t.duration,
      category: t.category || 'work',
      priority: t.priority === true,
      notes: String(t.notes || '').slice(0, 160),
    }))
    .sort((a, b) => a.day - b.day || a.start - b.start);
}

/** Facts about one day. `from` limits the analysis to the part of the day still ahead. */
export function analyzeDay(tasks, day, from = 0, dayStart = 360, dayEnd = 1320) {
  const list = tasks.filter((t) => t.day === day);
  const upcoming = list.filter((t) => t.end > from);

  // Merge overlapping/touching blocks to get real busy time and gaps.
  const merged = [];
  for (const t of upcoming) {
    const s = Math.max(t.start, from);
    const last = merged[merged.length - 1];
    if (last && s <= last.end) last.end = Math.max(last.end, t.end);
    else merged.push({ start: s, end: t.end });
  }
  const busyMin = merged.reduce((n, b) => n + (b.end - b.start), 0);
  const longestBlock = merged.reduce((n, b) => Math.max(n, b.end - b.start), 0);

  const gaps = [];
  let cursor = Math.max(from, dayStart);
  for (const b of merged) {
    if (b.start - cursor >= 10) gaps.push({ start: cursor, end: b.start, len: b.start - cursor });
    cursor = Math.max(cursor, b.end);
  }
  // Time after the last task: free, but not "a break in the middle of the day".
  if (merged.length && dayEnd - cursor >= 10) gaps.push({ start: cursor, end: dayEnd, len: dayEnd - cursor, trailing: true });
  else if (!merged.length && dayEnd - cursor >= 10) gaps.push({ start: cursor, end: dayEnd, len: dayEnd - cursor });

  let backToBack = 0;
  for (let i = 1; i < upcoming.length; i++) {
    if (upcoming[i].start - upcoming[i - 1].end < 10 && upcoming[i].start >= from) backToBack++;
  }

  return {
    day,
    all: list,
    upcoming,
    busyMin,
    longestBlock,
    gaps,
    midGaps: gaps.filter((g) => !g.trailing),
    endsAt: merged.length ? merged[merged.length - 1].end : null,
    backToBack,
    hasMeal: list.some((t) => MEAL_RE.test(t.title) || t.category === 'personal' && MEAL_RE.test(t.notes)),
    hasMove: list.some((t) => MOVE_RE.test(t.title) || t.category === 'health'),
    priorities: list.filter((t) => t.priority),
    first: list[0]?.start ?? null,
    last: list.length ? Math.max(...list.map((t) => t.end)) : null,
  };
}

export function buildContext(body = {}) {
  const tasks = normalizeTasks(body.tasks);
  const startHour = Number.isInteger(body.startHour) ? body.startHour : 6;
  const endHour = Number.isInteger(body.endHour) ? body.endHour : 22;
  const nowMin = Number.isFinite(body.nowMin) ? body.nowMin : 12 * 60;
  const todayIndex = Number.isInteger(body.todayIndex) && body.todayIndex >= 0 && body.todayIndex <= 6 ? body.todayIndex : null;
  return {
    userName: String(body.userName || '').slice(0, 40),
    tasks,
    nowMin,
    todayIndex,
    dayStart: startHour * 60,
    dayEnd: endHour * 60,
    weekLabel: String(body.weekLabel || ''),
    growth: cleanGrowth(body.growth),
  };
}

// Growth facts come from the server (never from the browser), but keep them tidy anyway.
function cleanGrowth(g) {
  if (!g || g.hasData !== true) return null;
  const s = (v, n = 80) => String(v ?? '').slice(0, n);
  return {
    life: Number.isFinite(g.life) ? Math.round(g.life) : null,
    lifeDelta: Number.isFinite(g.lifeDelta) ? g.lifeDelta : null,
    domains: (g.domains || []).slice(0, 4).map((d) => ({ label: s(d.label, 20), score: Number.isFinite(d.score) ? Math.round(d.score) : null, delta: Number.isFinite(d.delta) ? d.delta : null, neglected: d.neglected === true })),
    focus: (g.focus || []).slice(0, 3).map((f) => ({ name: s(f.name, 40), reason: s(f.reason, 160) })),
    defer: (g.defer || []).slice(0, 3).map((x) => s(x, 40)),
    insights: (g.insights || []).slice(0, 3).map((x) => s(x, 80)),
    results: (g.results || []).slice(0, 2).map((x) => ({ title: s(x.title, 90), tip: s(x.tip, 200) })),
    priorities: Array.isArray(g.priorities) ? g.priorities.slice(0, 4).map((x) => s(x, 40)) : null,
  };
}

/** Plain-text schedule used inside the LLM prompt. */
export function describeGrowth(ctx) {
  const g = ctx.growth;
  if (!g) return '';
  const lines = [`Life score last week: ${g.life}${g.lifeDelta ? ` (${g.lifeDelta > 0 ? '+' : ''}${g.lifeDelta})` : ''}. Domains: ${g.domains.map((d) => `${d.label} ${d.score}${d.neglected ? ' (neglected)' : ''}`).join(', ')}.`];
  if (g.focus.length) lines.push(`Where to focus next: ${g.focus.map((f) => f.name).join(', ')}.`);
  if (g.results?.length) lines.push(`Effort versus results: ${g.results.map((r) => r.title).join('; ')}.`);
  if (g.priorities) lines.push(`This week's chosen priorities: ${g.priorities.join(', ') || 'none'}.`);
  return lines.join('\n');
}

export function describeSchedule(ctx) {
  if (!ctx.tasks.length) return 'The user has no tasks scheduled in the week they are viewing.';
  const lines = [];
  if (ctx.weekLabel) lines.push(`Week viewed: ${ctx.weekLabel}.`);
  if (ctx.todayIndex !== null) lines.push(`Today is ${DAY_NAMES[ctx.todayIndex]}; the time now is ${fmt(ctx.nowMin)}.`);
  for (let d = 0; d < 7; d++) {
    const list = ctx.tasks.filter((t) => t.day === d);
    if (!list.length) continue;
    const a = analyzeDay(ctx.tasks, d, 0, ctx.dayStart, ctx.dayEnd);
    lines.push(
      `${DAY_NAMES[d]} (${fmtDur(a.busyMin)} scheduled${a.backToBack ? `, ${a.backToBack} back-to-back` : ''}): ` +
        list
          .map((t) => `${fmt(t.start)}-${fmt(t.end)} ${t.title}${t.priority ? ' [PRIORITY]' : ''} (${t.category})`)
          .join('; '),
    );
  }
  return lines.join('\n');
}

export function systemPrompt(ctx) {
  const who = ctx.userName ? `The user's name is ${ctx.userName}. ` : '';
  return [
    'You are Alber, a warm, sharp and practical personal day coach inside Kairos, a weekly planner and growth tracker.',
    'You advise on food and nutrition, exercise and movement, energy, and how to manage a long, busy day.',
    who + 'Base your advice on their real schedule below: mention specific tasks and times, and use free gaps for meals, short walks and breaks.',
    'Style: friendly, direct, no fluff. Maximum 110 words. Plain text only (no markdown, no headings). Use short lines starting with "• " when listing.',
    'You are not a doctor: for medical issues, suggest seeing a professional. Never invent tasks that are not in the schedule.',
    '',
    'SCHEDULE:',
    describeSchedule(ctx),
    ...(ctx.growth ? ['', 'GROWTH (scored from their own logged activity):', describeGrowth(ctx)] : []),
  ].join('\n');
}

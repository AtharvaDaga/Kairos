// The auto-plan engine. Pure functions: no database, no network. It turns
//   (your fixed commitments + ranked weekly priorities + diet/exercise profile)
// into a proposed week: study/work blocks, workouts, a meal plan and a shopping list.
// Nothing here touches your calendar; the app shows the result as a draft you accept.

import { mealPicker, shakeName } from './meals.js';

export const WAKING = 112; // 16 waking hours x 7 days
export const RANK_SHARES = [3, 2, 1.5, 1]; // rank 1 gets 3 shares, rank 2 gets 2, ...
const WIN_START = 7 * 60;
const WIN_END = 21 * 60 + 30;
const BUFFER = 10;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DEEP = new Set(['uni', 'study', 'proj', 'search']);
const SKIP_BLOCKS = new Set(['diet', 'sleep']); // tracked daily, never a calendar block
const EVENT_RE = /dinner|birthday|party|wedding|date night|celebrat/i;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round15 = (m) => Math.round(m / 15) * 15;
const hoursOf = (min) => min / 60;
const r1 = (n) => Math.round(n * 10) / 10;

export function shares(n) {
  return Array.from({ length: n }, (_, i) => RANK_SHARES[i] ?? 1);
}

/** How many hours the priorities can take. Depends on the week type and energy. */
export function suggestBudget({ fixedHours = 0, healthHours = 14, energy = 'medium', weekType = 'normal' }) {
  let share = 0.5;
  if (energy === 'low') share -= 0.1;
  if (energy === 'high') share += 0.1;
  if (weekType === 'busy') share += 0.05;
  if (weekType === 'light') share -= 0.1;
  const free = Math.max(0, WAKING - fixedHours - healthHours);
  return Math.min(40, Math.max(2, Math.round(free * clamp(share, 0.3, 0.65))));
}

/** Splits the budget by rank shares (3 : 2 : 1.5 : 1), in half-hour steps. */
export function splitHours(count, budget) {
  const s = shares(count);
  const total = s.reduce((a, b) => a + b, 0);
  const raw = s.map((x) => Math.max(1, Math.round((budget * x) / total * 2) / 2));
  const diff = budget - raw.reduce((a, b) => a + b, 0);
  if (raw.length) raw[0] = Math.max(1, raw[0] + diff);
  return raw;
}

class Cal {
  constructor(fixed, now) {
    this.busy = Array.from({ length: 7 }, () => []);
    for (const t of fixed) this.add(t.day, t.start, t.start + t.duration);
    this.now = now; // { dayIndex, minutes } when planning the current week
  }
  add(day, s, e) { this.busy[day].push({ s, e }); }
  merged(day) {
    const list = this.busy[day].slice().sort((a, b) => a.s - b.s);
    const out = [];
    for (const b of list) {
      const last = out[out.length - 1];
      if (last && b.s <= last.e) last.e = Math.max(last.e, b.e);
      else out.push({ ...b });
    }
    return out;
  }
  loadMin(day) {
    return this.merged(day).reduce((n, b) => n + Math.max(0, Math.min(b.e, WIN_END + 120) - Math.max(b.s, 0)), 0);
  }
  /** Free gaps in the planning window, keeping a small buffer next to other blocks. */
  free(day, lo = WIN_START, hi = WIN_END) {
    let from = lo;
    if (this.now && day === this.now.dayIndex) from = Math.max(from, round15(this.now.minutes + 30));
    if (this.now && day < this.now.dayIndex) return [];
    const gaps = [];
    let cursor = from;
    for (const b of this.merged(day)) {
      if (b.e <= from) { cursor = Math.max(cursor, b.e + BUFFER); continue; }
      const end = Math.min(hi, b.s - BUFFER);
      if (end - cursor >= 15) gaps.push({ s: cursor, e: end });
      cursor = Math.max(cursor, b.e + BUFFER);
      if (cursor >= hi) break;
    }
    if (hi - cursor >= 15) gaps.push({ s: cursor, e: hi });
    return gaps;
  }
  /** Every start time (every 30 min, plus the gap edges) where `dur` minutes fit. */
  candidates(day, dur, lo, hi) {
    const out = [];
    for (const g of this.free(day, lo, hi)) {
      const starts = new Set([g.s, g.e - dur]);
      for (let s = Math.ceil(g.s / 30) * 30; s + dur <= g.e; s += 30) starts.add(s);
      for (const s of starts) if (s >= g.s && s + dur <= g.e) out.push(s);
    }
    return out;
  }
}

/** Best score over every time of day the person said suits hard work (a single word or a list). */
function timeScore(start, end, prefs) {
  const list = Array.isArray(prefs) ? prefs : [prefs];
  return Math.max(...list.map((p) => timeScoreOne(start, end, p)));
}
function timeScoreOne(start, end, pref) {
  let s = 0;
  if (pref === 'afternoon') s = start >= 780 && end <= 1050 ? 3 : start < 720 ? 1.5 : 0;
  else if (pref === 'evening') s = start >= 1020 ? 3 : start >= 780 ? 1.5 : 0;
  else s = start >= 480 && start < 720 ? 3 : start >= 420 && start < 480 ? 1 : start >= 720 && start < 840 ? 1.5 : start >= 1080 ? -1 : 0;
  if (start < 810 && end > 750) s -= 2.5; // lunch time
  if (start < 1200 && end > 1140) s -= 2.5; // dinner time
  if (end > 1260) s -= 3;
  return s;
}

function chunkTitle(p, area, i, n, roles) {
  if (area === 'search') return roles ? `Apply: ${roles} ${roles === 1 ? 'role' : 'roles'}` : 'Job search';
  if (area === 'net') return i === 0 ? `${p.title}: messages` : `${p.title}: coffee chat or call`;
  return n > 1 && DEEP.has(area) ? `${p.title}` : p.title;
}

const catOf = (area, domain) => (domain === 'per' ? (area === 'cook' ? 'personal' : 'health') : domain === 'pro' ? (area === 'job' ? 'work' : 'focus') : 'personal');

/**
 * input = {
 *   fixed: [{day,start,duration,title,area}],           // everything already in the week (not from an old plan)
 *   priorities: [{id,title,area,areaKind,hours,days,minutes,rank,deadline?:{day,end,title}}],
 *   areas: { [id]: {domain,kind,target} },
 *   prefs: { energy, weekType, bestTime },
 *   profile: { diet, exercise },
 *   followUps: [{title, day|null, area}],
 *   now: { dayIndex, minutes } | null,
 * }
 */
export function generatePlan(input) {
  const fixed = (input.fixed || []).filter((t) => Number.isFinite(t.day) && t.duration > 0);
  const priorities = (input.priorities || []).slice().sort((a, b) => a.rank - b.rank);
  const areas = input.areas || {};
  const prefs = { energy: 'medium', weekType: 'normal', bestTime: ['morning'], ...(input.prefs || {}) };
  prefs.bestTime = (Array.isArray(prefs.bestTime) ? prefs.bestTime : [prefs.bestTime]).filter(Boolean);
  if (!prefs.bestTime.length) prefs.bestTime = ['morning'];
  const likes = (t) => prefs.bestTime.includes(t);
  const mealsOn = prefs.include?.meals !== false;
  const exerciseOn = prefs.include?.exercise !== false;
  const diet = input.profile?.diet || {};
  const ex = input.profile?.exercise || { daysMin: 3, daysMax: 4, sessionMin: 45, access: ['gym', 'outdoor'], goal: 'strength' };
  const cal = new Cal(fixed, input.now || null);
  const blocks = [];
  const unplaced = [];
  let seq = 0;
  const mk = (b) => {
    const area = b.area || null;
    const domain = area ? areas[area]?.domain : null;
    const block = { id: `plan-${Date.now().toString(36)}-${seq++}`, category: b.category || catOf(area, domain), ...b };
    cal.add(block.day, block.start, block.start + block.duration);
    blocks.push(block);
    return block;
  };

  const fixedHours = r1(hoursOf(fixed.reduce((n, t) => n + t.duration, 0)));
  const deadlineDays = new Set((input.deadlines || []).map((d) => d.day));
  const eventDays = new Set();
  for (const t of fixed) if (EVENT_RE.test(t.title || '') && t.start >= 1050) eventDays.add(t.day);

  // ---------- 1. priority blocks ----------
  const sizable = priorities.filter((p) => !SKIP_BLOCKS.has(p.area) && p.areaKind !== 'days');
  const daily = priorities.filter((p) => !SKIP_BLOCKS.has(p.area) && p.areaKind === 'days');
  const order = sizable.slice().sort((a, b) => {
    const da = a.deadline ? a.deadline.day : 99;
    const db = b.deadline ? b.deadline.day : 99;
    return da - db || a.rank - b.rank;
  });
  const appsTarget = {};
  for (const p of order) {
    const hours = Math.max(0.5, Number(p.hours) || 1);
    const deep = DEEP.has(p.area);
    const n = clamp(Math.round(hours / (deep ? 2 : 1)), 1, 7);
    const roles = p.area === 'search' ? Math.max(1, Math.floor(hours * 0.75)) : 0;
    appsTarget[p.id] = roles;
    const chunkMin = [];
    let left = Math.round(hours * 60);
    for (let i = 0; i < n; i++) {
      const m = i === n - 1 ? left : round15((hours * 60) / n);
      chunkMin.push(clamp(m, 15, 240));
      left -= m;
    }
    const usedDays = new Map();
    const domain = areas[p.area]?.domain;
    let rolesLeft = roles;
    chunkMin.forEach((dur, i) => {
      let best = null;
      for (let d = 0; d < 7; d++) {
        if (p.deadline && d > p.deadline.day) continue;
        const pref = domain === 'soc' ? ['evening'] : prefs.bestTime;
        const hi = p.deadline && d === p.deadline.day ? Math.min(WIN_END, p.deadline.end) : WIN_END;
        for (const s of cal.candidates(d, dur, WIN_START, hi)) {
          let score = timeScore(s, s + dur, pref) - 0.35 * hoursOf(cal.loadMin(d));
          if (usedDays.get(d)) score -= 2.5;
          if (d >= 5 && domain === 'pro') score -= 0.8;
          if (d >= 5 && domain === 'soc') score += 1.5;
          if (eventDays.has(d) && s + dur > 1050) score -= 4;
          if (p.deadline) score += 0.2 * (p.deadline.day - d);
          if (!best || score > best.score + 1e-9) best = { d, s, score };
        }
      }
      if (!best) { unplaced.push({ id: p.id, title: p.title, hours: r1(hoursOf(dur)) }); return; }
      usedDays.set(best.d, true);
      const rolesNow = p.area === 'search' ? Math.max(1, Math.round(rolesLeft / (chunkMin.length - i))) : 0;
      rolesLeft -= rolesNow;
      const why = p.deadline && best.d <= p.deadline.day
        ? `Placed ahead of the ${p.deadline.title || 'deadline'} (${DAY3[p.deadline.day]})`
        : best.s < 720 && likes('morning') ? 'Morning slot, when you finish most'
        : cal.loadMin(best.d) < 360 ? 'A lighter day with a real gap' : 'Best free gap left this week';
      mk({ day: best.d, start: best.s, duration: dur, title: chunkTitle(p, p.area, i, chunkMin.length, rolesNow), area: p.area, priorityId: p.id, reason: why });
    });
  }

  // daily micro-habits as priorities (e.g. meditation 7 days x 15 min)
  for (const p of daily) {
    const days = clamp(Math.round(p.days || areas[p.area]?.target || 7), 1, 7);
    const dur = clamp(round15(p.minutes || 15), 15, 90);
    let placed = 0;
    for (let d = 0; d < 7 && placed < days; d++) {
      const cands = cal.candidates(d, dur, 6 * 60 + 30, 10 * 60);
      const s = cands.length ? cands[0] : cal.candidates(d, dur, 1230 - 120, 1290)[0];
      if (s === undefined) continue;
      mk({ day: d, start: s, duration: dur, title: p.title, area: p.area, priorityId: p.id, reason: 'Same time every day builds the habit' });
      placed++;
    }
    if (placed < days) unplaced.push({ id: p.id, title: p.title, hours: r1(((days - placed) * dur) / 60) });
  }

  // follow-ups from your trackers
  for (const f of input.followUps || []) {
    const days = Number.isInteger(f.day) ? [f.day] : [0, 1, 2, 3, 4];
    for (const d of days) {
      const s = cal.candidates(d, 15, 14 * 60, 17 * 60 + 30)[0];
      if (s === undefined) continue;
      mk({ day: d, start: s, duration: 15, title: `Follow up: ${f.title}`.slice(0, 60), area: f.area || 'search', reason: 'A tracker follow-up is due', category: 'focus' });
      break;
    }
  }

  const prioMin = blocks.reduce((n, b) => n + b.duration, 0);
  const prioHours = r1(hoursOf(prioMin));

  // ---------- 2. workouts ----------
  const exTarget = Math.round(areas.ex?.target ?? 3);
  const freeAfterFixed = WAKING - fixedHours;
  const heavy = prefs.weekType === 'busy' || prioHours >= 0.4 * freeAfterFixed;
  const minDays = Math.max(1, (ex.daysMin ?? 3) - (heavy ? 1 : 0));
  let nSessions = clamp(heavy ? exTarget - 1 : exTarget, 2, Math.max(2, ex.daysMax ?? 4));
  nSessions = Math.max(Math.min(nSessions, exTarget), Math.min(minDays, exTarget));
  if (!exerciseOn) nSessions = 0;
  const gym = (ex.access || []).includes('gym');
  const outdoor = (ex.access || []).includes('outdoor');
  const strengthNames = gym ? ['Push · Gym', 'Legs · Gym', 'Pull · Gym', 'Full body · Gym'] : ['Bodyweight A', 'Bodyweight B', 'Bodyweight C', 'Bodyweight D'];
  const cardioName = outdoor ? 'Run · 5k' : 'Cardio · 30 min';
  const cardioCount = nSessions >= 3 ? (['fitness', 'lose_weight'].includes(ex.goal) ? 2 : 1) : 0;
  const names = [];
  for (let i = 0; i < nSessions - cardioCount; i++) names.push(strengthNames[i % strengthNames.length]);
  for (let i = 0; i < cardioCount; i++) names.push(cardioName);

  const todayIdx = input.now ? input.now.dayIndex : 0;
  const chosen = [];
  const sessions = [];
  const sMin = clamp(round15(ex.sessionMin || 45), 15, 120);
  const dayLoad = (d) => hoursOf(cal.loadMin(d));
  const tryDays = Array.from({ length: 7 }, (_, d) => d).filter((d) => d >= todayIdx);
  const rank = (d) => {
    const dist = chosen.length ? Math.min(...chosen.map((c) => Math.abs(c - d))) : 3;
    return Math.min(dist, 3) * 2 - dayLoad(d) / 3 - (deadlineDays.has(d) ? 3 : 0) - (eventDays.has(d) ? 6 : 0) + (d >= 5 ? 0.6 : 0);
  };
  const remaining = names.slice();
  const cardioFirstWeekend = () => remaining.findIndex((n) => n === cardioName);
  let guard = 0;
  while (remaining.length && guard++ < 20) {
    const options = tryDays.filter((d) => !chosen.includes(d)).sort((a, b) => rank(b) - rank(a));
    let done = false;
    for (const d of options) {
      const evening = cal.candidates(d, sMin, 17 * 60, 20 * 60 + 30);
      const morning = cal.candidates(d, sMin, 6 * 60 + 30, 9 * 60);
      const any = cal.candidates(d, sMin, 14 * 60, 20 * 60 + 30);
      const slot = (likes('morning') && d >= 5 ? morning[0] : undefined) ?? evening[0] ?? morning[0] ?? any[0];
      if (slot === undefined) continue;
      // weekend days take the cardio session when there is one
      let ni = 0;
      if (d >= 5) { const ci = cardioFirstWeekend(); if (ci >= 0) ni = ci; }
      const name = remaining.splice(ni, 1)[0];
      const b = mk({ day: d, start: slot, duration: sMin, title: name, area: 'ex', reason: slot >= 1020 ? 'Free gap after your day, well before bed' : 'Free morning slot', category: 'health', kind: 'session' });
      chosen.push(d);
      sessions.push({ day: d, name, start: slot, duration: sMin, reason: b.reason });
      done = true;
      break;
    }
    if (!done) { unplaced.push({ id: 'ex', title: `Workout: ${remaining[0]}`, hours: r1(sMin / 60) }); remaining.shift(); }
  }
  sessions.sort((a, b) => a.day - b.day);

  // ---------- 3. recovery: walks, stretches, rest ----------
  const sessionDays = new Set(sessions.map((s) => s.day));
  const prioByDay = (d) => blocks.filter((b) => b.day === d && !b.kind && b.area !== 'cook').reduce((n, b) => n + b.duration, 0);
  const movement = [];
  let micro = 0;
  for (let d = 0; d < 7; d++) {
    if (d < todayIdx && input.now) { movement.push({ day: d, type: 'past' }); continue; }
    if (sessionDays.has(d)) { const s = sessions.find((x) => x.day === d); movement.push({ day: d, type: 'session', name: s.name, start: s.start, duration: s.duration, reason: s.reason }); continue; }
    if (eventDays.has(d)) { movement.push({ day: d, type: 'rest', name: 'Rest', reason: 'Recovery day' }); continue; }
    let item = null;
    if (deadlineDays.has(d) && micro < 3) {
      const s = cal.candidates(d, 15, 7 * 60 + 30, 10 * 60)[0];
      if (s !== undefined) item = { name: 'Stretch · 10 min', start: s, duration: 15, reason: 'Deadline day: keep it light' };
    } else if (prioByDay(d) >= 180 && micro < 3) {
      const s = cal.candidates(d, 30, 13 * 60, 17 * 60 + 30)[0];
      if (s !== undefined) item = { name: 'Walk · 20 min', start: s, duration: 30, reason: 'Heavy study day: a screen break' };
    } else if (d === 6 && micro < 3) {
      const s = cal.candidates(d, 30, 9 * 60, 18 * 60)[0];
      if (s !== undefined) item = { name: 'Walk + stretch', start: s, duration: 30, reason: 'Easy day' };
    }
    if (item && exerciseOn) {
      micro++;
      mk({ day: d, start: item.start, duration: item.duration, title: item.name, area: null, reason: item.reason, category: 'health', kind: 'walk' });
      movement.push({ day: d, type: 'walk', ...item });
    } else {
      movement.push({ day: d, type: 'rest', name: 'Rest', reason: 'Recovery day' });
    }
  }

  // ---------- 4. meal prep block ----------
  let prepDay = null;
  const prepOptions = mealsOn ? [5, 6].filter((d) => d >= todayIdx && !eventDays.has(d)) : [];
  if (prepOptions.length) {
    prepOptions.sort((a, b) => cal.loadMin(a) - cal.loadMin(b) || a - b);
    for (const d of prepOptions) {
      const s = cal.candidates(d, 120, 9 * 60 + 30, 17 * 60)[0];
      if (s !== undefined) {
        mk({ day: d, start: s, duration: 120, title: 'Meal prep', area: 'cook', reason: 'Lightest weekend day: cook once, eat all week', category: 'personal', kind: 'prep' });
        prepDay = d;
        break;
      }
    }
  }

  // ---------- 5. meal plan ----------
  const pick = mealPicker(diet);
  const days = [];
  const ingCount = new Map();
  const shopDay = prepDay ?? 5;
  for (let d = 0; d < 7; d++) {
    const dayFixed = fixed.filter((t) => t.day === d);
    const shiftMin = dayFixed.filter((t) => t.area === 'job' || /shift|part-?time|\bjob\b|\bwork\b/i.test(t.title || '')).reduce((n, t) => n + t.duration, 0);
    const lecture = dayFixed.some((t) => t.area === 'uni' || /lecture|class|seminar/i.test(t.title || ''));
    const eventTask = dayFixed.find((t) => EVENT_RE.test(t.title || '') && t.start >= 1050);
    const isShift = shiftMin >= 240;
    const isDeadline = deadlineDays.has(d);
    const isStudy = prioByDay(d) >= 180;
    const loadH = dayLoad(d);
    let type = 'standard';
    let label = 'Standard';
    if (eventTask) { type = 'event'; label = 'Event'; }
    else if (isDeadline) { type = 'deadline'; label = 'Deadline'; }
    else if (prepDay === d) { type = 'prep'; label = 'Prep day'; }
    else if (isShift) { type = 'shift'; label = lecture ? 'Shift + lecture' : 'Shift'; }
    else if (isStudy) { type = 'study'; label = 'Study day'; }
    else if (d === 6) { type = 'rest'; label = 'Rest'; }
    else if (loadH <= 3) { type = 'light'; label = 'Light day'; }
    else if (loadH >= 7) { type = 'busy'; label = 'Busy'; }
    const heavyDay = ['shift', 'deadline', 'study', 'busy'].includes(type);
    const sess = sessions.find((s) => s.day === d);

    const breakfast = pick('breakfast', heavyDay ? 'quick' : 'standard', d);
    let lunch;
    if (type === 'prep') lunch = { name: 'Meal prep · 2 h', tag: 'packed', ing: [] };
    else if (type === 'shift' || type === 'study') lunch = pick('lunch', 'packed', d);
    else if (type === 'deadline') lunch = pick('lunch', 'quick', d);
    else lunch = pick('lunch', 'standard', d);
    let dinner;
    if (type === 'event') dinner = { name: `Out: ${eventTask.title}`.slice(0, 48), tag: 'standard', ing: [] };
    else if (type === 'deadline') dinner = pick('dinner', 'nocook', d);
    else if (heavyDay) dinner = d % 2 === 0 ? pick('dinner', 'quick', d) : pick('dinner', 'batch', d);
    else if (d === 6) dinner = pick('dinner', 'batch', d);
    else dinner = pick('dinner', 'standard', d);
    const workoutWord = sess ? (/^(run|cardio)/i.test(sess.name) ? 'run' : /bodyweight/i.test(sess.name) ? 'workout' : 'gym') : '';
    const snack = sess
      ? { name: shakeName(diet, workoutWord), tag: 'fuel', ing: diet.highProtein === false ? ['bananas', 'greek yogurt'] : ['protein powder', diet.style === 'vegan' ? 'oat milk' : 'milk'] }
      : pick('snack', 'standard', d);
    const meals = { breakfast, lunch, dinner, snack };
    for (const m of Object.values(meals)) for (const i of m.ing || []) ingCount.set(i, (ingCount.get(i) || 0) + 1);
    days.push({ day: d, type, label, meals });
  }
  const shopping = [...ingCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14).map(([name, count]) => ({ name, count }));

  // ---------- 6. numbers and explanations ----------
  const healthMin = blocks.filter((b) => b.kind).reduce((n, b) => n + b.duration, 0);
  const healthHours = r1(hoursOf(healthMin) + 7);
  const prioOnly = r1(hoursOf(blocks.filter((b) => !b.kind).reduce((n, b) => n + b.duration, 0)));
  const capacity = {
    waking: WAKING,
    fixed: fixedHours,
    priorities: prioOnly,
    health: healthHours,
    free: Math.max(0, r1(WAKING - fixedHours - prioOnly - healthHours)),
  };

  const heavyDays = days.filter((x) => ['shift', 'deadline', 'study', 'busy'].includes(x.type)).map((x) => DAY3[x.day]);
  const reasons = [];
  if (heavyDays.length) reasons.push(`${heavyDays.join(', ')} ${heavyDays.length === 1 ? 'is' : 'are'} heavy, so breakfasts and dinners are quick and lunches are packed.`);
  if (prepDay !== null) reasons.push(`${DAYS[prepDay]} is your lightest weekend day, so it holds the 2 hour meal prep that feeds the heavy days.`);
  if (exerciseOn) reasons.push('Workouts sit in real gaps, never in the last 3 hours before bed and never back to back.');
  else reasons.push('Exercise is switched off for this plan, so no workouts or walks were added.');
  if (!mealsOn) reasons.push('Meals are switched off for this plan, so no meal plan, prep block or shopping list was made.');
  if (heavy && nSessions < exTarget) reasons.push(`Your target is ${exTarget} sessions; this is a heavy week, so I planned ${nSessions}. Rest counts.`);
  if (eventDays.size) reasons.push(`${[...eventDays].map((d) => DAYS[d]).join(' and ')} has a dinner event, so it is a rest day.`);
  if (unplaced.length) reasons.push(`I could not fit ${unplaced.map((u) => `${u.hours} h of ${u.title}`).join(', ')}. Free some time or lower the hours.`);

  const tasks = {
    applications: Object.values(appsTarget).reduce((a, b) => a + b, 0),
    followUps: (input.followUps || []).length,
  };
  return {
    capacity, blocks: blocks.sort((a, b) => a.day - b.day || a.start - b.start), unplaced, reasons,
    workouts: { sessions: nSessions, target: exTarget, movement, heavy },
    meals: mealsOn ? { days, prepDay, shopDay, shopping } : { days: [], prepDay: null, shopDay: null, shopping: [], off: true }, tasks,
    summary: { blocks: blocks.length, meals: mealsOn ? days.length * 4 : 0, sessions: sessions.length, walks: micro },
  };
}

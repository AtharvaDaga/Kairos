// Alber's built-in coach. No AI model, no internet, no cost: it reads the
// schedule and answers from solid, general food / movement / time-management
// guidance. It is used when Ollama isn't available, and it is the reason
// Alber always works out of the box.

import { analyzeDay, fmt, fmtDur, DAY_NAMES } from './context.js';

const has = (s, re) => re.test(s);

function focusDay(ctx) {
  if (ctx.todayIndex !== null) return { day: ctx.todayIndex, today: true };
  // Not looking at the current week: use the busiest day instead.
  let best = 0;
  let bestBusy = -1;
  for (let d = 0; d < 7; d++) {
    const a = analyzeDay(ctx.tasks, d, 0, ctx.dayStart, ctx.dayEnd);
    if (a.busyMin > bestBusy) { bestBusy = a.busyMin; best = d; }
  }
  return { day: best, today: false };
}

function dayWord(f) { return f.today ? 'today' : DAY_NAMES[f.day]; }

function greeting(ctx) {
  const h = Math.floor(ctx.nowMin / 60);
  const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  return ctx.userName ? `${part}, ${ctx.userName}` : part;
}

function briefing(ctx) {
  if (!ctx.tasks.length) {
    return `${greeting(ctx)}! Nothing is scheduled in this week yet. Add a few tasks and I will help you balance the day: when to eat, when to move, and where to breathe.`;
  }
  const f = focusDay(ctx);
  const from = f.today ? ctx.nowMin : 0;
  const a = analyzeDay(ctx.tasks, f.day, from, ctx.dayStart, ctx.dayEnd);
  const w = dayWord(f);
  if (!a.upcoming.length) {
    return f.today
      ? `${greeting(ctx)}. You have nothing left on the schedule for today, so it is a good moment to rest, eat something proper and plan tomorrow.`
      : `${DAY_NAMES[f.day]} is clear. Use it to recover, or move a priority here.`;
  }
  const lines = [`${greeting(ctx)}. ${f.today ? 'For the rest of today' : DAY_NAMES[f.day]} you have ${a.upcoming.length} ${a.upcoming.length === 1 ? 'task' : 'tasks'} and about ${fmtDur(a.busyMin)} of scheduled time.`];
  const next = a.upcoming[0];
  lines.push(`• ${f.today ? 'Next up' : 'First'}: ${next.title} at ${fmt(Math.max(next.start, from))}.`);
  if (a.priorities.length) lines.push(`• Priority ${w}: ${a.priorities.map((p) => `${p.title} (${fmt(p.start)})`).join(', ')}. Protect that time.`);
  if (a.backToBack) lines.push(`• ${a.backToBack} back-to-back ${a.backToBack === 1 ? 'transition' : 'transitions'}: grab water and stand up between them.`);
  const gap = a.midGaps.slice().sort((x, y) => y.len - x.len)[0];
  if (gap) lines.push(`• Longest break in the day: ${fmt(gap.start)}–${fmt(gap.end)} (${fmtDur(gap.len)}). Good for a proper meal or a walk.`);
  if (a.endsAt) lines.push(`• You are done around ${fmt(a.endsAt)}. Plan something that is not a screen after that.`);
  if (!a.hasMeal) lines.push('• I see no meal planned. Add one so you do not run on coffee.');
  return lines.join('\n');
}

function mealTip(minute) {
  const h = minute / 60;
  if (h < 10.5) return { name: 'breakfast', ideas: 'eggs or paneer with whole-grain toast, or poha/oats with nuts, and a fruit. Protein first keeps energy steady until lunch.' };
  if (h < 15) return { name: 'lunch', ideas: 'a balanced plate: dal or beans or chicken, roti or rice (a moderate portion), plenty of vegetables, a bowl of curd. Skip heavy fried food, it causes the 3 pm slump.' };
  if (h < 18) return { name: 'a snack', ideas: 'a handful of nuts, fruit with peanut butter, roasted chana or a yoghurt. Avoid sugary snacks, the crash hits mid-task.' };
  return { name: 'dinner', ideas: 'something lighter and earlier: khichdi, grilled paneer or chicken with vegetables, or soup with a roti. Finish 2–3 hours before sleep.' };
}

function food(ctx) {
  const f = focusDay(ctx);
  const from = f.today ? ctx.nowMin : 0;
  const a = analyzeDay(ctx.tasks, f.day, from, ctx.dayStart, ctx.dayEnd);
  const target = f.today ? ctx.nowMin : 12 * 60 + 30;
  const t = mealTip(target);
  const out = [];
  out.push(`For ${t.name}${f.today ? ' now' : ` on ${DAY_NAMES[f.day]}`}: ${t.ideas}`);
  const mealGap = a.midGaps.find((g) => g.len >= 20 && g.end > target - 60) || a.gaps.find((g) => g.len >= 20 && g.end > target - 60);
  if (mealGap) {
    const slotStart = Math.max(mealGap.start, f.today ? ctx.nowMin : mealGap.start);
    out.push(`• Your best slot to actually eat: ${fmt(slotStart)}–${fmt(Math.min(mealGap.end, slotStart + 30))}. Step away from the screen for it.`);
  } else if (a.upcoming.length) {
    out.push('• You have no 20-minute gap. Eat something portable between tasks: banana + nuts, a wrap, or a yoghurt.');
  }
  if (!a.hasMeal && a.upcoming.length) out.push('• No meal is on your planner for this day: block 30 minutes so it does not get skipped.');
  if (a.busyMin >= 360) out.push('• Long day ahead: keep water close, eat every 3–4 hours, and keep caffeine before 2 pm so tonight\'s sleep is not wrecked.');
  return out.join('\n');
}

function movement(ctx) {
  const f = focusDay(ctx);
  const from = f.today ? ctx.nowMin : 0;
  const a = analyzeDay(ctx.tasks, f.day, from, ctx.dayStart, ctx.dayEnd);
  const out = [];
  const gaps = a.midGaps.length ? a.midGaps : a.gaps;
  const big = gaps.find((g) => g.len >= 40) || a.gaps.find((g) => g.len >= 40);
  const mid = gaps.find((g) => g.len >= 15);
  if (a.hasMove) out.push(`You already have movement planned ${dayWord(f)}. Nice. Warm up for 5 minutes and do not skip the cool-down.`);
  if (big) {
    out.push(`• ${fmt(big.start)}–${fmt(Math.min(big.end, big.start + 40))}: a real session. 10 min warm-up, then 3 rounds of squats, push-ups, rows or lunges, 5 min stretch.`);
  } else if (mid) {
    out.push(`• ${fmt(mid.start)}–${fmt(Math.min(mid.end, mid.start + 15))}: a 15-minute brisk walk or a circuit of 20 squats, 10 push-ups, 30 s plank, repeated.`);
  } else {
    out.push('• Your day is packed, so use micro-breaks: 2 minutes of shoulder rolls, neck tilts and hip openers every hour.');
  }
  out.push('• Between calls: stand up, walk to a window, 10 slow deep breaths (inhale 4, exhale 6). It lowers stress in about a minute.');
  if (a.longestBlock >= 120) out.push(`• You have a ${fmtDur(a.longestBlock)} stretch without a break. Insert 5 minutes in the middle to stand and walk, your focus will thank you.`);
  return out.join('\n');
}

function busyDay(ctx) {
  const f = focusDay(ctx);
  const from = f.today ? ctx.nowMin : 0;
  const a = analyzeDay(ctx.tasks, f.day, from, ctx.dayStart, ctx.dayEnd);
  if (!a.upcoming.length) {
    return f.today && a.all.length
      ? 'You have nothing left on the schedule today. Nice work. Eat something proper, switch off screens for a while, and glance at tomorrow so your head is clear.'
      : `${f.today ? 'Today' : DAY_NAMES[f.day]} looks clear, nothing to manage. Enjoy it, or pull a priority task forward.`;
  }
  const out = [`${f.today ? 'Rest of today' : DAY_NAMES[f.day]}: ${a.upcoming.length} tasks, ${fmtDur(a.busyMin)} booked${a.backToBack ? `, ${a.backToBack} back-to-back` : ''}. Here is how I would run it:`];
  const pri = a.priorities.filter((p) => p.end > from);
  out.push(pri.length
    ? `• Win first: ${pri[0].title} at ${fmt(Math.max(pri[0].start, from))} is flagged priority. Be fed, hydrated and phone-free for it.`
    : `• Pick your one must-do: ${a.upcoming[0].title} is next. Finish it before anything optional.`);
  const gap = a.midGaps.slice().sort((x, y) => y.len - x.len)[0];
  if (gap) out.push(`• Use ${fmt(gap.start)}–${fmt(gap.end)} (${fmtDur(gap.len)}) for a real break: eat, then a 10-minute walk.`);
  if (!gap && a.endsAt) out.push(`• There is no real break before ${fmt(a.endsAt)}, so eat at your desk without a screen and walk for 10 minutes the moment you are done.`);
  if (a.backToBack) out.push('• Squeeze 3–5 minutes of buffer between back-to-back tasks: shorten the earlier one by 5 minutes when you can.');
  if (a.longestBlock >= 120) out.push(`• Break the ${fmtDur(a.longestBlock)} block into 50 minutes on, 5–10 off.`);
  if (!a.hasMeal) out.push('• Add a meal to the planner. Skipping food is how long days turn into bad afternoons.');
  out.push('• Last 15 minutes of the day: write tomorrow\'s top 3, then stop. A clean shutdown protects your sleep.');
  return out.join('\n');
}

function wellbeing(msg) {
  if (has(msg, /\b(stress|stressed|anxious|overwhelm|overwhelmed|panic|burnt|burned|burnout|tired|exhaust)/i)) {
    return 'That sounds heavy, and it is okay. Try this: pick the one thing that matters most in the next two hours and park everything else on paper. Then 5 slow breaths (in for 4, out for 6), a glass of water and a short walk. If this feeling keeps coming back for days, please talk to someone you trust or a professional.';
  }
  if (has(msg, /\b(sleep|insomnia|bed|nap)\b/i)) {
    return '• Keep a fixed wake time, it anchors everything else.\n• No caffeine after about 2 pm; dim screens an hour before bed.\n• A 10–20 minute nap before 3 pm can reset a flat afternoon, any longer and it steals tonight\'s sleep.';
  }
  if (has(msg, /\b(focus|concentrat|procrastinat|distract)/i)) {
    return '• One task, one timer: 25 minutes on, 5 off, phone in another room.\n• Start with the 5-minute version of the task; momentum does the rest.\n• Put your hardest task in your highest-energy window, usually the first 2–3 hours of your day.';
  }
  if (has(msg, /\b(water|hydrat|drink)\b/i)) {
    return 'Aim for about 2–2.5 litres across the day: a glass when you wake up, one with each meal, and one at every break. Keep a bottle on your desk, if it is in sight you will drink it.';
  }
  return null;
}

function growthAdvice(ctx) {
  const g = ctx.growth;
  if (!g) return 'I do not have enough logged activity to score your growth yet. Tag your blocks with an area, tick them Done, Partly or Skipped, and open the Growth tab: after a week I can tell you where to focus.';
  const lines = [`Your Life score last week was ${g.life}${g.lifeDelta ? (g.lifeDelta > 0 ? `, up ${g.lifeDelta}` : `, down ${-g.lifeDelta}`) : ''}.`];
  const weak = g.domains.filter((d) => d.score !== null).sort((a, b) => a.score - b.score)[0];
  if (weak) lines.push(`• Weakest area: ${weak.label} (${weak.score})${weak.neglected ? ', and it is slipping' : ''}.`);
  if (g.focus.length) lines.push(`• Focus next: ${g.focus.map((f) => f.name).join(', ')}.`);
  if (g.focus[0]) lines.push(`• Why ${g.focus[0].name}: ${g.focus[0].reason}`);
  for (const r of g.results || []) lines.push(`• ${r.title}${r.tip ? `. Try this: ${r.tip}` : ''}`);
  if (g.defer.length) lines.push(`• It can wait: ${g.defer.join(', ')}. You are on target there.`);
  if (g.priorities && g.priorities.length) lines.push(`• This week you chose: ${g.priorities.join(', ')}. Keep those blocks protected.`);
  else lines.push('• You have not set priorities for this week yet. Do it on the Planner tab and I will build the plan around them.');
  return lines.join('\n');
}

export function rulesReply(message, ctx) {
  const msg = String(message || '').trim();
  const low = msg.toLowerCase();

  if (!msg) return briefing(ctx);
  if (has(low, /\b(growth|score|lacking|where should i focus|what should i focus|what to focus|focus on|my priorities|weekly review|how am i doing|improve)\b/) && !has(low, /\b(concentrat|distract|procrastinat)/)) return growthAdvice(ctx);
  if (has(low, /^(hi|hello|hey|yo|good (morning|afternoon|evening))\b/)) return `${briefing(ctx)}\n\nAsk me about food, a quick workout, or how to handle a long day.`;
  if (has(low, /\b(who are you|what can you do|help me|what do you do)\b/)) {
    return 'I am Alber, your day coach. I read your planner and help with three things: what and when to eat, how to fit in movement, and how to get through a long, busy day without burning out. Try "What should I eat?", "Quick workout" or "Fix my busy day".';
  }
  if (has(low, /\b(thanks|thank you|thx|great|awesome|perfect)\b/)) return 'Anytime. Go get it done. I am here when you need the next plan.';

  const w = wellbeing(low);
  if (w && !has(low, /\b(busy|plan my|schedule)\b/)) return w;

  if (has(low, /\b(brief|today|tomorrow|what'?s on|agenda|summary|summari[sz]e|overview)\b/) && !has(low, /\b(eat|food|workout|exercise)\b/)) return briefing(ctx);
  if (has(low, /\b(eat|food|lunch|dinner|breakfast|snack|hungry|meal|diet|nutrition|protein|calorie|coffee|chai|tea)\b/)) return food(ctx);
  if (has(low, /\b(workout|work out|exercise|gym|move|movement|stretch|walk|run|fitness|yoga|active|sitting)\b/)) return movement(ctx);
  if (has(low, /\b(busy|long day|manage|plan|prioriti[sz]e|overwhelm|schedule|organi[sz]e|time|productive|packed|fix)\b/)) return busyDay(ctx);
  if (w) return w;

  return `${briefing(ctx)}\n\nI can help with food, quick workouts, or planning a long busy day. What would help most?`;
}

// Reads a diet/exercise PDF into reviewable lines. It only reports what is written — it never changes
// quantities or adds advice. The person checks every line before anything is added to their plan.
const DAY_RE = /\b(mon|monday|tue|tues|tuesday|wed|weds|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday)\b/i;
const DAY_MAP = { mon: 'Mon', monday: 'Mon', tue: 'Tue', tues: 'Tue', tuesday: 'Tue', wed: 'Wed', weds: 'Wed', wednesday: 'Wed', thu: 'Thu', thur: 'Thu', thurs: 'Thu', thursday: 'Thu', fri: 'Fri', friday: 'Fri', sat: 'Sat', saturday: 'Sat', sun: 'Sun', sunday: 'Sun' };
const SLOT_RE = /\b(breakfast|lunch|dinner|snack|pre-?workout|post-?workout|workout|exercise|cardio|gym|training)\b/i;
const SLOT_MAP = (w) => { w = w.toLowerCase(); if (['breakfast', 'lunch', 'dinner', 'snack'].includes(w)) return w[0].toUpperCase() + w.slice(1); if (/workout|exercise|cardio|gym|training/.test(w)) return 'Workout'; if (/pre|post/.test(w)) return 'Snack'; return null; };
const AMOUNT = /\b(\d+(?:\.\d+)?)\s?(g|kg|ml|l|bowls?|plates?|cups?|glass(?:es)?|pieces?|slices?|scoops?|tbsp|tsp|eggs?|rotis?|mins?|minutes?|reps?|sets?|handfuls?|km|m)\b/i;
const SETS = /\b(\d+)\s?[x×]\s?(\d+)\b/i;
const KCAL = /\b(\d{3,4})\s?(kcal|calories|cal)\b/i;
const ALLERGEN_WORDS = { nuts: ['nut', 'almond', 'cashew', 'peanut', 'walnut'], dairy: ['milk', 'cheese', 'curd', 'yogurt', 'paneer', 'butter', 'ghee'], gluten: ['wheat', 'bread', 'roti', 'pasta', 'maida'], soy: ['soy', 'tofu', 'edamame'], eggs: ['egg'], fish: ['fish', 'tuna', 'salmon'], shellfish: ['prawn', 'shrimp', 'crab'], meat: ['chicken', 'mutton', 'beef', 'pork'] };

export function parsePlan(text, { avoid = [], minKcal = 1200 } = {}) {
  const rawLines = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 1);
  const rows = [];
  let curDay = null;
  let lowKcal = null;
  const avoidSet = new Set((avoid || []).map((a) => String(a).toLowerCase()));
  for (const line of rawLines) {
    const dayM = line.match(DAY_RE);
    if (dayM) curDay = DAY_MAP[dayM[1].toLowerCase()];
    const slotM = line.match(SLOT_RE);
    const slot = slotM ? SLOT_MAP(slotM[1]) : null;
    const kcalM = line.match(KCAL);
    if (kcalM && Number(kcalM[1]) < minKcal) lowKcal = Number(kcalM[1]);

    // strip the day word, slot word and the amount from the item text
    let item = line.replace(DAY_RE, '').replace(SLOT_RE, '');
    const setsM = line.match(SETS);
    const amtM = line.match(AMOUNT);
    const amount = setsM ? `${setsM[1]} × ${setsM[2]}` : amtM ? `${amtM[1]} ${amtM[2].replace(/s$/, '')}` : '';
    if (setsM) item = item.replace(SETS, ''); if (amtM) item = item.replace(AMOUNT, '');
    if (kcalM) item = item.replace(KCAL, '');
    item = item.replace(/[:\-–—•*·]/g, ' ').replace(/\s+/g, ' ').trim();

    // a bare day or slot header, or a line with no real content, is a marker not a plan line
    if (!item || item.length < 2) continue;
    if (!slot && !amount && !curDay && item.split(' ').length < 2) { rows.push({ day: null, slot: null, item: line, amount: '', status: 'unreadable' }); continue; }

    const allergen = [...avoidSet].find((a) => (ALLERGEN_WORDS[a] || [a]).some((w) => item.toLowerCase().includes(w)));
    let status = 'clear';
    if (allergen) status = 'allergen';
    else if (slot === 'Workout' && !setsM && !/\b(min|mins|minutes|reps?|km)\b/i.test(line)) status = 'intensity-missing';
    else if (!amount && slot && slot !== 'Workout') status = 'check-quantity';
    else if (!amount && !slot) status = 'unreadable';
    rows.push({ day: curDay, slot, item, amount, status, allergen: allergen || null });
  }
  const clear = rows.filter((r) => r.status === 'clear').length;
  const toCheck = rows.filter((r) => ['check-quantity', 'intensity-missing', 'allergen'].includes(r.status)).length;
  const unreadable = rows.filter((r) => r.status === 'unreadable').length;
  return { rows, counts: { clear, toCheck, unreadable, total: rows.length }, lowKcal, minKcal };
}

export const STATUS_LABEL = {
  clear: 'Clear', 'check-quantity': 'Check quantity', 'intensity-missing': 'Intensity missing', unreadable: 'Could not be read', allergen: 'Contains something you avoid',
};

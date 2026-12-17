// The weekly check-in is built from the person's own priorities.
//
// 1. A reviewed BANK of questions, each with a fixed scale, so answers stay comparable week to week.
// 2. MATCHING: a priority ("Diet", "Gym", "Time with parents") is compared with the bank by meaning.
//    The default matcher is local and free: word stems + a small synonym table + fuzzy character
//    similarity. If an Ollama embedding model is available (OLLAMA_EMBED_MODEL) it is used as well.
// 3. DRAFTING: when nothing in the bank is close, a few questions are drafted for the person to approve
//    once. After that they repeat every week like any other question.
//
// Everything except the optional embedding call is a pure function, so it is easy to test.

export const MATCH_THRESHOLD = 0.62;

// scale kinds: rating = 1 to 5, number = a count or amount, percent = 0 to 100
export const BANK = [
  {
    id: 'diet', domain: 'per', label: 'Diet and eating',
    words: ['diet', 'food', 'eat', 'eating', 'meal', 'meals', 'nutrition', 'cook', 'cooking', 'weight', 'calories', 'healthy eating', 'groceries'],
    questions: [
      { id: 'stick', name: 'Sticking to my meals', text: 'How well did you stick to your meal plan?', hint: '1 poor, 5 great', kind: 'rating', target: 4 },
      { id: 'cooked', name: 'Days cooked at home', text: 'Days you cooked at home', hint: 'Out of 7', kind: 'number', unit: 'days', target: 4 },
    ],
  },
  {
    id: 'people', domain: 'soc', label: 'Family, friends and community',
    words: ['family', 'friends', 'friend', 'social', 'people', 'relationship', 'partner', 'parents', 'mum', 'dad', 'kids', 'children', 'community', 'neighbours', 'call', 'visit', 'loneliness', 'date'],
    questions: [
      { id: 'connected', name: 'Feeling connected', text: 'How connected did you feel to the people who matter to you?', hint: '1 distant, 5 close', kind: 'rating', target: 4 },
      { id: 'meetups', name: 'Calls or meet-ups', text: 'Calls or meet-ups this week', hint: 'A number', kind: 'number', unit: 'times', target: 3 },
    ],
  },
  {
    id: 'fitness', domain: 'per', label: 'Exercise and fitness',
    words: ['exercise', 'gym', 'workout', 'fitness', 'run', 'running', 'sport', 'walk', 'walking', 'yoga', 'strength', 'training', 'swim', 'cycling', 'steps', 'stamina'],
    questions: [
      { id: 'body', name: 'How my body felt', text: 'How strong and fit did you feel this week?', hint: '1 poor, 5 great', kind: 'rating', target: 4 },
      { id: 'energy', name: 'Energy after workouts', text: 'How was your energy after workouts?', hint: '1 drained, 5 energised', kind: 'rating', target: 4 },
    ],
  },
  {
    id: 'sleep', domain: 'per', label: 'Sleep and rest',
    words: ['sleep', 'rest', 'bedtime', 'insomnia', 'nap', 'recovery', 'tired', 'fatigue'],
    questions: [
      { id: 'rested', name: 'Feeling rested', text: 'How rested did you feel on most mornings?', hint: '1 exhausted, 5 refreshed', kind: 'rating', target: 4 },
      { id: 'nights', name: 'Nights with 7+ hours', text: 'Nights you slept 7 hours or more', hint: 'Out of 7', kind: 'number', unit: 'nights', target: 5 },
    ],
  },
  {
    id: 'study', domain: 'pro', label: 'Study and learning',
    words: ['study', 'studying', 'exam', 'exams', 'revision', 'uni', 'university', 'college', 'school', 'assignment', 'assignments', 'course', 'upskill', 'upskilling', 'thesis', 'homework', 'degree', 'certification'],
    questions: [
      { id: 'understood', name: 'Understanding what I studied', text: 'How well did you understand what you studied?', hint: '1 lost, 5 confident', kind: 'rating', target: 4 },
      { id: 'score', name: 'Marks or practice score', text: 'Your latest mark or practice score, if you have one', hint: 'A percentage', kind: 'percent', unit: '%', target: 70 },
    ],
  },
  {
    id: 'work', domain: 'pro', label: 'Work and projects',
    words: ['work', 'job', 'career', 'project', 'projects', 'business', 'client', 'clients', 'deadline', 'office', 'startup', 'freelance', 'productivity', 'shift'],
    questions: [
      { id: 'productive', name: 'Productive and focused', text: 'How productive and focused did your work feel?', hint: '1 scattered, 5 focused', kind: 'rating', target: 4 },
      { id: 'progress', name: 'Progress on main work', text: 'How much progress did you make on your most important work?', hint: '1 none, 5 a lot', kind: 'rating', target: 4 },
    ],
  },
  {
    id: 'jobsearch', domain: 'pro', label: 'Job search',
    words: ['job search', 'applications', 'application', 'interview', 'interviews', 'cv', 'resume', 'recruiter', 'networking', 'applying'],
    questions: [
      { id: 'replies', name: 'Replies and interviews', text: 'Replies or interviews you got this week', hint: 'A number', kind: 'number', unit: 'replies', target: 2 },
      { id: 'confidence', name: 'Confidence', text: 'How confident did you feel about your applications?', hint: '1 unsure, 5 confident', kind: 'rating', target: 4 },
    ],
  },
  {
    id: 'mind', domain: 'spi', label: 'Calm, meaning and faith',
    words: ['meditation', 'meditate', 'mindfulness', 'prayer', 'pray', 'spiritual', 'faith', 'journal', 'journaling', 'gratitude', 'reflection', 'church', 'temple', 'gurdwara', 'mosque', 'calm', 'stress', 'mental', 'mood', 'anxiety', 'therapy'],
    questions: [
      { id: 'calm', name: 'Feeling calm', text: 'How calm and settled did you feel this week?', hint: '1 stressed, 5 calm', kind: 'rating', target: 4 },
      { id: 'meaning', name: 'Connected to what matters', text: 'How connected did you feel to your values or beliefs?', hint: '1 distant, 5 close', kind: 'rating', target: 4 },
    ],
  },
  {
    id: 'money', domain: 'pro', label: 'Money',
    words: ['money', 'budget', 'saving', 'savings', 'expenses', 'finance', 'finances', 'invest', 'investing', 'debt', 'spending'],
    questions: [
      { id: 'onbudget', name: 'Staying on budget', text: 'How well did you stay within your budget?', hint: '1 not at all, 5 fully', kind: 'rating', target: 4 },
      { id: 'saved', name: 'Amount saved', text: 'How much did you put aside this week?', hint: 'An amount', kind: 'number', unit: '', target: 1 },
    ],
  },
];

// Words that mean nearly the same thing, so "gym" and "workout" land on the same entry even when only one is in the bank.
const SYNONYMS = [
  ['diet', 'nutrition', 'eating', 'food', 'meal', 'meals', 'cooking'],
  ['family', 'parents', 'relatives', 'kin', 'mum', 'mom', 'dad'],
  ['friends', 'friend', 'social', 'mates'],
  ['gym', 'workout', 'exercise', 'training', 'fitness', 'lifting'],
  ['sleep', 'rest', 'bedtime'],
  ['study', 'revision', 'exam', 'exams'],
  ['job', 'career', 'work'],
  ['meditation', 'mindfulness', 'prayer', 'calm'],
  ['money', 'budget', 'savings', 'finance'],
];

const STOP = new Set(['the', 'a', 'an', 'my', 'and', 'of', 'to', 'for', 'with', 'on', 'in', 'more', 'less', 'time', 'daily', 'week', 'this', 'every']);

/** Lower-case words with a crude stem, stop words removed. */
export function tokens(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map(stem);
}
export function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}
const SYN = (() => {
  const m = new Map();
  for (const g of SYNONYMS) { const stems = g.map(stem); for (const s of stems) m.set(s, new Set([...(m.get(s) || []), ...stems])); }
  return m;
})();

function trigrams(s) {
  const t = `  ${s} `;
  const out = new Map();
  for (let i = 0; i < t.length - 2; i++) { const g = t.slice(i, i + 3); out.set(g, (out.get(g) || 0) + 1); }
  return out;
}
/** Dice similarity of two words on character trigrams (0..1). */
export function fuzzy(a, b) {
  if (a === b) return 1;
  const A = trigrams(a); const B = trigrams(b);
  let inter = 0; let total = 0;
  for (const [g, n] of A) { inter += Math.min(n, B.get(g) || 0); total += n; }
  for (const n of B.values()) total += n;
  return total ? (2 * inter) / total : 0;
}

/** How close (0..1) a priority title is to one bank entry. */
export function lexicalScore(title, entry) {
  const tt = tokens(title);
  if (!tt.length) return 0;
  const kw = entry.words.flatMap((w) => tokens(w));
  let best = 0;
  for (const t of tt) {
    for (const k of kw) {
      let s = t === k ? 1 : SYN.get(t)?.has(k) ? 0.9 : 0;
      if (!s && t.length > 3 && k.length > 3) { const f = fuzzy(t, k); if (f >= 0.7) s = f * 0.85; }
      if (s > best) best = s;
    }
  }
  // a longer title that only touches the bank with one word is a weaker match ("learn guitar" vs "learn")
  const covered = tt.filter((t) => kw.some((k) => t === k || SYN.get(t)?.has(k))).length / tt.length;
  return best * (0.6 + 0.4 * covered);
}

/** Cosine of two vectors. */
export function cosine(a, b) {
  let d = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? d / Math.sqrt(na * nb) : 0;
}

let embedder = null; // (text) => Promise<number[]>   plug in a real embedding model here
export function setEmbedder(fn) { embedder = fn; }
const bankVectors = new Map();

/** Optional: embeddings from a local Ollama model. Returns null when it is not set up or not running. */
export async function ollamaEmbed(text) {
  const model = process.env.OLLAMA_EMBED_MODEL;
  if (!model) return null;
  try {
    const host = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
    const r = await fetch(`${host}/api/embeddings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(4000), body: JSON.stringify({ model, prompt: text }) });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j.embedding) ? j.embedding : null;
  } catch { return null; }
}

/**
 * Best bank entry for a priority title.
 * Returns { entry, score, method } where entry is null when nothing is close enough.
 */
export async function matchBank(title, { threshold = MATCH_THRESHOLD } = {}) {
  let best = { entry: null, score: 0, method: 'lexical' };
  for (const e of BANK) {
    const s = lexicalScore(title, e);
    if (s > best.score) best = { entry: e, score: s, method: 'lexical' };
  }
  const embed = embedder || ollamaEmbed;
  if (best.score < threshold) {
    try {
      const v = await embed(title);
      if (v) {
        for (const e of BANK) {
          if (!bankVectors.has(e.id)) bankVectors.set(e.id, await embed(`${e.label}: ${e.words.slice(0, 8).join(', ')}`));
          const bv = bankVectors.get(e.id);
          if (!bv) continue;
          const s = cosine(v, bv);
          if (s > best.score) best = { entry: e, score: s, method: 'embedding' };
        }
      }
    } catch { /* keep the lexical answer */ }
  }
  return best.score >= threshold ? best : { entry: null, score: best.score, method: best.method };
}

const NUM_HINTS = [
  [/practi[sc]|play|piano|guitar|drum|violin|sing|music|draw|paint|sketch|craft|knit|code|coding|language/, { name: 'Minutes practised', text: 'Minutes you spent on it this week', unit: 'min', target: 120 }],
  [/read|book/, { name: 'Pages read', text: 'Pages you read this week', unit: 'pages', target: 100 }],
  [/run|walk|cycle|cycling|swim|hike|jog/, { name: 'Distance', text: 'Distance you covered this week', unit: 'km', target: 10 }],
  [/write|writing|blog|journal|novel/, { name: 'Words written', text: 'Words you wrote this week', unit: 'words', target: 2000 }],
  [/save|budget|money|invest/, { name: 'Amount', text: 'The amount you put aside this week', unit: '', target: 1 }],
];

/** Rule-based draft when no model is available. Always returns 2 questions: how it went, plus one count or a progress rating. */
export function draftQuestions(title) {
  const t = String(title || '').trim();
  const lower = t.toLowerCase();
  const qs = [{ name: `${t}: how it went`, text: `How did "${t}" go this week?`, hint: '1 poor, 5 great', kind: 'rating', unit: '/ 5', target: 4 }];
  const hit = NUM_HINTS.find(([re]) => re.test(lower));
  if (hit) qs.push({ name: `${t}: ${hit[1].name.toLowerCase()}`, text: hit[1].text, hint: 'A number', kind: 'number', unit: hit[1].unit, target: hit[1].target });
  else qs.push({ name: `${t}: progress`, text: `How happy are you with your progress on "${t}"?`, hint: '1 stuck, 5 moving well', kind: 'rating', unit: '/ 5', target: 4 });
  return qs;
}

/** Optionally let a model (Ollama / Claude) improve the draft. Falls back to the rule-based draft on any problem. */
export async function draftWithModel(title, llm) {
  const base = draftQuestions(title);
  if (!llm) return base;
  try {
    const system = 'You write weekly self-check questions for a planner app. Reply with JSON only: an array of 2 objects {"text":string,"hint":string,"kind":"rating"|"number","unit":string}. Plain words, under 14 words each, no medical advice.';
    const out = await llm({ system, history: [], message: `Priority: ${title}` });
    const m = String(out?.text || '').match(/\[[\s\S]*\]/);
    if (!m) return base;
    const arr = JSON.parse(m[0]).slice(0, 2).filter((x) => x && typeof x.text === 'string' && ['rating', 'number'].includes(x.kind));
    if (arr.length < 1) return base;
    return arr.map((x, i) => ({
      name: `${title}: ${i === 0 ? 'how it went' : 'check ' + (i + 1)}`.slice(0, 40), text: x.text.slice(0, 120), hint: String(x.hint || '').slice(0, 60),
      kind: x.kind, unit: x.kind === 'rating' ? '/ 5' : String(x.unit || '').slice(0, 16), target: x.kind === 'rating' ? 4 : Math.max(1, Number(base[i]?.target) || 1),
    }));
  } catch { return base; }
}

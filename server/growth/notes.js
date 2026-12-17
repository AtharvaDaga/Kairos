// Reads the free-text note from the weekly check-in and pulls out recurring themes and a rough mood.
// Local and free: a small word list. A model can replace this later without changing the callers.

export const THEMES = {
  evenings: { label: 'Evenings', re: /\b(evening|evenings|night|nights|late|after work|after class|after classes)\b/ },
  stress: { label: 'Stress', re: /\b(stress|stressed|stressful|overwhelm\w*|anxious|anxiety|pressure|panic|deadline|deadlines|exam|exams)\b/ },
  sleep: { label: 'Sleep', re: /\b(sleep|slept|tired|exhaust\w*|insomnia|fatigue|drained|rest)\b/ },
  time: { label: 'No time', re: /\b(no time|busy|rushed|behind|schedule|packed|overbooked|ran out of time)\b/ },
  motivation: { label: 'Motivation', re: /\b(motivat\w*|procrastinat\w*|lazy|bored|couldn't be bothered|distracted|focus)\b/ },
  health: { label: 'Health', re: /\b(sick|ill|illness|pain|headache|injur\w*|cold|flu|fever)\b/ },
  people: { label: 'People', re: /\b(lonely|alone|friends|family|argument|argued|fight|partner|mum|dad|isolated)\b/ },
  food: { label: 'Food', re: /\b(skipped meals?|takeaway|junk|snack\w*|ate out|cravings?|cooking|cooked)\b/ },
};
const POS = /\b(good|great|well|happy|calm|proud|better|improv\w*|enjoy\w*|relaxed|energi[sz]ed|progress|productive|motivated)\b/g;
const NEG = /\b(bad|hard|difficult|struggl\w*|worse|sad|angry|upset|tired|stress\w*|overwhelm\w*|skipped|missed|failed|lonely|sick|anxious)\b/g;

/** { themes: [{key,label}], sentiment: -1..1 | null } */
export function analyseNote(text) {
  const t = String(text || '').toLowerCase();
  if (t.trim().length < 3) return { themes: [], sentiment: null };
  const themes = Object.entries(THEMES).filter(([, v]) => v.re.test(t)).map(([key, v]) => ({ key, label: v.label }));
  const p = (t.match(POS) || []).length; const n = (t.match(NEG) || []).length;
  return { themes, sentiment: p + n ? Math.round(((p - n) / (p + n)) * 100) / 100 : 0 };
}

/** Themes that show up in at least `min` of the given weeks' notes (rows [{themes:[{key,label}]}], newest first). */
export function recurringThemes(rows, { min = 2, weeks = 4 } = {}) {
  const count = new Map();
  for (const r of rows.slice(0, weeks)) for (const th of r.themes || []) count.set(th.key, { label: th.label, n: (count.get(th.key)?.n || 0) + 1 });
  return [...count.entries()].filter(([, v]) => v.n >= min).sort((a, b) => b[1].n - a[1].n).map(([key, v]) => ({ key, label: v.label, weeks: v.n }));
}

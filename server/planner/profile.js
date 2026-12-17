// Diet and exercise preferences. These are planning preferences, not medical advice.
export const DIET_STYLES = ['balanced', 'vegetarian', 'vegan'];
export const DIET_GOALS = ['lean_muscle', 'maintain', 'lose_weight', 'energy'];
export const AVOID_TAGS = ['dairy', 'eggs', 'nuts', 'gluten', 'fish', 'soy', 'meat'];
export const EX_GOALS = ['strength', 'fitness', 'lose_weight', 'flexibility'];
export const EX_LEVELS = ['beginner', 'intermediate', 'advanced'];
export const EX_ACCESS = ['gym', 'home', 'outdoor'];

export const DEFAULT_DIET = { style: 'balanced', goal: 'lean_muscle', highProtein: true, avoid: [], cookMinutes: 25, kcal: null, protein: null };
export const DEFAULT_EXERCISE = { goal: 'strength', level: 'intermediate', access: ['gym', 'outdoor'], daysMin: 3, daysMax: 4, sessionMin: 45 };

const pick = (v, list, d) => (list.includes(v) ? v : d);
const num = (v, lo, hi, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};

export function cleanDiet(raw = {}) {
  const r = raw || {};
  return {
    style: pick(r.style, DIET_STYLES, DEFAULT_DIET.style),
    goal: pick(r.goal, DIET_GOALS, DEFAULT_DIET.goal),
    highProtein: r.highProtein !== false,
    avoid: (Array.isArray(r.avoid) ? r.avoid : []).filter((a) => AVOID_TAGS.includes(a)),
    cookMinutes: num(r.cookMinutes, 10, 90, DEFAULT_DIET.cookMinutes),
    kcal: r.kcal === null || r.kcal === '' || r.kcal === undefined ? null : num(r.kcal, 800, 6000, null),
    protein: r.protein === null || r.protein === '' || r.protein === undefined ? null : num(r.protein, 20, 400, null),
  };
}

export function cleanExercise(raw = {}) {
  const r = raw || {};
  const access = (Array.isArray(r.access) ? r.access : []).filter((a) => EX_ACCESS.includes(a));
  const daysMin = num(r.daysMin, 1, 6, DEFAULT_EXERCISE.daysMin);
  return {
    goal: pick(r.goal, EX_GOALS, DEFAULT_EXERCISE.goal),
    level: pick(r.level, EX_LEVELS, DEFAULT_EXERCISE.level),
    access: access.length ? access : DEFAULT_EXERCISE.access,
    daysMin,
    daysMax: Math.max(daysMin, num(r.daysMax, 1, 7, DEFAULT_EXERCISE.daysMax)),
    sessionMin: num(r.sessionMin, 15, 120, DEFAULT_EXERCISE.sessionMin),
  };
}

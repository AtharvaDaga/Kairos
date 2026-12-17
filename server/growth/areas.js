// The four domains and the starter set of areas every new account gets.
// Everyone can change the areas, targets and importance later (Targets page).

export const DOMAINS = {
  pro: { label: 'Professional', weight: 0.4 },
  per: { label: 'Personal', weight: 0.3 },
  spi: { label: 'Spiritual', weight: 0.15 },
  soc: { label: 'Social', weight: 0.15 },
};
export const DOMAIN_IDS = Object.keys(DOMAINS);
export const DEFAULT_WEIGHTS = Object.fromEntries(DOMAIN_IDS.map((d) => [d, DOMAINS[d].weight]));

// kind: how progress is counted
//   hours -> hours of work done (done / partly x 50%)
//   days  -> number of different days the thing happened
//   count -> number of times it happened (sessions, meals, events...)
// hpu = hours per unit, only used for the weekly capacity check.
export const DEFAULT_AREAS = [
  { id: 'job', name: 'Part-time job', domain: 'pro', kind: 'hours', unit: 'h', target: 24, importance: 3, hpu: 1 },
  { id: 'search', name: 'Job search', domain: 'pro', kind: 'hours', unit: 'h', target: 6, importance: 3, hpu: 1 },
  { id: 'uni', name: 'Uni work', domain: 'pro', kind: 'hours', unit: 'h', target: 10, importance: 3, hpu: 1 },
  { id: 'study', name: 'Study & upskilling', domain: 'pro', kind: 'hours', unit: 'h', target: 8, importance: 2, hpu: 1 },
  { id: 'proj', name: 'Projects', domain: 'pro', kind: 'hours', unit: 'h', target: 6, importance: 2, hpu: 1 },
  { id: 'net', name: 'Networking', domain: 'pro', kind: 'count', unit: 'touchpoints', target: 3, importance: 1.5, hpu: 1 },
  { id: 'ex', name: 'Exercise', domain: 'per', kind: 'count', unit: 'sessions', target: 4, importance: 2, hpu: 0.75 },
  { id: 'diet', name: 'Diet on plan', domain: 'per', kind: 'days', unit: 'days', target: 7, importance: 2, hpu: 0 },
  { id: 'cook', name: 'Cooking at home', domain: 'per', kind: 'count', unit: 'meals', target: 5, importance: 1, hpu: 0.5 },
  { id: 'sleep', name: 'Sleep 7h+', domain: 'per', kind: 'days', unit: 'nights', target: 7, importance: 1.5, hpu: 0 },
  { id: 'med', name: 'Meditation / prayer', domain: 'spi', kind: 'days', unit: 'days', target: 7, importance: 2, hpu: 0.25 },
  { id: 'refl', name: 'Reflection & journal', domain: 'spi', kind: 'days', unit: 'days', target: 7, importance: 1, hpu: 0.25 },
  { id: 'fam', name: 'Family & friends', domain: 'soc', kind: 'hours', unit: 'h', target: 6, importance: 2, hpu: 1 },
  { id: 'comm', name: 'Community & events', domain: 'soc', kind: 'count', unit: 'events', target: 1, importance: 1, hpu: 2 },
];

// What a brand-new account starts with (v2.2): only what the two starter priority boxes need, plus the two
// areas the planner tags its meal-prep and workout blocks with. Everything else is added by the person.
export const STARTER_AREAS = [
  { id: 'diet', name: 'Diet', domain: 'per', kind: 'days', unit: 'days', target: 7, importance: 3, hpu: 0 },
  { id: 'fam', name: 'Family and friends', domain: 'soc', kind: 'hours', unit: 'h', target: 4, importance: 3, hpu: 1 },
  { id: 'ex', name: 'Exercise', domain: 'per', kind: 'count', unit: 'sessions', target: 3, importance: 2, hpu: 0.75 },
  { id: 'cook', name: 'Cooking at home', domain: 'per', kind: 'count', unit: 'meals', target: 5, importance: 1, hpu: 0.5 },
];
// The two boxes a new person sees on the priorities page. They can rename, change or delete them.
export const STARTER_BOXES = [
  { id: 'diet', title: 'Diet', sub: 'Meals you plan and stick to', area_id: 'diet' },
  { id: 'fam', title: 'Family and friends', sub: 'Time with people who matter', area_id: 'fam' },
];
export const STARTER_HABITS = [
  { name: 'Slept 7 h+', area_id: null, per_day: 1 },
  { name: 'Water · 8 glasses', area_id: null, per_day: 8 },
  { name: 'Plan tomorrow', area_id: null, per_day: 1 },
];

export const DEFAULT_HABITS = [
  { name: 'Meditate · 10 min', area_id: 'med', per_day: 1 },
  { name: 'Journal · 5 min', area_id: 'refl', per_day: 1 },
  { name: 'Slept 7 h+', area_id: 'sleep', per_day: 1 },
  { name: 'Water · 8 glasses', area_id: null, per_day: 8 },
  { name: 'Stretch · 10 min', area_id: null, per_day: 1 },
  { name: 'Plan tomorrow', area_id: null, per_day: 1 },
];

// Ready-made weekly priorities. Each one points at a growth area.
export const PRESET_PRIORITIES = [
  { key: 'assignments', title: 'Assignments', area: 'uni', sub: 'Finish what is due this week' },
  { key: 'applications', title: 'Job applications', area: 'search', sub: 'Tailored applications and follow-ups' },
  { key: 'project', title: 'Project work', area: 'proj', sub: 'Move your project forward' },
  { key: 'networking', title: 'Networking', area: 'net', sub: 'Messages and coffee chats' },
  { key: 'exam', title: 'Study', area: 'study', sub: 'Revision, practice and past papers' },
  { key: 'upskill', title: 'Learning & upskilling', area: 'study', sub: 'Courses and practice' },
  { key: 'diet', title: 'Diet focus', area: 'diet', sub: 'Meal prep and fewer takeaways' },
  { key: 'meditation', title: 'Meditation streak', area: 'med', sub: 'A few quiet minutes every day' },
  { key: 'family', title: 'Family & friends', area: 'fam', sub: 'Time with people who matter' },
];

export function domainLabel(d) { return DOMAINS[d]?.label || d; }

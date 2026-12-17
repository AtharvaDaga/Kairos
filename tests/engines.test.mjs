import test from 'node:test';
import assert from 'node:assert/strict';
import { splitHours, suggestBudget, generatePlan } from '../server/planner/engine.js';
import { scoreWeek, grade, isNeglected, areaProgress } from '../server/growth/engine.js';
import { DEFAULT_AREAS, DEFAULT_WEIGHTS } from '../server/growth/areas.js';
import { DEFAULT_DIET, DEFAULT_EXERCISE } from '../server/planner/profile.js';
const defaultProfile = () => ({ diet: { ...DEFAULT_DIET }, exercise: { ...DEFAULT_EXERCISE } });
import { shoppingFrom } from '../server/planner/meals.js';

const areas = Object.fromEntries(DEFAULT_AREAS.map((a) => [a.id, { ...a, active: true }]));

test('hours are split 3 : 2 : 1.5 : 1 by rank', () => {
  assert.deepEqual(splitHours(4, 30), [12, 8, 6, 4]);
  assert.equal(splitHours(1, 10)[0], 10);
  assert.equal(splitHours(3, 20).reduce((a, b) => a + b, 0), 20);
});

test('budget follows free time and is capped', () => {
  assert.equal(suggestBudget({ fixedHours: 38 }), 30);
  assert.ok(suggestBudget({ fixedHours: 0 }) <= 40);
  assert.ok(suggestBudget({ fixedHours: 38, weekType: 'light' }) < suggestBudget({ fixedHours: 38 }));
});

test('scoring: done, partly and skipped', () => {
  const a = { ...areas.search, target: 6 };
  const t = (status, duration = 120) => ({ area: 'search', day: 0, duration, status });
  assert.equal(areaProgress(a, [t('done'), t('partly'), t('skipped'), t('planned')]).done, 3);
  const w = scoreWeek({ areas: [a], weights: DEFAULT_WEIGHTS, tasks: [t('done', 360)] });
  assert.equal(w.domains.pro.score, 100);
  assert.equal(w.life, 100);
});

test('scoring: never over 100 and empty weeks have no score', () => {
  const a = { ...areas.search, target: 2 };
  assert.equal(scoreWeek({ areas: [a], weights: DEFAULT_WEIGHTS, tasks: [{ area: 'search', day: 0, duration: 600, status: 'done' }] }).life, 100);
  assert.equal(scoreWeek({ areas: [], weights: DEFAULT_WEIGHTS }).life, null);
});

test('bands and neglect', () => {
  assert.equal(grade(90).label, 'Thriving');
  assert.equal(grade(75).label, 'On track');
  assert.equal(grade(60).label, 'Needs focus');
  assert.equal(grade(30).label, 'Neglected');
  assert.equal(isNeglected([60, 58, 57, 30]), true);
});

function plan(over = {}) {
  const priorities = [
    { id: 'a', title: 'Assignments', area: 'uni', areaKind: 'hours', hours: 12, rank: 1, deadline: { day: 3, end: 17 * 60, title: 'Report due' } },
    { id: 'b', title: 'Job applications', area: 'search', areaKind: 'hours', hours: 8, rank: 2 },
    { id: 'c', title: 'Side project', area: 'proj', areaKind: 'hours', hours: 6, rank: 3 },
    { id: 'd', title: 'Networking', area: 'net', areaKind: 'count', hours: 4, rank: 4 },
  ];
  const fixed = [0, 1, 2, 3, 4].map((day) => ({ day, start: 9 * 60, duration: 480, title: 'Work', area: 'job' }));
  return generatePlan({ fixed, priorities, areas, prefs: { energy: 'medium', weekType: 'normal', bestTime: 'morning' }, profile: defaultProfile(), followUps: [], deadlines: [{ title: 'Report due', day: 3, end: 17 * 60 }], now: null, ...over });
}

test('auto-plan: no overlaps, inside the waking window, with the fixed commitments', () => {
  const p = plan();
  const fixed = [0, 1, 2, 3, 4].map((day) => ({ day, start: 540, end: 1020 }));
  const all = [...p.blocks.map((b) => ({ day: b.day, start: b.start, end: b.start + b.duration, t: b.title })), ...fixed];
  for (let d = 0; d < 7; d++) {
    const l = all.filter((x) => x.day === d).sort((a, b) => a.start - b.start);
    for (let i = 1; i < l.length; i++) assert.ok(l[i].start >= l[i - 1].end, `overlap on day ${d}: ${l[i - 1].t} / ${l[i].t}`);
  }
  for (const b of p.blocks) assert.ok(b.start >= 6 * 60 + 30 && b.start + b.duration <= 21 * 60 + 30, `${b.title} outside window`);
});

test('auto-plan: deadlines are respected', () => {
  const p = plan();
  for (const b of p.blocks.filter((x) => x.area === 'uni')) assert.ok(b.day < 3 || (b.day === 3 && b.start + b.duration <= 17 * 60), 'uni block after the deadline');
});

test('auto-plan: exercise, meals and shopping list are produced', () => {
  const p = plan();
  assert.ok(p.workouts.sessions >= 3);
  assert.equal(p.meals.days.length, 7);
  assert.ok(p.meals.shopping.length > 5);
  assert.ok(shoppingFrom(p.meals.days).length > 0);
});

test('auto-plan: heavy weeks drop a session', () => {
  const normal = plan().workouts.sessions;
  const heavy = plan({ prefs: { energy: 'medium', weekType: 'busy', bestTime: 'morning' } }).workouts.sessions;
  assert.ok(heavy < normal || heavy === 3);
});

test('diet "avoid" tags are respected', () => {
  const prof = defaultProfile();
  prof.diet = { ...prof.diet, style: 'vegetarian', avoid: ['eggs', 'fish'] };
  const p = plan({ profile: prof });
  const names = p.meals.days.flatMap((d) => Object.values(d.meals)).map((m) => (m.name + ' ' + (m.ing || []).join(' ')).toLowerCase());
  assert.ok(names.every((n) => !/\begg|chicken|salmon|beef|tuna/.test(n)), 'found an avoided food');
});

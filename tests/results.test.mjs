import test from 'node:test';
import assert from 'node:assert/strict';
import { resultScore, combine, valueAt, diagnose, domainResult } from '../server/growth/outcomes.js';
import { freeGaps, planRoom, applyRoom, isMovable } from '../src/lib/makeRoom.js';

const rating = { id: 'peace', name: 'Mental peace', domain: 'per', kind: 'rating', unit: '/ 5', target: 4, lower_better: false };
const marks = { id: 'marks', name: 'Marks and grades', domain: 'pro', area_id: 'uni', kind: 'percent', unit: '%', target: 70, lower_better: false };

test('result scores: ratings run 1..5, percentages against target, capped at 100%', () => {
  assert.equal(resultScore(rating, 4), 1);
  assert.equal(resultScore(rating, 1), 0);
  assert.ok(Math.abs(resultScore(rating, 3) - 2 / 3) < 1e-9);
  assert.equal(resultScore(marks, 35), 0.5);
  assert.equal(resultScore(marks, 95), 1);
  assert.equal(resultScore(marks, null), null);
  assert.equal(resultScore({ ...marks, kind: 'number', lower_better: true, target: 10 }, 20), 0.5);
});

test('success: 40% effort + 60% result, effort alone when no result is logged', () => {
  assert.equal(combine(100, 50), 70);
  assert.equal(combine(60, null), 60);
  assert.equal(combine(null, 80), 80);
  assert.equal(combine(null, null), null);
});

test('a recent result carries forward for two weeks, then expires', () => {
  const s = [null, 3, null, null, null];
  assert.deepEqual(valueAt(s, 1), { value: 3, stale: false });
  assert.deepEqual(valueAt(s, 3), { value: 3, stale: true });
  assert.equal(valueAt(s, 4).value, null);
});

test('diagnosis: lots of effort but a poor result is an approach problem', () => {
  const d = diagnose({ outcomes: [marks], seriesById: { marks: [40] }, idx: 0, areas: [{ id: 'uni', name: 'Uni work', pct: 1, done: 10, target: 10, unit: 'h' }], effort: { pro: 100 } });
  assert.equal(d[0].kind, 'approach');
  assert.ok(d[0].tips.length >= 2);
  assert.match(d[0].body, /How you spend them/);
});

test('diagnosis: little effort and a poor result is a time problem', () => {
  const d = diagnose({ outcomes: [marks], seriesById: { marks: [40] }, idx: 0, areas: [{ id: 'uni', name: 'Uni work', pct: 0.3, done: 3, target: 10, unit: 'h' }], effort: { pro: 30 } });
  assert.equal(d[0].kind, 'time');
});

test('diagnosis: good result on low effort, working, falling and not-logged cases', () => {
  const areas = [{ id: 'uni', name: 'Uni work', pct: 0.3, done: 3, target: 10, unit: 'h' }];
  assert.equal(diagnose({ outcomes: [marks], seriesById: { marks: [90] }, idx: 0, areas, effort: { pro: 30 } })[0].kind, 'efficient');
  assert.equal(diagnose({ outcomes: [marks], seriesById: { marks: [80] }, idx: 0, areas: [{ ...areas[0], pct: 1 }], effort: { pro: 100 } })[0].kind, 'working');
  const falling = diagnose({ outcomes: [rating], seriesById: { peace: [5, 4, 3] }, idx: 2, areas: [], effort: { per: 80 } });
  assert.equal(falling[0].kind, 'falling');
  assert.equal(diagnose({ outcomes: [rating], seriesById: { peace: [null] }, idx: 0, areas: [], effort: { per: 80 } })[0].kind, 'log');
});

test('domain result averages the results logged for that domain', () => {
  const r = domainResult([rating, { ...rating, id: 'health', name: 'Health' }, marks], { peace: [4], health: [1], marks: [70] }, 0, 'per');
  assert.equal(r, 50);
  assert.equal(domainResult([marks], {}, 0, 'pro'), null);
});

const T = (id, day, start, duration, extra = {}) => ({ id, day, start, duration, title: id, status: 'planned', source: 'user', ...extra });

test('free gaps between blocks', () => {
  const gaps = freeGaps([T('a', 0, 9 * 60, 60), T('b', 0, 13 * 60, 60)], 0, { from: 8 * 60, to: 18 * 60, min: 30 });
  assert.deepEqual(gaps.map((g) => [g.start, g.end]), [[480, 540], [600, 780], [840, 1080]]);
});

test('an extra shift moves Kairos-planned blocks to a free slot and never touches ticked or personal blocks', () => {
  const tasks = [
    T('plan-a', 2, 10 * 60, 60, { source: 'plan' }),
    T('plan-b', 2, 11 * 60, 60, { source: 'plan', status: 'done' }),
    T('mine', 2, 10 * 60 + 30, 30),
  ];
  const block = T('shift', 2, 9 * 60, 4 * 60, { source: 'user' });
  const plan = planRoom({ tasks, block, now: { day: 0, min: 0 }, dayStart: 6 * 60, dayEnd: 22 * 60 });
  assert.equal(plan.moves.length, 1);
  assert.equal(plan.moves[0].task.id, 'plan-a');
  assert.ok(plan.moves[0].to.day > 2 || plan.moves[0].to.start >= 13 * 60 || plan.moves[0].to.start + 60 <= 9 * 60);
  assert.deepEqual(plan.conflicts.map((t) => t.id).sort(), ['mine', 'plan-b']);
  const after = applyRoom({ tasks, block, plan });
  assert.ok(after.some((t) => t.id === 'shift'));
  const a = after.find((t) => t.id === 'plan-a');
  assert.ok(!(a.day === 2 && a.start < 13 * 60 && a.start + 60 > 9 * 60));
});

test('nothing is moved into the past, and blocks that fit nowhere are reported', () => {
  const tasks = [T('plan-a', 3, 10 * 60, 60, { source: 'plan' })];
  const block = T('shift', 3, 10 * 60, 60);
  const plan = planRoom({ tasks, block, now: { day: 3, min: 9 * 60 + 30 }, dayStart: 9 * 60, dayEnd: 12 * 60 });
  assert.ok(plan.moves[0].to.start >= 11 * 60 || plan.moves[0].to.day > 3);
  const full = planRoom({ tasks: [T('plan-a', 6, 10 * 60, 60, { source: 'plan' }), T('x', 6, 11 * 60, 60)], block: T('s', 6, 10 * 60, 60), now: { day: 6, min: 0 }, dayStart: 10 * 60, dayEnd: 12 * 60 });
  assert.equal(full.unplaced.length, 1);
  assert.equal(isMovable(T('p', 0, 0, 30, { source: 'plan', priority: true })), false);
});

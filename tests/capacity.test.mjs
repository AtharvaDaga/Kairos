import test from 'node:test';
import assert from 'node:assert/strict';
import { areaAdvice, capacity, quantile, ridgeFit, solve, weightedMean } from '../server/growth/capacity.js';
import { analyseNote, recurringThemes } from '../server/growth/notes.js';
import { BANK, draftQuestions, matchBank } from '../server/growth/questions.js';

const wk = (done, ctx = {}, planned = 20) => ({ planned, done, ctx: { weekType: 'normal', energy: 'medium', deadlines: 0, ...ctx } });

test('weightedMean favours recent weeks', () => {
  assert.ok(weightedMean([10, 10, 20]) > 13);
  assert.equal(weightedMean([]), null);
});
test('quantile interpolates', () => { assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5); });
test('solve and ridge recover a simple line', () => {
  assert.deepEqual(solve([[2, 0], [0, 4]], [2, 8]).map((x) => Math.round(x)), [1, 2]);
  const m = ridgeFit([[0], [1], [2], [3]], [1, 3, 5, 7], 0.0001);
  assert.ok(Math.abs(m.coef[0] - 2) < 0.01 && Math.abs(m.intercept - 1) < 0.05);
});
test('capacity: not enough history says so', () => {
  assert.equal(capacity({ history: [wk(15)], thisWeek: { ctx: {}, planned: 20 } }).verdict, 'unknown');
});
test('capacity: a few weeks use the recent average and a band', () => {
  const r = capacity({ history: [wk(14), wk(16), wk(15), wk(15)], thisWeek: { ctx: {}, planned: 15 } });
  assert.equal(r.method, 'average');
  assert.ok(r.typical.lo <= r.expected && r.expected <= r.typical.hi);
  assert.equal(r.verdict, 'fits');
  assert.equal(capacity({ history: [wk(14), wk(16), wk(15), wk(15)], thisWeek: { ctx: {}, planned: 30 } }).verdict, 'over');
});
test('capacity: with 8+ weeks it learns that busy weeks finish less', () => {
  const h = Array.from({ length: 10 }, (_, i) => (i % 3 === 0 ? wk(10, { weekType: 'busy', deadlines: 1 }) : wk(16)));
  const busy = capacity({ history: h, thisWeek: { ctx: { weekType: 'busy', deadlines: 1 }, planned: 16 } });
  const calm = capacity({ history: h, thisWeek: { ctx: {}, planned: 16 } });
  assert.equal(busy.method, 'ridge');
  assert.ok(busy.expected < calm.expected - 3);
  assert.ok(calm.expected <= 16 * 1.1 + 0.1, 'never above their best week by much');
  assert.ok(busy.effects.length > 0);
});
test('areaAdvice lowers a target only for areas that are not the top priority', () => {
  const [a, b, c] = areaAdvice([
    { id: 'a', name: 'A', target: 6, importance: 2, done: [2, 2, 3] },
    { id: 'b', name: 'B', target: 6, importance: 3, done: [2, 2, 3] },
    { id: 'c', name: 'C', target: 3, importance: 2, done: [4, 4, 5] },
  ]);
  assert.equal(a.suggestion.kind, 'lower');
  assert.equal(b.suggestion.kind, 'keep');
  assert.equal(c.suggestion.kind, 'raise');
});

test('question bank: starters match, unusual priorities are drafted', async () => {
  assert.equal((await matchBank('Diet')).entry?.id, 'diet');
  assert.equal((await matchBank('Family and friends')).entry?.id, 'people');
  assert.equal((await matchBank('Learn guitar')).entry, null);
  assert.ok(draftQuestions('Learn guitar').length >= 1);
  assert.ok(BANK.every((e) => e.questions.length >= 2));
});
test('notes: themes and recurring themes', () => {
  const a = analyseNote('Stressed and tired in the evenings, sleep was poor');
  assert.ok(['stress', 'evenings', 'sleep'].every((k) => a.themes.some((t) => t.key === k)));
  assert.ok(a.sentiment < 0);
  const rec = recurringThemes([{ themes: [{ key: 'stress', label: 'Stress' }] }, { themes: [{ key: 'stress', label: 'Stress' }] }, { themes: [] }]);
  assert.equal(rec[0].key, 'stress');
});

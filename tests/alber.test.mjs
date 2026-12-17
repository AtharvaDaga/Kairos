// Run with: npm test   (Node's built-in test runner, no extra dependencies)
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDay, buildContext, normalizeTasks, describeSchedule } from '../server/alber/context.js';
import { rulesReply } from '../server/alber/rules.js';

const wed = (start, duration, title, extra = {}) => ({ day: 2, start, duration, title, ...extra });

test('normalizeTasks drops malformed rows and sorts by day/time', () => {
  const out = normalizeTasks([wed(600, 30, 'b'), { nope: true }, wed(540, 30, 'a'), null]);
  assert.deepEqual(out.map((t) => t.title), ['a', 'b']);
});

test('analyzeDay merges overlaps, finds gaps and back-to-back tasks', () => {
  const tasks = normalizeTasks([wed(540, 60, 'one'), wed(600, 60, 'two'), wed(780, 30, 'three')]);
  const a = analyzeDay(tasks, 2, 0, 360, 1320);
  assert.equal(a.busyMin, 150); // 9:00-11:00 merged + 30
  assert.equal(a.longestBlock, 120);
  assert.equal(a.backToBack, 1);
  assert.equal(a.midGaps.length, 2); // before 9:00 and 11:00-13:00 (+ trailing handled separately)
  assert.ok(a.gaps.some((g) => g.trailing));
});

test('meal and movement detection', () => {
  const t = normalizeTasks([wed(720, 45, 'Lunch with Sam'), wed(1000, 30, 'Gym', { category: 'health' })]);
  const a = analyzeDay(t, 2);
  assert.equal(a.hasMeal, true);
  assert.equal(a.hasMove, true);
});

test('rules coach answers food, workout and busy-day questions using the schedule', () => {
  const ctx = buildContext({
    tasks: [wed(540, 120, 'Planning'), wed(840, 90, 'Client call', { priority: true })],
    todayIndex: 2,
    nowMin: 500,
    userName: 'Sam',
  });
  assert.match(rulesReply('What should I eat?', ctx), /breakfast|lunch|slot/i);
  assert.match(rulesReply('quick workout please', ctx), /min|walk|squat/i);
  const busy = rulesReply('I have a long busy day', ctx);
  assert.match(busy, /Client call/);
  assert.match(rulesReply('hi', ctx), /Sam/);
});

test('empty schedule is handled gracefully', () => {
  const ctx = buildContext({ tasks: [] });
  assert.match(rulesReply('brief my day', ctx), /Nothing is scheduled/);
  assert.match(describeSchedule(ctx), /no tasks/);
});

test('stress messages get a supportive answer, not a schedule dump', () => {
  const ctx = buildContext({ tasks: [wed(540, 60, 'x')], todayIndex: 2, nowMin: 500 });
  assert.match(rulesReply("I'm so stressed", ctx), /breath/i);
});

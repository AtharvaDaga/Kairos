// Free time and "make room" for the week view. Pure functions on the planner's task shape:
//   { id, day (0 = Monday), start (minutes after midnight), duration, title, status, source, priority, ... }

const overlaps = (a, b) => a.day === b.day && a.start < b.start + b.duration && b.start < a.start + a.duration;

/** Tasks Kairos planned and that nobody has touched since can be moved. Everything else stays put. */
export const isMovable = (t) => t.source === 'plan' && (t.status || 'planned') === 'planned' && !t.priority;

/** Free stretches of a day between from and to, at least `min` minutes long. */
export function freeGaps(tasks, day, { from = 0, to = 1440, min = 30 } = {}) {
  const busy = tasks
    .filter((t) => t.day === day && !t.isExample)
    .map((t) => [Math.max(from, t.start), Math.min(to, t.start + t.duration)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const gaps = [];
  let cursor = from;
  for (const [a, b] of busy) {
    if (a - cursor >= min) gaps.push({ day, start: cursor, end: a, len: a - cursor });
    cursor = Math.max(cursor, b);
  }
  if (to - cursor >= min) gaps.push({ day, start: cursor, end: to, len: to - cursor });
  return gaps;
}

/**
 * What happens to the week when `block` is added on top of it.
 *   conflicts  - tasks the person made (or already ticked) that overlap: they stay, and now overlap.
 *   moves      - Kairos-planned blocks that overlap and found a new free slot { task, to: { day, start } }
 *   unplaced   - Kairos-planned blocks that overlap and cannot fit anywhere else this week
 * `now` ({ day, min }) keeps everything earlier than the present untouched and unused.
 */
export function planRoom({ tasks, block, now = { day: 0, min: 0 }, dayStart = 6 * 60, dayEnd = 22 * 60 }) {
  const real = tasks.filter((t) => !t.isExample);
  const hit = real.filter((t) => overlaps(t, block));
  const conflicts = hit.filter((t) => !isMovable(t));
  const movable = hit.filter(isMovable).sort((a, b) => a.start - b.start);
  const staying = real.filter((t) => !movable.includes(t));
  const taken = [...staying, { ...block, id: '__new__' }];
  const moves = [];
  const unplaced = [];

  for (const t of movable) {
    let best = null;
    // its own day first, then the days after it, then earlier days that have not passed yet
    const order = [t.day, ...Array.from({ length: 6 - t.day }, (_, i) => t.day + 1 + i), ...Array.from({ length: Math.max(0, t.day - now.day) }, (_, i) => now.day + i)].filter((d) => d >= now.day);
    for (const day of order) {
      if (best) break;
      const from = day === now.day ? Math.max(dayStart, now.min) : dayStart;
      const gaps = freeGaps(taken, day, { from, to: dayEnd, min: t.duration });
      if (!gaps.length) continue;
      // closest to where it was; on another day, closest to the same time of day
      let pick = null;
      for (const g of gaps) {
        const start = Math.min(Math.max(t.start, g.start), g.end - t.duration);
        const dist = Math.abs(start - t.start);
        if (!pick || dist < pick.dist) pick = { day, start, dist };
      }
      best = pick;
    }
    if (best) {
      taken.push({ ...t, day: best.day, start: best.start });
      moves.push({ task: t, to: { day: best.day, start: best.start } });
    } else {
      unplaced.push(t);
    }
  }
  return { conflicts, moves, unplaced };
}

/** The task list after the block is added, the moves are made and the unplaced blocks are dropped. */
export function applyRoom({ tasks, block, plan }) {
  const moved = new Map(plan.moves.map((m) => [m.task.id, m.to]));
  const gone = new Set(plan.unplaced.map((t) => t.id));
  return [
    ...tasks.filter((t) => !gone.has(t.id)).map((t) => (moved.has(t.id) ? { ...t, ...moved.get(t.id), source: 'user' } : t)),
    block,
  ];
}

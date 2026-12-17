import {
  DAY_NAMES,
  MONTHS,
  STEP_MIN,
  addDays,
  fmtClock,
  weekId,
  weekOfYearLabel,
  weekRangeLabel,
} from './time.js';
import { XS, colName, makeXlsx } from './xlsx.js';

export function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Tasks sorted for reading: by day, then start time. */
export function sortedAgenda(tasks) {
  return [...tasks].sort((a, b) => (a.day - b.day) || (a.start - b.start));
}

/** "Mon, Sep 28" for a task's day within the week starting at `weekStart`. */
export function dayLabel(weekStart, dayIndex) {
  const d = addDays(weekStart, dayIndex);
  return `${DAY_NAMES[dayIndex]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/**
 * Tasks that fall inside the visible hour range, trimmed to it. Each result
 * has `s` / `e` (clipped start / end in minutes) next to the original task.
 */
export function visibleTasks(tasks, startMin, endMin) {
  return sortedAgenda(tasks)
    .map((t) => {
      const s = Math.max(t.start, startMin);
      const e = Math.min(t.start + t.duration, endMin);
      return e > s ? { ...t, s, e } : null;
    })
    .filter(Boolean);
}

/**
 * Side-by-side lanes for tasks that overlap in time on the same day, so two
 * tasks at the same time never sit on top of each other in an export.
 * Returns `{ items, lanesByDay }`: every item gains `lane` (0-based) and
 * `laneCount` (how many lanes share its overlapping cluster); `lanesByDay[d]`
 * is the most lanes day d ever needs (at least 1).
 */
export function layoutLanes(visible) {
  const items = [];
  const lanesByDay = Array(7).fill(1);

  for (let day = 0; day < 7; day++) {
    const dayItems = visible.filter((t) => t.day === day).sort((a, b) => a.s - b.s || a.e - b.e);
    let cluster = [];
    let laneEnds = [];
    let clusterEnd = -1;

    const closeCluster = () => {
      cluster.forEach((it) => { it.laneCount = laneEnds.length; });
      if (laneEnds.length > lanesByDay[day]) lanesByDay[day] = laneEnds.length;
      cluster = [];
      laneEnds = [];
    };

    dayItems.forEach((t) => {
      if (cluster.length && t.s >= clusterEnd) closeCluster();
      let lane = laneEnds.findIndex((end) => end <= t.s);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(t.e);
      } else {
        laneEnds[lane] = t.e;
      }
      clusterEnd = cluster.length ? Math.max(clusterEnd, t.e) : t.e;
      const item = { ...t, lane };
      cluster.push(item);
      items.push(item);
    });
    if (cluster.length) closeCluster();
  }

  return { items, lanesByDay };
}

// ---------------------------------------------------------------------------
// Excel (.xlsx)
// ---------------------------------------------------------------------------

const DAY_COL_WIDTH = 24;
const TIME_COL_WIDTH = 11;
const ROW_HEIGHT = 20;

function buildCalendarSheet(tasks, weekStart, config) {
  const startMin = config.startHour * 60;
  const endMin = config.endHour * 60;
  const slots = Math.round((endMin - startMin) / STEP_MIN);

  const visible = visibleTasks(tasks, startMin, endMin);
  const { items, lanesByDay } = layoutLanes(visible);

  // Column 0 is the time column; each day then gets one column per lane.
  const dayFirstCol = [];
  let nextCol = 1;
  lanesByDay.forEach((n, d) => { dayFirstCol[d] = nextCol; nextCol += n; });
  const totalCols = nextCol;
  const lastColLetter = colName(totalCols - 1);

  const cols = [TIME_COL_WIDTH];
  lanesByDay.forEach((n) => { for (let i = 0; i < n; i++) cols.push(DAY_COL_WIDTH); });
  const totalWidth = cols.reduce((a, b) => a + b, 0);

  const rowMap = new Map(); // row number -> { r, ht, cells: Map(col -> cell) }
  const merges = [];
  const rowFor = (r, ht) => {
    if (!rowMap.has(r)) rowMap.set(r, { r, ht, cells: new Map() });
    const row = rowMap.get(r);
    if (ht) row.ht = ht;
    return row;
  };
  const put = (r, c, v, s) => { rowFor(r).cells.set(c, { c, v, s }); };
  const fillRange = (r, c0, c1, s) => { for (let c = c0; c <= c1; c++) put(r, c, undefined, s); };

  // Title block.
  rowFor(1, 26);
  put(1, 0, 'Week Planner', XS.TITLE);
  merges.push(`A1:${lastColLetter}1`);
  rowFor(2, 18);
  put(2, 0, `${weekOfYearLabel(weekStart)}  ·  ${weekRangeLabel(weekStart)}`, XS.SUBTITLE);
  merges.push(`A2:${lastColLetter}2`);

  // Day header row (row 3).
  rowFor(3, 28);
  put(3, 0, 'Time', XS.HEADER);
  DAY_NAMES.forEach((name, d) => {
    const c0 = dayFirstCol[d];
    const c1 = c0 + lanesByDay[d] - 1;
    fillRange(3, c0, c1, XS.HEADER);
    put(3, c0, `${name} ${addDays(weekStart, d).getDate()}`, XS.HEADER);
    if (c1 > c0) merges.push(`${colName(c0)}3:${colName(c1)}3`);
  });

  // Empty time grid.
  const firstGridRow = 4;
  for (let i = 0; i < slots; i++) {
    const r = firstGridRow + i;
    const minutes = startMin + i * STEP_MIN;
    const isHour = minutes % 60 === 0;
    rowFor(r, ROW_HEIGHT);
    put(r, 0, isHour ? fmtClock(minutes) : undefined, XS.TIME);
    fillRange(r, 1, totalCols - 1, isHour ? XS.EMPTY_HOUR : XS.EMPTY_QUARTER);
  }
  // Merge each hour label across its four 15-minute rows (like the page).
  for (let i = 0; i + 3 < slots; i += 4) {
    if ((startMin + i * STEP_MIN) % 60 === 0) {
      merges.push(`A${firstGridRow + i}:A${firstGridRow + i + 3}`);
    }
  }
  // Closing line under the last row.
  const closeRow = firstGridRow + slots;
  rowFor(closeRow, 4);
  fillRange(closeRow, 0, totalCols - 1, XS.EMPTY_HOUR);

  // Task blocks: one merged, coloured cell range each.
  items.forEach((t) => {
    const r0 = firstGridRow + Math.round((t.s - startMin) / STEP_MIN);
    const rows = Math.max(1, Math.round((t.e - t.s) / STEP_MIN));
    const r1 = r0 + rows - 1;
    const col = dayFirstCol[t.day] + t.lane;
    const style = t.priority ? XS.TASK_PRIORITY : XS.TASK;
    const title = `${t.priority ? '[PRIORITY] ' : ''}${t.title || 'Untitled'}`;
    const time = `${fmtClock(t.start)}–${fmtClock(t.start + t.duration)}`;
    const text = rows >= 2 ? `${title}\n${time}` : `${title} · ${time}`;
    for (let r = r0; r <= r1; r++) put(r, col, undefined, style);
    put(r0, col, text, style);
    if (r1 > r0) merges.push(`${colName(col)}${r0}:${colName(col)}${r1}`);
  });

  // Priority list under the calendar.
  let r = closeRow + 2;
  rowFor(r, 24);
  put(r, 0, 'Priority', XS.SECTION);
  r += 1;
  const priorityTasks = sortedAgenda(tasks.filter((t) => t.priority));
  if (priorityTasks.length === 0) {
    rowFor(r, 18);
    put(r, 0, 'No priority tasks this week.', XS.SUBTITLE);
  } else {
    priorityTasks.forEach((t) => {
      const text = `${dayLabel(weekStart, t.day)}  ·  ${fmtClock(t.start)}–${fmtClock(t.start + t.duration)}  —  ${t.title || 'Untitled'}${t.notes ? `  —  ${t.notes}` : ''}`;
      const lines = Math.max(1, Math.ceil(text.length / (totalWidth * 0.95)));
      rowFor(r, 18 * lines);
      fillRange(r, 0, totalCols - 1, XS.LIST_PRIORITY);
      put(r, 0, text, XS.LIST_PRIORITY);
      merges.push(`A${r}:${lastColLetter}${r}`);
      r += 1;
    });
  }

  return {
    name: 'Calendar',
    cols,
    rows: [...rowMap.values()].map((row) => ({ r: row.r, ht: row.ht, cells: [...row.cells.values()] })),
    merges,
    freeze: { cols: 1, rows: 3 },
  };
}

function buildTaskListSheet(tasks, weekStart) {
  const rows = [];
  const head = ['Day', 'Date', 'Start', 'End', 'Priority', 'Task', 'Notes'];
  rows.push({ r: 1, ht: 22, cells: head.map((v, c) => ({ c, v, s: XS.LIST_HEAD })) });

  sortedAgenda(tasks).forEach((t, i) => {
    const d = addDays(weekStart, t.day);
    const values = [
      DAY_NAMES[t.day],
      `${MONTHS[d.getMonth()]} ${d.getDate()}`,
      fmtClock(t.start),
      fmtClock(t.start + t.duration),
      t.priority ? 'Yes' : '',
      t.title || '(untitled)',
      t.notes || '',
    ];
    rows.push({
      r: i + 2,
      cells: values.map((v, c) => ({ c, v, s: t.priority && c === 4 ? XS.LIST_PRIORITY : XS.LIST })),
    });
  });

  return {
    name: 'Task list',
    cols: [8, 10, 11, 11, 10, 34, 60],
    rows,
    merges: [],
    freeze: { cols: 0, rows: 1 },
  };
}

/** The whole workbook as bytes: a "Calendar" sheet like the page, plus a plain "Task list". */
export function buildXlsx(tasks, weekStart, config) {
  return makeXlsx([
    buildCalendarSheet(tasks, weekStart, config),
    buildTaskListSheet(tasks, weekStart),
  ]);
}

export function exportXlsx(tasks, weekStart, config) {
  const bytes = buildXlsx(tasks, weekStart, config);
  downloadBlob(
    `week-planner-${weekId(weekStart)}.xlsx`,
    bytes,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
}

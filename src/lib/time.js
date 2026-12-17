export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// Fixed step the whole app snaps to, per the brief: 15 minutes.
export const STEP_MIN = 15;

// The day ends at 24:00 internally; it is shown to people as "11:59 PM".
export const END_OF_DAY_MIN = 24 * 60;

export function pad(n) {
  return String(n).padStart(2, '0');
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function snap(minutes, step = STEP_MIN) {
  return Math.round(minutes / step) * step;
}

/** Monday (00:00) of the week containing `d`. */
export function mondayOf(d) {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  const day = date.getDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return date;
}

export function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function sameDay(a, b) {
  return isoDate(a) === isoDate(b);
}

export function weekId(monday) {
  return isoDate(monday);
}

/** "9:30 AM" style label from minutes-since-midnight. 24:00 reads "11:59 PM". */
export function fmtClock(minutes) {
  if (minutes >= END_OF_DAY_MIN) return '11:59 PM';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const ampm = h < 12 ? 'AM' : 'PM';
  let hh = h % 12;
  if (hh === 0) hh = 12;
  return m === 0 ? `${hh} ${ampm}` : `${hh}:${pad(m)} ${ampm}`;
}

/** "Sep 28–Oct 4, 2026" */
export function weekRangeLabel(monday) {
  const sunday = addDays(monday, 6);
  const sameMonth = monday.getMonth() === sunday.getMonth();
  const left = `${MONTHS[monday.getMonth()]} ${monday.getDate()}`;
  const right = sameMonth
    ? `${sunday.getDate()}, ${sunday.getFullYear()}`
    : `${MONTHS[sunday.getMonth()]} ${sunday.getDate()}, ${sunday.getFullYear()}`;
  return `${left}–${right}`;
}

/**
 * ISO-8601 week number (weeks start on Monday, week 1 is the week that
 * contains the year's first Thursday) and the year that week belongs to.
 */
export function isoWeekOf(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7; // Mon = 1 .. Sun = 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // jump to this week's Thursday
  const year = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return { week, year };
}

/** How many ISO weeks a year has (52 or 53). Dec 28 is always in the last one. */
export function isoWeeksInYear(year) {
  return isoWeekOf(new Date(year, 11, 28)).week;
}

/** "Week 40 of 53" for the week starting on `monday`. */
export function weekOfYearLabel(monday) {
  const { week, year } = isoWeekOf(monday);
  return `Week ${week} of ${isoWeeksInYear(year)}`;
}

/** Options for a <select> of times, every STEP_MIN minutes across a day. */
export function timeOptions(step = STEP_MIN) {
  const out = [];
  for (let m = 0; m <= END_OF_DAY_MIN; m += step) {
    out.push({ value: m, label: fmtClock(m) });
  }
  return out;
}

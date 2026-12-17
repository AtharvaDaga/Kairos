// Calendar helpers on 'YYYY-MM-DD' strings. Everything is done in UTC so a
// date never shifts with the server's own timezone.
const MS = 86400000;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toDate(s).getTime());
export function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export const toIso = (d) => d.toISOString().slice(0, 10);
export const addDays = (iso, n) => toIso(new Date(toDate(iso).getTime() + n * MS));
/** 0 = Monday .. 6 = Sunday */
export const dowMon0 = (iso) => (toDate(iso).getUTCDay() + 6) % 7;
export const mondayOf = (iso) => addDays(iso, -dowMon0(iso));

/** ISO-8601 week number and the year it belongs to. */
export function isoWeek(iso) {
  const d = toDate(iso);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / MS + 1) / 7);
  return { week, year };
}
export const weeksInYear = (year) => isoWeek(`${year}-12-28`).week;
export function weekTitle(monday) {
  const { week, year } = isoWeek(monday);
  return `Week ${week} of ${weeksInYear(year)}`;
}
export function rangeLabel(monday) {
  const a = toDate(monday);
  const b = toDate(addDays(monday, 6));
  const left = `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()}`;
  const right = a.getUTCMonth() === b.getUTCMonth() ? `${b.getUTCDate()}` : `${MONTHS[b.getUTCMonth()]} ${b.getUTCDate()}`;
  return `${left} – ${right}, ${b.getUTCFullYear()}`;
}
export function shortDay(iso) {
  const d = toDate(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function validTz(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock "now" in a timezone: { date, dow (0=Mon), minutes }. */
export function nowInTz(tz = 'UTC', now = new Date()) {
  const zone = validTz(tz) ? tz : 'UTC';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, dow: dowMon0(date), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

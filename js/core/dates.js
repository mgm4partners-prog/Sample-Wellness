// Date helpers. Day keys are local-time strings in the form YYYY-MM-DD.

const pad = (n) => String(n).padStart(2, '0');

export const DAY_MS = 86400000;
export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Date -> 'YYYY-MM-DD' (local). */
export function toKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' -> Date at local midnight. */
export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const today = () => toKey(new Date());

export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function addMonths(key, n) {
  const d = fromKey(key);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toKey(d);
}

/** Whole days from a to b (b - a). */
export function diffDays(a, b) {
  return Math.round((fromKey(b) - fromKey(a)) / DAY_MS);
}

/** Inclusive list of day keys from `from` to `to`. */
export function range(from, to) {
  const out = [];
  if (from > to) return out;
  let k = from;
  while (k <= to) {
    out.push(k);
    k = addDays(k, 1);
  }
  return out;
}

/** Last `n` day keys ending at `end` (inclusive), oldest first. */
export function lastNDays(n, end = today()) {
  return range(addDays(end, -(n - 1)), end);
}

export function weekday(key) {
  return fromKey(key).getDay();
}

export function startOfWeek(key, weekStart = 1) {
  const wd = weekday(key);
  const delta = (wd - weekStart + 7) % 7;
  return addDays(key, -delta);
}

export function endOfWeek(key, weekStart = 1) {
  return addDays(startOfWeek(key, weekStart), 6);
}

export function startOfMonth(key) {
  return key.slice(0, 8) + '01';
}

export function endOfMonth(key) {
  const d = fromKey(key);
  return toKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function daysInMonth(key) {
  return Number(endOfMonth(key).slice(8));
}

export function isToday(key) {
  return key === today();
}

export function isFuture(key) {
  return key > today();
}

/** Human date: 'Mon, Jan 5' or with year when not current year. */
export function formatDay(key, { weekday: showWd = true, year } = {}) {
  const d = fromKey(key);
  const showYear = year ?? d.getFullYear() !== new Date().getFullYear();
  let out = `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
  if (showWd) out = `${WEEKDAYS_SHORT[d.getDay()]}, ${out}`;
  if (showYear) out += `, ${d.getFullYear()}`;
  return out;
}

/** 'Today', 'Yesterday', 'Tomorrow', or formatDay. */
export function relativeDay(key) {
  const t = today();
  if (key === t) return 'Today';
  if (key === addDays(t, -1)) return 'Yesterday';
  if (key === addDays(t, 1)) return 'Tomorrow';
  const diff = diffDays(key, t);
  if (diff > 1 && diff < 7) return `${diff} days ago`;
  return formatDay(key);
}

export function formatMonth(key) {
  const d = fromKey(key);
  return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

/** Date | ISO string -> 'HH:MM' (24h) */
export function toTime(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 'HH:MM' -> minutes since midnight */
export function timeToMinutes(hhmm) {
  if (!hhmm) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function minutesToTime(mins) {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 'HH:MM' -> '7:30 AM' */
export function formatTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 || 12;
  return `${hr}:${pad(m)} ${suffix}`;
}

/** Minutes -> '7h 30m' */
export function formatDuration(totalMinutes) {
  if (totalMinutes == null || isNaN(totalMinutes)) return '—';
  const mins = Math.round(totalMinutes);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

/** Seconds -> 'MM:SS' or 'H:MM:SS' */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Good night';
}

/** Group items with a `date` key into { [weekStartKey]: items[] } */
export function groupByWeek(items, weekStart = 1) {
  const out = {};
  for (const it of items) {
    const k = startOfWeek(it.date, weekStart);
    (out[k] = out[k] || []).push(it);
  }
  return out;
}

export function groupByMonth(items) {
  const out = {};
  for (const it of items) {
    const k = it.date.slice(0, 7);
    (out[k] = out[k] || []).push(it);
  }
  return out;
}

/** Age in years from a birth date key. */
export function age(birthKey) {
  const b = fromKey(birthKey);
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}

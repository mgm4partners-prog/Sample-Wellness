// Mood data access and aggregation helpers (no DOM).

import store from '../../core/store.js';
import { today, addDays, range, weekday, timeToMinutes, toTime, WEEKDAYS_SHORT } from '../../core/dates.js';
import { mean, groupBy, countBy, round } from '../../core/stats.js';

export const RANGE_PRESETS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: 'Year' },
  { value: 'all', label: 'All' },
  { value: 'custom', label: 'Custom' },
];

export const DAY_PARTS = [
  { id: 'night', label: 'Night', hint: '0–5', from: 0, to: 5 * 60 },
  { id: 'morning', label: 'Morning', hint: '5–12', from: 5 * 60, to: 12 * 60 },
  { id: 'afternoon', label: 'Afternoon', hint: '12–17', from: 12 * 60, to: 17 * 60 },
  { id: 'evening', label: 'Evening', hint: '17–21', from: 17 * 60, to: 21 * 60 },
  { id: 'late', label: 'Late', hint: '21–24', from: 21 * 60, to: 24 * 60 },
];

/** Sort comparator: newest first by date then time. */
export const newestFirst = (a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''));
export const oldestFirst = (a, b) => -newestFirst(a, b);

export function allMoods() {
  return store.list('moods').filter((m) => m && m.date && m.score);
}

export function moodsOn(dateKey) {
  return store.byDate('moods', dateKey).sort(oldestFirst);
}

/** Resolve a range state ({preset, from, to}) to concrete {from, to} keys. */
export function resolveRange(rangeState, entries = allMoods()) {
  const end = today();
  const { preset, from, to } = rangeState;
  if (preset === 'custom') {
    const f = from || addDays(end, -29);
    const t = to || end;
    return f <= t ? { from: f, to: t } : { from: t, to: f };
  }
  if (preset === 'all') {
    const first = entries.reduce((min, m) => (m.date < min ? m.date : min), end);
    return { from: first, to: end };
  }
  const days = Number(preset) || 30;
  return { from: addDays(end, -(days - 1)), to: end };
}

export function moodsInRange({ from, to }) {
  return allMoods().filter((m) => m.date >= from && m.date <= to);
}

/** Average of a numeric field over entries (null when no values). */
export function avgOf(entries, field) {
  return mean(entries.map((e) => e[field]).filter((v) => v != null && v !== ''));
}

/** { dateKey: averageScore } for the given entries. */
export function dailyAverages(entries, field = 'score') {
  const out = {};
  const byDay = groupBy(entries, 'date');
  for (const [day, list] of Object.entries(byDay)) out[day] = avgOf(list, field);
  return out;
}

/** Daily series aligned to `days` for a field (mean per day, null when missing). */
export function dailySeriesFor(entries, days, field) {
  const avgs = dailyAverages(entries, field);
  return days.map((d) => (avgs[d] == null ? null : round(avgs[d], 2)));
}

export function dayPartOf(time) {
  const mins = timeToMinutes(time || '12:00');
  return DAY_PARTS.find((p) => mins >= p.from && mins < p.to) || DAY_PARTS[2];
}

/** Average mood and count per part of day. */
export function dayPartStats(entries) {
  const groups = groupBy(entries, (e) => dayPartOf(e.time).id);
  return DAY_PARTS.map((p) => ({ ...p, count: (groups[p.id] || []).length, avg: avgOf(groups[p.id] || [], 'score') }));
}

/** Average mood per weekday, ordered from the configured week start. */
export function weekdayStats(entries, weekStart = 1) {
  const groups = groupBy(entries, (e) => weekday(e.date));
  const order = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
  return order.map((wd) => ({ weekday: wd, label: WEEKDAYS_SHORT[wd], count: (groups[wd] || []).length, avg: avgOf(groups[wd] || [], 'score') }));
}

/** Frequency of values in an array field, sorted desc. */
export function frequency(entries, field, limit = 10) {
  const counts = countBy(entries.filter((e) => Array.isArray(e[field]) && e[field].length), (e) => e[field]);
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([label, value]) => ({ label, value }));
}

/** Average mood when a factor/emotion is present vs overall. */
export function averageByTag(entries, field, minCount = 2) {
  const buckets = {};
  for (const e of entries) {
    for (const tag of e[field] || []) (buckets[tag] = buckets[tag] || []).push(e.score);
  }
  return Object.entries(buckets)
    .filter(([, scores]) => scores.length >= minCount)
    .map(([label, scores]) => ({ label, value: round(mean(scores), 2), count: scores.length }))
    .sort((a, b) => b.value - a.value);
}

/** Days with at least one entry inside a range. */
export function loggedDays(entries) {
  return Array.from(new Set(entries.map((e) => e.date))).sort();
}

/** Best and worst day by average score. */
export function extremeDays(entries) {
  const avgs = Object.entries(dailyAverages(entries));
  if (!avgs.length) return { best: null, worst: null };
  avgs.sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]));
  return { best: { date: avgs[0][0], avg: avgs[0][1] }, worst: { date: avgs[avgs.length - 1][0], avg: avgs[avgs.length - 1][1] } };
}

/** Compare averages of the current range with the equally long range before it. */
export function previousPeriodDelta(rangeKeys, field = 'score') {
  const days = range(rangeKeys.from, rangeKeys.to).length;
  const prev = { from: addDays(rangeKeys.from, -days), to: addDays(rangeKeys.from, -1) };
  const cur = avgOf(moodsInRange(rangeKeys), field);
  const before = avgOf(moodsInRange(prev), field);
  if (cur == null || before == null) return null;
  return round(cur - before, 2);
}

export function newEntryDefaults(dateKey = today()) {
  return {
    date: dateKey,
    time: dateKey === today() ? toTime() : '12:00',
    score: null,
    energy: null,
    stress: null,
    emotions: [],
    factors: [],
    note: '',
  };
}

/** Validate a check-in draft. Returns an error message or null. */
export function validateEntry(draft) {
  if (!draft.score || draft.score < 1 || draft.score > 5) return 'Choose how you feel (1–5).';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date || '')) return 'Pick a valid date.';
  if (draft.date > today()) return 'Check-ins cannot be in the future.';
  if (!/^\d{2}:\d{2}$/.test(draft.time || '')) return 'Pick a valid time.';
  if ((draft.note || '').length > 1000) return 'Notes are limited to 1000 characters.';
  return null;
}

/** Normalize a draft into a record suitable for the store. */
export function toRecord(draft) {
  return {
    date: draft.date,
    time: draft.time,
    score: Number(draft.score),
    energy: draft.energy ? Number(draft.energy) : null,
    stress: draft.stress ? Number(draft.stress) : null,
    emotions: Array.from(new Set(draft.emotions || [])),
    factors: Array.from(new Set(draft.factors || [])),
    note: (draft.note || '').trim(),
  };
}

export function saveEntry(draft, id = null) {
  const record = toRecord(draft);
  return id ? store.update('moods', id, record) : store.add('moods', record);
}

export function deleteEntry(id) {
  return store.remove('moods', id);
}

/** Restore a removed entry (used by undo). */
export function restoreEntry(item) {
  return store.add('moods', item);
}

/** Text search across note, emotions and factors. */
export function matchesQuery(entry, q) {
  if (!q) return true;
  const hay = [entry.note, ...(entry.emotions || []), ...(entry.factors || [])].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every((word) => hay.includes(word));
}

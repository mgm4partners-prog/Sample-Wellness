// Habit domain logic: schedules, logs, completion, streaks and rates.
// Pure helpers read from the store; mutating helpers write through it.

import store from '../../core/store.js';
import {
  today, addDays, addMonths, range, lastNDays, weekday, toKey,
  startOfMonth, endOfMonth, fromKey, MONTHS_SHORT, WEEKDAYS_SHORT,
} from '../../core/dates.js';
import { streaks } from '../../core/stats.js';
import { PALETTE } from '../../core/ui.js';

export const HABIT_CATEGORIES = [
  { value: 'health', label: 'Health' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'mind', label: 'Mind' },
  { value: 'nutrition', label: 'Nutrition' },
  { value: 'sleep', label: 'Sleep' },
  { value: 'productivity', label: 'Productivity' },
  { value: 'learning', label: 'Learning' },
  { value: 'social', label: 'Social' },
  { value: 'home', label: 'Home' },
  { value: 'other', label: 'Other' },
];

export const HABIT_ICONS = [
  'check', 'droplet', 'dumbbell', 'footprints', 'activity', 'book', 'moon', 'sun',
  'bed', 'leaf', 'apple', 'utensils', 'coffee', 'brain', 'wind', 'heart',
  'pill', 'timer', 'clock', 'bell', 'star', 'flame', 'zap', 'sparkles',
  'smile', 'user', 'target', 'gift', 'home', 'list', 'calendar', 'chart',
];

export const SCHEDULE_OPTIONS = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'custom', label: 'Custom' },
];

export const DEFAULT_COLOR = PALETTE[0];

/** A sensible default color per category (all drawn from the shared palette). */
export const PALETTE_BY_CATEGORY = {
  health: PALETTE[0],
  fitness: PALETTE[4],
  mind: PALETTE[2],
  nutrition: PALETTE[6],
  sleep: PALETTE[10],
  productivity: PALETTE[1],
  learning: PALETTE[5],
  social: PALETTE[3],
  home: PALETTE[7],
  other: PALETTE[11],
};
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WORK_DAYS = [1, 2, 3, 4, 5];
const MAX_HISTORY_DAYS = 3 * 366;

/* ------------------------------------------------------------ Lookups */

export function categoryLabel(value) {
  const found = HABIT_CATEGORIES.find((c) => c.value === value);
  return found ? found.label : 'Other';
}

export function byOrder(a, b) {
  return (a.order ?? 0) - (b.order ?? 0) || String(a.createdAt).localeCompare(String(b.createdAt));
}

export function activeHabits() {
  return store.list('habits', (x) => !x.archived).sort(byOrder);
}

export function archivedHabits() {
  return store.list('habits', (x) => x.archived).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function habitLogs(habitId) {
  return store.list('habitLogs', (l) => l.habitId === habitId).sort((a, b) => a.date.localeCompare(b.date));
}

/** Index every log by habit and day for fast lookups while rendering grids. */
export function buildLogIndex(logs = store.list('habitLogs')) {
  const map = new Map();
  for (const log of logs) map.set(`${log.habitId}|${log.date}`, log);
  return {
    get: (habitId, date) => map.get(`${habitId}|${date}`) || null,
    count: (habitId, date) => Number(map.get(`${habitId}|${date}`)?.count) || 0,
  };
}

export function findLog(habitId, date) {
  return store.list('habitLogs', (l) => l.habitId === habitId && l.date === date)[0] || null;
}

/* ------------------------------------------------------------ Schedule */

export function habitTarget(habit) {
  return habit.kind === 'count' ? Math.max(1, Math.round(Number(habit.target) || 1)) : 1;
}

export function scheduledWeekdays(habit) {
  if (habit.schedule === 'weekdays') return WORK_DAYS;
  if (habit.schedule === 'custom') {
    const days = (habit.days || []).map(Number).filter((d) => d >= 0 && d <= 6);
    return days.length ? days : ALL_DAYS;
  }
  return ALL_DAYS;
}

export function isScheduled(habit, dateKey) {
  return scheduledWeekdays(habit).includes(weekday(dateKey));
}

export function scheduleLabel(habit) {
  if (habit.schedule === 'weekdays') return 'Weekdays';
  if (habit.schedule === 'custom') {
    const days = scheduledWeekdays(habit);
    if (days.length === 7) return 'Every day';
    return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAYS_SHORT[d]).join(', ');
  }
  return 'Every day';
}

export function targetLabel(habit) {
  if (habit.kind !== 'count') return 'Once';
  return `${habitTarget(habit).toLocaleString()}${habit.unit ? ` ${habit.unit}` : ''}`;
}

/** First day the habit counts from: creation day, or an earlier backfilled log. */
export function habitStart(habit, logs = habitLogs(habit.id)) {
  const created = habit.createdAt ? toKey(new Date(habit.createdAt)) : today();
  const firstLog = logs.length ? logs.reduce((m, l) => (l.date < m ? l.date : m), logs[0].date) : created;
  const start = firstLog < created ? firstLog : created;
  const floor = addDays(today(), -MAX_HISTORY_DAYS);
  return start < floor ? floor : start;
}

/* ------------------------------------------------------------ Completion */

export function isDone(habit, count) {
  return (Number(count) || 0) >= habitTarget(habit);
}

export function doneDays(habit, logs = habitLogs(habit.id)) {
  return logs.filter((l) => isDone(habit, l.count)).map((l) => l.date);
}

/**
 * Current and longest streaks counted over scheduled days only.
 * Scheduled days are mapped onto a consecutive synthetic calendar so
 * stats.streaks can treat skipped (unscheduled) days as invisible.
 */
export function streakInfo(habit, logs = habitLogs(habit.id)) {
  const start = habitStart(habit, logs);
  const end = today();
  const scheduled = range(start, end).filter((k) => isScheduled(habit, k));
  if (!scheduled.length) return { current: 0, longest: 0 };
  const done = new Set(doneDays(habit, logs));
  const base = '2000-01-01';
  const synthetic = [];
  scheduled.forEach((k, i) => { if (done.has(k)) synthetic.push(addDays(base, i)); });
  const endIndex = isScheduled(habit, end) ? scheduled.length - 1 : scheduled.length;
  return streaks(synthetic, addDays(base, endIndex));
}

/** Completion over the last `days` days, counting scheduled days since the habit started. */
export function completionRate(habit, days, logs = habitLogs(habit.id)) {
  const start = habitStart(habit, logs);
  const window = lastNDays(days).filter((k) => k >= start && isScheduled(habit, k));
  const done = new Set(doneDays(habit, logs));
  const completed = window.filter((k) => done.has(k)).length;
  return { done: completed, scheduled: window.length, rate: window.length ? completed / window.length : 0 };
}

/** Completion rate per calendar month for the last `months` months, oldest first. */
export function monthlyRates(habit, months = 12, logs = habitLogs(habit.id)) {
  const start = habitStart(habit, logs);
  const done = new Set(doneDays(habit, logs));
  const t = today();
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const monthKey = startOfMonth(addMonths(startOfMonth(t), -i));
    const last = endOfMonth(monthKey) < t ? endOfMonth(monthKey) : t;
    const days = range(monthKey, last).filter((k) => k >= start && isScheduled(habit, k));
    const completed = days.filter((k) => done.has(k)).length;
    out.push({
      key: monthKey,
      label: MONTHS_SHORT[fromKey(monthKey).getMonth()],
      done: completed,
      scheduled: days.length,
      rate: days.length ? completed / days.length : null,
    });
  }
  return out;
}

/** Completion rate per weekday (0-6) across the habit's history. */
export function weekdayRates(habit, logs = habitLogs(habit.id)) {
  const start = habitStart(habit, logs);
  const done = new Set(doneDays(habit, logs));
  const totals = ALL_DAYS.map(() => ({ done: 0, scheduled: 0 }));
  for (const k of range(start, today())) {
    if (!isScheduled(habit, k)) continue;
    const t = totals[weekday(k)];
    t.scheduled++;
    if (done.has(k)) t.done++;
  }
  return totals.map((t, d) => ({ day: d, ...t, rate: t.scheduled ? t.done / t.scheduled : null }));
}

export function totalAmount(habit, logs = habitLogs(habit.id)) {
  return logs.reduce((a, l) => a + (Number(l.count) || 0), 0);
}

/** Scheduled habits and how many are done for a day. */
export function dayProgress(habits, date, index = buildLogIndex()) {
  const scheduled = habits.filter((hb) => isScheduled(hb, date));
  const done = scheduled.filter((hb) => isDone(hb, index.count(hb.id, date)));
  return { scheduled: scheduled.length, done: done.length, rate: scheduled.length ? done.length / scheduled.length : 0 };
}

/* ------------------------------------------------------------ Mutations */

/**
 * Set the count for a habit on a day. Removes the log when it becomes empty.
 * Returns { wasDone, isDone, count }.
 */
export function setCount(habit, date, count, note) {
  const existing = findLog(habit.id, date);
  const prevCount = Number(existing?.count) || 0;
  const next = Math.max(0, Math.round(Number(count) || 0));
  const nextNote = note !== undefined ? String(note).trim() : (existing?.note || '');
  if (existing && next === 0 && !nextNote) store.remove('habitLogs', existing.id);
  else if (existing) store.update('habitLogs', existing.id, { count: next, note: nextNote });
  else if (next > 0 || nextNote) store.add('habitLogs', { habitId: habit.id, date, count: next, note: nextNote });
  return { wasDone: isDone(habit, prevCount), isDone: isDone(habit, next), count: next, prevCount };
}

/** Flip a day between empty and fully done. */
export function toggleDay(habit, date) {
  const current = findLog(habit.id, date);
  const count = Number(current?.count) || 0;
  return setCount(habit, date, isDone(habit, count) ? 0 : habitTarget(habit));
}

export function increment(habit, date, delta) {
  const current = Number(findLog(habit.id, date)?.count) || 0;
  return setCount(habit, date, current + delta);
}

export function nextOrder() {
  const all = store.list('habits');
  return all.length ? Math.max(...all.map((x) => Number(x.order) || 0)) + 1 : 0;
}

/** Persist a new order for the given habit ids. */
export function reorder(ids) {
  ids.forEach((id, i) => {
    const habit = store.get('habits', id);
    if (habit && habit.order !== i) store.update('habits', id, { order: i });
  });
}

export function moveHabit(habits, id, delta) {
  const ids = habits.map((x) => x.id);
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return false;
  ids.splice(to, 0, ids.splice(from, 1)[0]);
  reorder(ids);
  return true;
}

export function setArchived(habit, archived) {
  return store.update('habits', habit.id, { archived, order: archived ? habit.order : nextOrder() });
}

export function deleteHabit(habitId) {
  store.removeWhere('habitLogs', (l) => l.habitId === habitId);
  store.remove('habits', habitId);
}

/** Normalise raw form or template values into a habit record. */
export function normalizeHabit(values) {
  const kind = values.kind === 'count' ? 'count' : 'check';
  const schedule = ['daily', 'weekdays', 'custom'].includes(values.schedule) ? values.schedule : 'daily';
  const days = schedule === 'custom' ? (values.days || []).map(Number).filter((d) => d >= 0 && d <= 6).sort() : [];
  return {
    name: String(values.name || '').trim(),
    icon: HABIT_ICONS.includes(values.icon) ? values.icon : 'check',
    color: values.color || DEFAULT_COLOR,
    kind,
    target: kind === 'count' ? Math.max(1, Math.round(Number(values.target) || 1)) : 1,
    unit: kind === 'count' ? String(values.unit || '').trim() : '',
    schedule,
    days,
    timesPerWeek: values.timesPerWeek ? Math.round(Number(values.timesPerWeek)) : null,
    category: HABIT_CATEGORIES.some((c) => c.value === values.category) ? values.category : 'other',
    reminderTime: values.reminderTime || '',
    note: String(values.note || '').trim(),
  };
}

/** Validate habit values; returns an error message or null. */
export function validateHabit(values, existingId) {
  const name = String(values.name || '').trim();
  if (!name) return 'Give your habit a name.';
  if (name.length > 60) return 'Keep the name under 60 characters.';
  const clash = activeHabits().find((x) => x.id !== existingId && x.name.trim().toLowerCase() === name.toLowerCase());
  if (clash) return `You already have an active habit called "${clash.name}".`;
  if (values.kind === 'count') {
    const target = Number(values.target);
    if (!Number.isFinite(target) || target < 1) return 'Daily target must be at least 1.';
    if (target > 100000) return 'Daily target is too large.';
  }
  if (values.schedule === 'custom' && !(values.days || []).length) return 'Pick at least one day for a custom schedule.';
  if (values.timesPerWeek != null && values.timesPerWeek !== '') {
    const perWeek = Number(values.timesPerWeek);
    const possible = values.schedule === 'custom' ? (values.days || []).length : values.schedule === 'weekdays' ? 5 : 7;
    if (perWeek < 1 || perWeek > 7) return 'Weekly goal must be between 1 and 7.';
    if (perWeek > possible) return `Weekly goal can't exceed the ${possible} scheduled days.`;
  }
  return null;
}

export function createHabit(values) {
  return store.add('habits', { ...normalizeHabit(values), archived: false, order: nextOrder() });
}

export function updateHabit(id, values) {
  return store.update('habits', id, normalizeHabit(values));
}

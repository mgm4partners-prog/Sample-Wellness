// Shared data layer for the Today and Insights pages.
// A "dataset" is a one-off snapshot of every collection indexed by day,
// and METRICS describe how to turn a day of records into a single number.

import { list, getSettings } from '../../core/store.js';
import { toKey, weekday, range, addDays } from '../../core/dates.js';
import { sum, mean, groupBy, round, formatNumber } from '../../core/stats.js';
import { kgToDisplay, mlToDisplay, weightUnit, volumeUnit } from '../../core/units.js';

const DATED = ['habitLogs', 'moods', 'journal', 'sleep', 'water', 'body', 'workouts', 'meals', 'meditations', 'focusSessions', 'medLogs', 'goalLogs'];

/** Snapshot all collections once so many per-day lookups stay cheap. */
export function buildDataset() {
  const settings = getSettings();
  const byDate = {};
  const firstDate = {};
  for (const c of DATED) {
    const items = list(c).filter((x) => typeof x.date === 'string');
    byDate[c] = groupBy(items, 'date');
    firstDate[c] = items.reduce((lo, x) => (!lo || x.date < lo ? x.date : lo), null);
  }
  const habits = list('habits').filter((x) => !x.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const meds = list('meds');
  const goals = list('goals');
  const bodyAll = list('body').filter((x) => x.weightKg != null).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { settings, byDate, firstDate, habits, meds, goals, bodyAll };
}

/** Records of `collection` on `day`, sorted by time when present. */
export function entries(ds, collection, day) {
  const items = (ds.byDate[collection] && ds.byDate[collection][day]) || [];
  return items.slice().sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
}

/** True when the user had started logging `collection` by `day`. */
export function tracking(ds, collection, day) {
  const first = ds.firstDate[collection];
  return !!first && day >= first;
}

/* ---------------------------------------------------------------- Habits */

export function habitCreatedDay(habit) {
  if (!habit.createdAt) return null;
  const d = new Date(habit.createdAt);
  return isNaN(d) ? null : toKey(d);
}

/** Whether a habit is scheduled on a given day key. */
export function isHabitScheduled(habit, day) {
  const wd = weekday(day);
  if (habit.schedule === 'weekdays') return wd >= 1 && wd <= 5;
  if (habit.schedule === 'custom') return Array.isArray(habit.days) && habit.days.map(Number).includes(wd);
  return true;
}

/** Habit progress on one day: { count, target, done }. */
export function habitProgress(ds, habit, day) {
  const logs = entries(ds, 'habitLogs', day).filter((l) => l.habitId === habit.id);
  const count = sum(logs.map((l) => l.count ?? 1));
  const target = habit.kind === 'count' ? Math.max(1, Number(habit.target) || 1) : 1;
  return { count, target, done: count >= target, logs };
}

/** Habits that apply to a day (scheduled, not archived, existing by then). */
export function habitsForDay(ds, day) {
  return ds.habits.filter((hb) => {
    const created = habitCreatedDay(hb);
    return isHabitScheduled(hb, day) && (!created || created <= day);
  });
}

/** { done, total, rate } for a day's scheduled habits. */
export function habitSummary(ds, day) {
  const due = habitsForDay(ds, day);
  const done = due.filter((hb) => habitProgress(ds, hb, day).done).length;
  return { done, total: due.length, rate: due.length ? done / due.length : null, due };
}

/* ---------------------------------------------------------------- Medications */

export function isMedDue(med, day) {
  if (med.active === false) return false;
  if (med.startDate && day < med.startDate) return false;
  if (med.endDate && day > med.endDate) return false;
  if (Array.isArray(med.days) && med.days.length && !med.days.map(Number).includes(weekday(day))) return false;
  return true;
}

/** All scheduled doses for a day with their log status. */
export function medDoses(ds, day) {
  const logs = entries(ds, 'medLogs', day);
  const doses = [];
  for (const med of ds.meds) {
    if (!isMedDue(med, day)) continue;
    const times = Array.isArray(med.times) && med.times.length ? med.times : ['09:00'];
    for (const time of times) {
      const log = logs.find((l) => l.medId === med.id && l.time === time) || null;
      doses.push({ med, time, log, status: log ? log.status : 'due' });
    }
  }
  return doses.sort((a, b) => a.time.localeCompare(b.time));
}

/* ---------------------------------------------------------------- Day aggregates */

export function mealTotals(meals) {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  for (const meal of meals) {
    for (const it of meal.items || []) {
      for (const k of Object.keys(totals)) totals[k] += Number(it[k]) || 0;
    }
  }
  for (const k of Object.keys(totals)) totals[k] = round(totals[k], 1);
  return totals;
}

export function latestMood(ds, day) {
  const moods = entries(ds, 'moods', day);
  return moods.length ? moods[moods.length - 1] : null;
}

/** Latest weigh-in on or before `day`, plus the one before it. */
export function weightAsOf(ds, day) {
  let latest = null;
  let previous = null;
  for (const rec of ds.bodyAll) {
    if (rec.date > day) break;
    previous = latest;
    latest = rec;
  }
  return { latest, previous };
}

const avgOf = (items, field) => {
  const v = mean(items.map((x) => x[field]).filter((x) => x != null));
  return v == null ? null : v;
};

/* ---------------------------------------------------------------- Metric definitions */

const fmt = (digits = 0, suffix = '') => (v) => (v == null ? '—' : `${formatNumber(v, digits)}${suffix}`);

/**
 * Each metric returns a value for one day in display units, or null when there is no data.
 * `fill` metrics report 0 on days without records once tracking has started.
 * `weekly` says whether a week should be summarised as a total or as a daily mean.
 */
export const METRICS = [
  {
    id: 'mood', label: 'Mood', icon: 'smile', unit: '/5', color: 'var(--series-4)', page: '/mood', weekly: 'mean', higherIsBetter: true, scale: [1, 5],
    value: (ds, d) => avgOf(entries(ds, 'moods', d), 'score'), format: fmt(1),
  },
  {
    id: 'energy', label: 'Energy', icon: 'zap', unit: '/5', color: 'var(--series-3)', page: '/mood', weekly: 'mean', higherIsBetter: true, scale: [1, 5],
    value: (ds, d) => avgOf(entries(ds, 'moods', d), 'energy'), format: fmt(1),
  },
  {
    id: 'stress', label: 'Stress', icon: 'alert', unit: '/5', color: 'var(--danger)', page: '/mood', weekly: 'mean', higherIsBetter: false, scale: [1, 5],
    value: (ds, d) => avgOf(entries(ds, 'moods', d), 'stress'), format: fmt(1),
  },
  {
    id: 'sleep', label: 'Sleep', icon: 'moon', unit: 'h', color: 'var(--series-5)', page: '/sleep', weekly: 'mean', higherIsBetter: true,
    goal: (s) => s.sleepGoalHours,
    value: (ds, d) => {
      const items = entries(ds, 'sleep', d);
      return items.length ? round(sum(items.map((x) => x.durationMin)) / 60, 2) : null;
    },
    format: fmt(1, 'h'),
  },
  {
    id: 'sleepQuality', label: 'Sleep quality', icon: 'bed', unit: '/5', color: 'var(--series-5)', page: '/sleep', weekly: 'mean', higherIsBetter: true, scale: [1, 5],
    value: (ds, d) => avgOf(entries(ds, 'sleep', d), 'quality'), format: fmt(1),
  },
  {
    id: 'water', label: 'Water', icon: 'droplet', unit: volumeUnit, color: 'var(--series-2)', page: '/water', weekly: 'mean', higherIsBetter: true,
    goal: (s) => mlToDisplay(s.waterGoalMl),
    value: (ds, d) => {
      const items = entries(ds, 'water', d);
      return items.length ? mlToDisplay(sum(items.map((x) => x.ml))) : null;
    },
    format: (v) => (v == null ? '—' : `${formatNumber(v)} ${volumeUnit()}`),
  },
  {
    id: 'coffee', label: 'Coffee drinks', icon: 'coffee', unit: 'cups', color: 'var(--series-3)', page: '/water', weekly: 'mean', higherIsBetter: null, collection: 'water', fill: true,
    value: (ds, d) => entries(ds, 'water', d).filter((x) => x.drink === 'coffee').length, format: fmt(1),
  },
  {
    id: 'calories', label: 'Calories', icon: 'utensils', unit: 'kcal', color: 'var(--series-3)', page: '/nutrition', weekly: 'mean', higherIsBetter: null,
    goal: (s) => s.calorieGoal,
    value: (ds, d) => {
      const meals = entries(ds, 'meals', d);
      return meals.length ? mealTotals(meals).kcal : null;
    },
    format: fmt(0, ' kcal'),
  },
  {
    id: 'protein', label: 'Protein', icon: 'apple', unit: 'g', color: 'var(--series-6)', page: '/nutrition', weekly: 'mean', higherIsBetter: true,
    goal: (s) => s.proteinGoalG,
    value: (ds, d) => {
      const meals = entries(ds, 'meals', d);
      return meals.length ? mealTotals(meals).protein : null;
    },
    format: fmt(0, ' g'),
  },
  {
    id: 'weight', label: 'Weight', icon: 'scale', unit: weightUnit, color: 'var(--series-1)', page: '/body', weekly: 'mean', higherIsBetter: null,
    goal: (s) => (s.weightGoalKg ? kgToDisplay(s.weightGoalKg) : null),
    value: (ds, d) => {
      const recs = entries(ds, 'body', d).filter((x) => x.weightKg != null);
      return recs.length ? kgToDisplay(recs[recs.length - 1].weightKg) : null;
    },
    format: (v) => (v == null ? '—' : `${formatNumber(v, 1)} ${weightUnit()}`),
  },
  {
    id: 'steps', label: 'Steps', icon: 'footprints', unit: 'steps', color: 'var(--series-6)', page: '/body', weekly: 'mean', higherIsBetter: true,
    value: (ds, d) => {
      const recs = entries(ds, 'body', d).filter((x) => x.steps != null);
      return recs.length ? Number(recs[recs.length - 1].steps) : null;
    },
    format: fmt(0),
  },
  {
    id: 'workouts', label: 'Workouts', icon: 'dumbbell', unit: 'sessions', color: 'var(--series-1)', page: '/workouts', weekly: 'total', higherIsBetter: true, collection: 'workouts', fill: true,
    value: (ds, d) => entries(ds, 'workouts', d).length, format: fmt(1),
  },
  {
    id: 'workoutMin', label: 'Active minutes', icon: 'activity', unit: 'min', color: 'var(--series-1)', page: '/workouts', weekly: 'total', higherIsBetter: true, collection: 'workouts', fill: true,
    value: (ds, d) => sum(entries(ds, 'workouts', d).map((x) => x.durationMin)), format: fmt(0, ' min'),
  },
  {
    id: 'mindful', label: 'Mindfulness', icon: 'leaf', unit: 'min', color: 'var(--series-6)', page: '/mindfulness', weekly: 'total', higherIsBetter: true, collection: 'meditations', fill: true,
    goal: (s) => s.mindfulMinutesGoal,
    value: (ds, d) => round(sum(entries(ds, 'meditations', d).map((x) => x.durationSec)) / 60, 1), format: fmt(0, ' min'),
  },
  {
    id: 'focus', label: 'Focus', icon: 'timer', unit: 'min', color: 'var(--series-2)', page: '/focus', weekly: 'total', higherIsBetter: true, collection: 'focusSessions', fill: true,
    goal: (s) => s.focusMinutesGoal,
    value: (ds, d) => sum(entries(ds, 'focusSessions', d).map((x) => x.durationMin)), format: fmt(0, ' min'),
  },
  {
    id: 'habits', label: 'Habit completion', icon: 'habits', unit: '%', color: 'var(--accent)', page: '/habits', weekly: 'mean', higherIsBetter: true, scale: [0, 100],
    value: (ds, d) => {
      const { rate } = habitSummary(ds, d);
      return rate == null ? null : Math.round(rate * 100);
    },
    format: fmt(0, '%'),
  },
  {
    id: 'meds', label: 'Medication adherence', icon: 'pill', unit: '%', color: 'var(--series-4)', page: '/medications', weekly: 'mean', higherIsBetter: true, scale: [0, 100],
    value: (ds, d) => {
      if (!tracking(ds, 'medLogs', d)) return null;
      const doses = medDoses(ds, d);
      if (!doses.length) return null;
      return Math.round((doses.filter((x) => x.status === 'taken').length / doses.length) * 100);
    },
    format: fmt(0, '%'),
  },
];

export const METRIC_BY_ID = Object.fromEntries(METRICS.map((m) => [m.id, m]));

export function metricUnit(m) {
  return typeof m.unit === 'function' ? m.unit() : m.unit;
}

export function metricGoal(m, settings) {
  return m.goal ? m.goal(settings) ?? null : null;
}

/** Value for one day, respecting the zero-fill rule. */
export function metricValue(ds, m, day) {
  if (m.fill && !tracking(ds, m.collection, day)) return null;
  const v = m.value(ds, day);
  return v == null || isNaN(v) ? null : v;
}

/** Values for many days, aligned to `days`. */
export function metricSeries(ds, m, days) {
  return days.map((d) => metricValue(ds, m, d));
}

/** Shift a series by `lag` days: result[i] = values[i + lag] (null past the end). */
export function lagSeries(values, lag) {
  if (!lag) return values.slice();
  return values.map((_, i) => (i + lag < values.length && i + lag >= 0 ? values[i + lag] : null));
}

/** Metrics that have at least `minPoints` values across `days`. */
export function metricsWithData(ds, days, minPoints = 1) {
  return METRICS.filter((m) => metricSeries(ds, m, days).filter((v) => v != null).length >= minPoints);
}

/* ---------------------------------------------------------------- Trackers (for activity views) */

export const TRACKERS = [
  { id: 'habits', label: 'Habits', icon: 'habits', collection: 'habitLogs', page: '/habits' },
  { id: 'mood', label: 'Mood', icon: 'smile', collection: 'moods', page: '/mood' },
  { id: 'journal', label: 'Journal', icon: 'book', collection: 'journal', page: '/journal' },
  { id: 'sleep', label: 'Sleep', icon: 'moon', collection: 'sleep', page: '/sleep' },
  { id: 'water', label: 'Water', icon: 'droplet', collection: 'water', page: '/water' },
  { id: 'nutrition', label: 'Nutrition', icon: 'utensils', collection: 'meals', page: '/nutrition' },
  { id: 'workouts', label: 'Workouts', icon: 'dumbbell', collection: 'workouts', page: '/workouts' },
  { id: 'mindfulness', label: 'Mindfulness', icon: 'leaf', collection: 'meditations', page: '/mindfulness' },
  { id: 'focus', label: 'Focus', icon: 'timer', collection: 'focusSessions', page: '/focus' },
  { id: 'body', label: 'Body', icon: 'scale', collection: 'body', page: '/body' },
  { id: 'meds', label: 'Medications', icon: 'pill', collection: 'medLogs', page: '/medications' },
];

/** Number of records per tracker on a day. */
export function trackerCount(ds, tracker, day) {
  return entries(ds, tracker.collection, day).length;
}

/** How many different trackers have at least one entry on `day`. */
export function trackersLogged(ds, day) {
  return TRACKERS.filter((t) => trackerCount(ds, t, day) > 0).length;
}

/** True if the dataset contains anything at all. */
export function hasAnyData(ds) {
  return Object.values(ds.firstDate).some(Boolean) || ds.habits.length > 0;
}

/** Day keys of the period ending at `end`, plus the matching previous period. */
export function periodDays(days, end) {
  const current = range(addDays(end, -(days - 1)), end);
  const previous = range(addDays(end, -(2 * days - 1)), addDays(end, -days));
  return { current, previous };
}

// Water calculations: daily totals, streaks, pace, distribution and goal suggestions.

import { list, getSettings } from '../../core/store.js';
import { today, lastNDays, timeToMinutes, toTime } from '../../core/dates.js';
import { sum, mean, max, groupBy, streaks, clamp } from '../../core/stats.js';
import { isImperial, ML_PER_OZ } from '../../core/units.js';

export const DRINKS = [
  { value: 'water', label: 'Water', icon: 'droplet', color: 'var(--series-2)' },
  { value: 'tea', label: 'Tea', icon: 'leaf', color: 'var(--series-6)' },
  { value: 'coffee', label: 'Coffee', icon: 'coffee', color: 'var(--series-3)' },
  { value: 'juice', label: 'Juice', icon: 'apple', color: 'var(--series-4)' },
  { value: 'milk', label: 'Milk', icon: 'heart', color: 'var(--series-5)' },
  { value: 'other', label: 'Other', icon: 'sparkles', color: 'var(--series-1)' },
];

const DRINK_MAP = Object.fromEntries(DRINKS.map((d) => [d.value, d]));
export const drinkInfo = (value) => DRINK_MAP[value] || DRINK_MAP.other;

/** Normalized drink type of an entry: missing means water, unknown means other. */
export const drinkType = (entry) => (DRINK_MAP[entry.drink] ? entry.drink : entry.drink ? 'other' : 'water');

/** Weight-based goal: 33 ml per kg of body weight. */
export const ML_PER_KG = 33;

/** Hours of the day considered "awake" for pace tracking. */
export const DAY_START_MIN = 7 * 60;
export const DAY_END_MIN = 22 * 60;

/** Quick-add presets in the user's unit system (amounts stored as ml). */
export function presets() {
  if (isImperial()) {
    return [
      { id: 'cup', label: 'Cup', icon: 'coffee', ml: Math.round(6 * ML_PER_OZ) },
      { id: 'glass', label: 'Glass', icon: 'droplet', ml: Math.round(8 * ML_PER_OZ) },
      { id: 'bottle', label: 'Bottle', icon: 'droplet', ml: Math.round(16.9 * ML_PER_OZ) },
      { id: 'large', label: 'Large bottle', icon: 'droplet', ml: Math.round(24 * ML_PER_OZ) },
    ];
  }
  return [
    { id: 'cup', label: 'Cup', icon: 'coffee', ml: 150 },
    { id: 'glass', label: 'Glass', icon: 'droplet', ml: 250 },
    { id: 'bottle', label: 'Bottle', icon: 'droplet', ml: 500 },
    { id: 'large', label: 'Large bottle', icon: 'droplet', ml: 750 },
  ];
}

export function goalMl() {
  return Number(getSettings().waterGoalMl) || 2000;
}

/** Entries for one day, sorted by time. */
export function entriesFor(date) {
  return list('water', (w) => w.date === date).sort((a, b) => (a.time || '').localeCompare(b.time || '') || (a.createdAt || '').localeCompare(b.createdAt || ''));
}

export function dayTotal(date) {
  return sum(entriesFor(date).map((w) => w.ml));
}

/** Totals per day for the given keys: { [key]: ml }. */
export function totalsByDay(keys) {
  const from = keys[0];
  const to = keys[keys.length - 1];
  const grouped = groupBy(list('water', (w) => w.date >= from && w.date <= to), 'date');
  const out = {};
  for (const k of keys) out[k] = sum((grouped[k] || []).map((w) => w.ml));
  return out;
}

/** Per-drink daily totals aligned to keys, for stacked bars. */
export function drinkSeries(keys) {
  const from = keys[0];
  const to = keys[keys.length - 1];
  const entries = list('water', (w) => w.date >= from && w.date <= to);
  return DRINKS.map((d) => {
    const grouped = groupBy(entries.filter((w) => drinkType(w) === d.value), 'date');
    return { ...d, values: keys.map((k) => sum((grouped[k] || []).map((w) => w.ml))) };
  }).filter((sr) => sr.values.some((v) => v > 0));
}

/** Current and longest streak of days meeting the goal. */
export function goalStreak(goal = goalMl()) {
  const grouped = groupBy(list('water'), 'date');
  const metDays = Object.keys(grouped).filter((k) => sum(grouped[k].map((w) => w.ml)) >= goal);
  return { ...streaks(metDays), metDays: metDays.length };
}

/** Summary over the last `days`: average of logged days, days met, best day. */
export function periodSummary(days, goal = goalMl()) {
  const keys = lastNDays(days);
  const totals = totalsByDay(keys);
  const logged = keys.filter((k) => totals[k] > 0);
  const values = logged.map((k) => totals[k]);
  const bestKey = logged.reduce((best, k) => (best == null || totals[k] > totals[best] ? k : best), null);
  return {
    keys,
    totals,
    loggedDays: logged.length,
    average: mean(values),
    metDays: logged.filter((k) => totals[k] >= goal).length,
    bestKey,
    best: max(values),
    total: sum(values),
  };
}

/** Average ml per hour of day across logged days in the window. */
export function hourlyDistribution(days = 30) {
  const keys = lastNDays(days);
  const entries = list('water', (w) => w.date >= keys[0] && w.date <= keys[keys.length - 1]);
  const loggedDays = new Set(entries.map((w) => w.date)).size || 1;
  const buckets = new Array(24).fill(0);
  for (const w of entries) {
    const hour = clamp(Math.floor(timeToMinutes(w.time || '12:00') / 60), 0, 23);
    buckets[hour] += w.ml || 0;
  }
  return { values: buckets.map((v) => Math.round(v / loggedDays)), loggedDays: entries.length ? loggedDays : 0 };
}

/** Peak drinking window (3 consecutive hours with most intake). */
export function peakWindow(values) {
  let bestStart = null;
  let bestSum = 0;
  for (let i = 0; i <= 21; i++) {
    const s = values[i] + values[i + 1] + values[i + 2];
    if (s > bestSum) { bestSum = s; bestStart = i; }
  }
  return bestStart == null ? null : { start: bestStart, end: bestStart + 3, ml: bestSum };
}

/** Totals by drink type over the window. */
export function drinkBreakdown(days = 30) {
  const keys = lastNDays(days);
  const entries = list('water', (w) => w.date >= keys[0] && w.date <= keys[keys.length - 1]);
  const totals = {};
  for (const w of entries) {
    const type = drinkType(w);
    totals[type] = (totals[type] || 0) + (w.ml || 0);
  }
  return DRINKS.map((d) => ({ ...d, ml: totals[d.value] || 0 })).filter((d) => d.ml > 0).sort((a, b) => b.ml - a.ml);
}

/** Latest recorded body weight in kg, or null. */
export function latestWeightKg() {
  const withWeight = list('body', (b) => b.weightKg != null && b.weightKg > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  return withWeight.length ? { kg: withWeight[0].weightKg, date: withWeight[0].date } : null;
}

/** Suggested daily goal from body weight, rounded to 50 ml. */
export function suggestedGoal() {
  const w = latestWeightKg();
  if (!w) return null;
  return { ml: Math.round((w.kg * ML_PER_KG) / 50) * 50, weightKg: w.kg, date: w.date };
}

/**
 * Where you should be by now if intake were spread evenly over the waking day.
 * Only meaningful for today; returns null for other days.
 */
export function paceFor(date, total, goal = goalMl()) {
  if (date !== today()) return null;
  const now = timeToMinutes(toTime());
  const frac = clamp((now - DAY_START_MIN) / (DAY_END_MIN - DAY_START_MIN), 0, 1);
  const expected = Math.round(goal * frac);
  return { expected, diff: total - expected, frac };
}

/** Validate a manual entry. Returns an error string or null. */
export function validateEntry({ ml, date, time, drink }) {
  if (!date) return 'Choose a date.';
  if (date > today()) return 'You cannot log drinks in the future.';
  if (!time) return 'Choose a time.';
  if (!DRINK_MAP[drink]) return 'Choose a drink type.';
  if (ml == null || !Number.isFinite(ml) || ml <= 0) return 'Enter an amount greater than zero.';
  if (ml > 5000) return 'That is more than 5 litres in one go. Split it into separate entries.';
  return null;
}

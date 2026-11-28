// Body measurement definitions and calculations.

import { list, getSettings } from '../../core/store.js';
import { today, addDays, diffDays, lastNDays } from '../../core/dates.js';
import { round, slope, movingAverage, mean } from '../../core/stats.js';
import { kgToDisplay, displayToKg, cmToDisplay, displayToCm, weightUnit, lengthUnit, bmi, bmiCategory } from '../../core/units.js';

/**
 * Metric catalogue. `kind` selects unit conversion:
 * weight (kg), length (cm), or plain numbers stored as-is.
 * `better` tells which direction counts as an improvement for colouring changes.
 */
export const METRICS = [
  { key: 'weightKg', label: 'Weight', kind: 'weight', icon: 'scale', min: 20, max: 400, better: 'goal' },
  { key: 'bodyFatPct', label: 'Body fat', kind: 'plain', unit: '%', icon: 'activity', min: 2, max: 70, step: 0.1, better: 'down' },
  { key: 'waistCm', label: 'Waist', kind: 'length', icon: 'ruler', min: 30, max: 250, better: 'down' },
  { key: 'hipCm', label: 'Hip', kind: 'length', icon: 'ruler', min: 30, max: 250, better: null },
  { key: 'chestCm', label: 'Chest', kind: 'length', icon: 'ruler', min: 40, max: 250, better: null },
  { key: 'armCm', label: 'Arm', kind: 'length', icon: 'ruler', min: 10, max: 100, better: null },
  { key: 'thighCm', label: 'Thigh', kind: 'length', icon: 'ruler', min: 20, max: 150, better: null },
  { key: 'restingHr', label: 'Resting HR', kind: 'plain', unit: 'bpm', icon: 'heart', min: 25, max: 220, step: 1, better: 'down' },
  { key: 'systolic', label: 'Systolic BP', kind: 'plain', unit: 'mmHg', icon: 'heart', min: 60, max: 260, step: 1, better: 'down' },
  { key: 'diastolic', label: 'Diastolic BP', kind: 'plain', unit: 'mmHg', icon: 'heart', min: 30, max: 160, step: 1, better: 'down' },
  { key: 'steps', label: 'Steps', kind: 'plain', unit: 'steps', icon: 'footprints', min: 0, max: 150000, step: 1, better: 'up' },
];

export const METRIC_MAP = Object.fromEntries(METRICS.map((m) => [m.key, m]));
export const LENGTH_KEYS = ['waistCm', 'hipCm', 'chestCm', 'armCm', 'thighCm'];

export function unitFor(metric) {
  if (metric.kind === 'weight') return weightUnit();
  if (metric.kind === 'length') return lengthUnit();
  return metric.unit || '';
}

/** Stored metric value -> display number. */
export function toDisplay(metric, value) {
  if (value == null) return null;
  if (metric.kind === 'weight') return kgToDisplay(value);
  if (metric.kind === 'length') return cmToDisplay(value);
  return metric.key === 'bodyFatPct' ? round(value, 1) : round(value, 0);
}

/** Display number -> stored metric value. */
export function fromDisplay(metric, value) {
  if (value == null || value === '') return null;
  if (metric.kind === 'weight') return round(displayToKg(value), 2);
  if (metric.kind === 'length') return round(displayToCm(value), 1);
  return Number(value);
}

export function formatMetric(metric, value, { withUnit = true } = {}) {
  const v = toDisplay(metric, value);
  if (v == null) return '—';
  const num = metric.key === 'steps' ? v.toLocaleString() : String(v);
  const unit = unitFor(metric);
  return withUnit && unit ? `${num}${unit === '%' ? '' : ' '}${unit}` : num;
}

/** Signed change in display units. */
export function formatChange(metric, delta) {
  if (delta == null) return '—';
  const display = metric.kind === 'weight' ? kgToDisplay(Math.abs(delta)) : metric.kind === 'length' ? cmToDisplay(Math.abs(delta)) : round(Math.abs(delta), metric.key === 'bodyFatPct' ? 1 : 0);
  if (!display) return '±0';
  const unit = unitFor(metric);
  return `${delta > 0 ? '+' : '−'}${metric.key === 'steps' ? display.toLocaleString() : display}${unit === '%' ? ' pts' : unit ? ' ' + unit : ''}`;
}

/** All entries sorted newest first. */
export function allEntries() {
  return list('body').sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/** Newest entry (on or before `onOrBefore`) that has a value for `key`. */
export function latestWith(key, entries = allEntries(), onOrBefore = null) {
  return entries.find((e) => e[key] != null && e[key] !== '' && (!onOrBefore || e.date <= onOrBefore)) || null;
}

/**
 * Latest value for a metric plus change vs the value recorded on or before
 * 7 and 30 days earlier than the latest reading.
 */
export function latestSummary(key, entries = allEntries()) {
  const latest = latestWith(key, entries);
  if (!latest) return null;
  const ref = (days) => {
    const prev = latestWith(key, entries, addDays(latest.date, -days));
    return prev ? { value: prev[key], date: prev.date, delta: latest[key] - prev[key] } : null;
  };
  return { value: latest[key], date: latest.date, week: ref(7), month: ref(30) };
}

/** Last value per day for a metric over the given day keys. */
export function dailyValues(key, keys, entries = allEntries()) {
  const byDay = {};
  for (const e of entries) if (e[key] != null && byDay[e.date] == null) byDay[e.date] = e[key];
  return keys.map((k) => (byDay[k] == null ? null : Number(byDay[k])));
}

/**
 * Seven-day moving average that only starts once data exists, so a gap
 * before the first reading is not drawn.
 */
export function smoothed(values, window = 7) {
  const ma = movingAverage(values, window);
  let seen = false;
  return ma.map((v, i) => {
    if (values[i] != null) seen = true;
    return seen ? v : null;
  });
}

/** Days in a range starting from the first logged date (capped by `maxDays`). */
export function chartDays(key, maxDays, entries = allEntries()) {
  const first = entries.filter((e) => e[key] != null).map((e) => e.date).sort()[0];
  if (!first) return lastNDays(maxDays);
  const span = Math.min(maxDays, Math.max(7, diffDays(first, today()) + 1));
  return lastNDays(span);
}

/** BMI details using the saved height. */
export function bmiInfo(entries = allEntries()) {
  const { heightCm } = getSettings();
  const latest = latestWith('weightKg', entries);
  if (!heightCm || !latest) return { heightCm, weightKg: latest?.weightKg ?? null, value: null, category: '' };
  const value = bmi(latest.weightKg, heightCm);
  const m = heightCm / 100;
  return {
    heightCm,
    weightKg: latest.weightKg,
    value,
    category: bmiCategory(value),
    healthyMinKg: round(18.5 * m * m, 1),
    healthyMaxKg: round(24.9 * m * m, 1),
  };
}

/** Position (0-100%) of a BMI value on a 15-40 scale for the gauge marker. */
export function bmiPosition(value) {
  if (value == null) return null;
  return Math.max(0, Math.min(100, ((value - 15) / 25) * 100));
}

/** Waist-to-hip ratio with general reference bands. */
export function waistHip(entries = allEntries()) {
  const both = entries.find((e) => e.waistCm && e.hipCm);
  if (!both) return null;
  const ratio = round(both.waistCm / both.hipCm, 2);
  let band;
  if (ratio < 0.85) band = { label: 'Lower range', tone: 'success' };
  else if (ratio < 0.95) band = { label: 'Moderate range', tone: 'warning' };
  else band = { label: 'Higher range', tone: 'danger' };
  return { ratio, date: both.date, waistCm: both.waistCm, hipCm: both.hipCm, band };
}

/** General blood pressure categories (informational, adult reference ranges). */
export function bpCategory(systolic, diastolic) {
  if (!systolic || !diastolic) return null;
  if (systolic > 180 || diastolic > 120) return { key: 'crisis', label: 'Very high', tone: 'danger', text: 'Readings this high warrant prompt attention from a health professional.' };
  if (systolic >= 140 || diastolic >= 90) return { key: 'stage2', label: 'High (stage 2)', tone: 'danger', text: 'Consider discussing these readings with a health professional.' };
  if (systolic >= 130 || diastolic >= 80) return { key: 'stage1', label: 'High (stage 1)', tone: 'warning', text: 'Above the usual reference range. Track over time and consider checking in with a professional.' };
  if (systolic >= 120) return { key: 'elevated', label: 'Elevated', tone: 'warning', text: 'Slightly above the normal reference range.' };
  if (systolic < 90 || diastolic < 60) return { key: 'low', label: 'Low', tone: 'info', text: 'Below the typical range. Fine for many people; mention it if you feel dizzy or faint.' };
  return { key: 'normal', label: 'Normal', tone: 'success', text: 'Within the usual adult reference range.' };
}

export const BP_BANDS = [
  { label: 'Normal', range: '< 120 and < 80', tone: 'success' },
  { label: 'Elevated', range: '120–129 and < 80', tone: 'warning' },
  { label: 'High (stage 1)', range: '130–139 or 80–89', tone: 'warning' },
  { label: 'High (stage 2)', range: '≥ 140 or ≥ 90', tone: 'danger' },
  { label: 'Very high', range: '> 180 or > 120', tone: 'danger' },
];

/** Recent blood pressure readings, newest first. */
export function bpReadings(entries = allEntries(), limit = 10) {
  return entries.filter((e) => e.systolic && e.diastolic).slice(0, limit);
}

/**
 * Weight goal progress: distance remaining, direction, and an estimated date
 * based on the slope of the last 30 days of readings.
 */
export function weightGoalProgress(entries = allEntries()) {
  const goal = getSettings().weightGoalKg;
  const latest = latestWith('weightKg', entries);
  if (!goal || !latest) return { goal, latest: latest?.weightKg ?? null };
  const keys = lastNDays(30);
  const values = dailyValues('weightKg', keys, entries);
  const perDay = slope(values);
  const remaining = goal - latest.weightKg;
  const start = entries.filter((e) => e.weightKg != null).map((e) => e.weightKg).pop();
  const totalSpan = goal - start;
  const progress = totalSpan ? Math.max(0, Math.min(100, ((latest.weightKg - start) / totalSpan) * 100)) : 100;
  let etaDays = null;
  if (Math.abs(remaining) < 0.05) etaDays = 0;
  else if (perDay && Math.sign(perDay) === Math.sign(remaining) && values.filter((v) => v != null).length >= 3) {
    etaDays = Math.ceil(remaining / perDay);
  }
  return {
    goal,
    latest: latest.weightKg,
    remaining,
    startKg: start,
    progress: Math.round(progress),
    perWeekKg: perDay * 7,
    etaDays,
    etaDate: etaDays != null && etaDays < 3650 ? addDays(today(), etaDays) : null,
  };
}

/** Average steps per day over the last `days` days with entries. */
export function averageSteps(days = 7, entries = allEntries()) {
  const from = addDays(today(), -(days - 1));
  return mean(entries.filter((e) => e.date >= from && e.steps != null).map((e) => e.steps));
}

/** Validate converted values. Returns an error string or null. */
export function validateEntry(record) {
  if (!record.date) return 'Choose a date.';
  if (record.date > today()) return 'The date cannot be in the future.';
  const hasValue = METRICS.some((m) => record[m.key] != null);
  if (!hasValue) return 'Enter at least one measurement.';
  for (const m of METRICS) {
    const v = record[m.key];
    if (v == null) continue;
    if (!Number.isFinite(v) || v < m.min || v > m.max) {
      return `${m.label} should be between ${formatMetric(m, m.min)} and ${formatMetric(m, m.max)}.`;
    }
  }
  if ((record.systolic == null) !== (record.diastolic == null)) return 'Enter both systolic and diastolic blood pressure.';
  if (record.systolic != null && record.systolic <= record.diastolic) return 'Systolic (top number) should be higher than diastolic.';
  return null;
}

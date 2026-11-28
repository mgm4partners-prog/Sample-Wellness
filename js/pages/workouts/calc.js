// Calculations for workouts: calories, volume, personal records, weekly
// aggregates and streaks. Pure functions apart from reading body weight.

import { list } from '../../core/store.js';
import { addDays, startOfWeek, today, timeToMinutes } from '../../core/dates.js';
import { round, sum, formatNumber } from '../../core/stats.js';
import { kgToDisplay, weightUnit, distanceUnit, isImperial, KM_PER_MI } from '../../core/units.js';
import { findExercise, MUSCLES, MEASURES } from '../../data/exercises.js';
import { typeInfo, INTENSITY_FACTORS, DEFAULT_BODY_WEIGHT_KG, WORKOUT_TYPES } from './constants.js';

/* ---------------------------------------------------------------- Body weight & calories */

/** Most recent logged body weight in kg, or null. */
export function latestWeightKg() {
  const entries = list('body', (b) => b.weightKg != null && b.weightKg > 0);
  if (!entries.length) return null;
  entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return entries[0].weightKg;
}

/** Body weight used for estimates: latest log or a sensible default. */
export function weightForEstimates() {
  return latestWeightKg() ?? DEFAULT_BODY_WEIGHT_KG;
}

// Speed (km/h) to MET tables, adapted from published activity compendium ranges.
const SPEED_MET = {
  run: [[6.4, 6.0], [8.0, 8.3], [9.7, 9.8], [11.3, 11.0], [12.9, 11.8], [14.5, 12.8], [16.1, 14.5], [19.3, 19.0]],
  walk: [[3.2, 2.8], [4.0, 3.0], [4.8, 3.5], [5.6, 4.3], [6.4, 5.0], [7.2, 7.0]],
  cycle: [[12, 4.0], [16, 6.8], [19, 8.0], [22.5, 10.0], [25.7, 12.0], [32, 15.8]],
};

function interpolate(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    const [x0, y0] = table[i - 1];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return table[table.length - 1][1];
}

/**
 * MET value for a workout. Distance-based types use speed when both distance
 * and duration are known; otherwise the type's base MET scaled by intensity.
 */
export function metFor({ type, intensity = 3, durationMin, distanceKm }) {
  const table = SPEED_MET[type];
  if (table && distanceKm > 0 && durationMin > 0) {
    const speed = distanceKm / (durationMin / 60);
    return round(interpolate(table, speed), 1);
  }
  const factor = INTENSITY_FACTORS[Math.min(5, Math.max(1, Number(intensity) || 3)) - 1];
  return round(typeInfo(type).met * factor, 1);
}

/** Estimated kcal: MET × body weight (kg) × hours. */
export function estimateCalories(workout, weightKg = weightForEstimates()) {
  const minutes = Number(workout.durationMin) || 0;
  if (!minutes) return 0;
  return Math.round(metFor(workout) * weightKg * (minutes / 60));
}

/* ---------------------------------------------------------------- Sets & volume */

export function measureOf(name) {
  const ex = findExercise(name);
  return ex ? ex.measure : 'reps';
}

export function measureLabel(name) {
  return MEASURES[measureOf(name)] || 'reps';
}

export function muscleOf(name) {
  const ex = findExercise(name);
  return ex ? ex.muscle : 'other';
}

/** A set counts toward stats unless it was explicitly left unticked. */
export const isCounted = (set) => set && set.done !== false;

/** Epley estimated one-rep max. */
export function epley(weightKg, reps) {
  const w = Number(weightKg);
  const r = Number(reps);
  if (!w || !r || r < 1 || r > 20) return null;
  return r === 1 ? w : w * (1 + r / 30);
}

export function setVolume(set) {
  return (Number(set.reps) || 0) * (Number(set.weightKg) || 0);
}

/** Aggregate numbers for one exercise entry (counted sets only). */
export function exerciseTotals(exercise) {
  const sets = (exercise.sets || []).filter(isCounted);
  const timed = measureOf(exercise.name) !== 'reps';
  let maxWeight = 0;
  let best1RM = 0;
  let maxReps = 0;
  for (const st of sets) {
    maxWeight = Math.max(maxWeight, Number(st.weightKg) || 0);
    maxReps = Math.max(maxReps, Number(st.reps) || 0);
    if (!timed) best1RM = Math.max(best1RM, epley(st.weightKg, st.reps) || 0);
  }
  return {
    sets: sets.length,
    reps: sum(sets.map((st) => st.reps)),
    volume: timed ? 0 : sum(sets.map(setVolume)),
    maxWeight,
    best1RM,
    maxReps,
  };
}

export function workoutVolume(workout) {
  return sum((workout.exercises || []).map((ex) => exerciseTotals(ex).volume));
}

export function workoutSetCount(workout) {
  return sum((workout.exercises || []).map((ex) => (ex.sets || []).filter(isCounted).length));
}

/* ---------------------------------------------------------------- History & records */

function sortNewestFirst(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return timeToMinutes(b.time) - timeToMinutes(a.time);
}

export function sortWorkouts(workouts) {
  return workouts.slice().sort(sortNewestFirst);
}

/**
 * Every session that included `name`, newest first.
 * Each entry: { workoutId, date, title, sets, maxWeight, best1RM, volume, maxReps, reps }
 */
export function exerciseHistory(workouts, name, { excludeId } = {}) {
  const key = String(name).trim().toLowerCase();
  const out = [];
  for (const w of sortWorkouts(workouts)) {
    if (excludeId && w.id === excludeId) continue;
    const matches = (w.exercises || []).filter((ex) => String(ex.name).trim().toLowerCase() === key);
    if (!matches.length) continue;
    const merged = { name, sets: matches.flatMap((ex) => ex.sets || []) };
    const totals = exerciseTotals(merged);
    if (!totals.sets) continue;
    out.push({ workoutId: w.id, date: w.date, title: w.title, sets: merged.sets.filter(isCounted), ...totals });
  }
  return out;
}

/** Personal records from an exercise history list. */
export function personalRecords(history) {
  const pr = { maxWeight: null, best1RM: null, maxVolume: null, maxReps: null, sessions: history.length };
  for (const h of history) {
    if (h.maxWeight > 0 && (!pr.maxWeight || h.maxWeight > pr.maxWeight.value)) {
      const set = h.sets.reduce((best, st) => ((Number(st.weightKg) || 0) > (Number(best.weightKg) || 0) ? st : best), h.sets[0]);
      pr.maxWeight = { value: h.maxWeight, reps: set.reps, date: h.date, workoutId: h.workoutId };
    }
    if (h.best1RM > 0 && (!pr.best1RM || h.best1RM > pr.best1RM.value)) {
      pr.best1RM = { value: h.best1RM, date: h.date, workoutId: h.workoutId };
    }
    if (h.volume > 0 && (!pr.maxVolume || h.volume > pr.maxVolume.value)) {
      pr.maxVolume = { value: h.volume, date: h.date, workoutId: h.workoutId };
    }
    if (h.maxReps > 0 && (!pr.maxReps || h.maxReps > pr.maxReps.value)) {
      pr.maxReps = { value: h.maxReps, date: h.date, workoutId: h.workoutId };
    }
  }
  return pr;
}

/** Records for every exercise ever logged: [{ name, muscle, records, lastDate }] */
export function allExerciseRecords(workouts) {
  const names = new Map();
  for (const w of workouts) {
    for (const ex of w.exercises || []) {
      const key = String(ex.name).trim().toLowerCase();
      if (key && !names.has(key)) names.set(key, ex.name.trim());
    }
  }
  return Array.from(names.values()).map((name) => {
    const history = exerciseHistory(workouts, name);
    return { name, muscle: muscleOf(name), records: personalRecords(history), lastDate: history[0] ? history[0].date : null };
  }).filter((r) => r.records.sessions > 0);
}

/**
 * Compare a workout against everything logged before it and list new records.
 * Returns [{ name, kind: 'weight'|'1rm'|'volume'|'reps', value }].
 */
export function detectNewRecords(workout, workouts) {
  const earlier = workouts.filter((w) => w.id !== workout.id && w.date <= workout.date);
  const found = [];
  for (const ex of workout.exercises || []) {
    const totals = exerciseTotals(ex);
    if (!totals.sets) continue;
    const prev = personalRecords(exerciseHistory(earlier, ex.name));
    if (!prev.sessions) continue;
    const timed = measureOf(ex.name) !== 'reps';
    if (!timed && totals.maxWeight > 0 && totals.maxWeight > (prev.maxWeight ? prev.maxWeight.value : 0)) {
      found.push({ name: ex.name, kind: 'weight', value: totals.maxWeight });
    } else if (!timed && totals.best1RM > 0 && totals.best1RM > (prev.best1RM ? prev.best1RM.value : 0)) {
      found.push({ name: ex.name, kind: '1rm', value: totals.best1RM });
    } else if (totals.volume > 0 && totals.volume > (prev.maxVolume ? prev.maxVolume.value : 0)) {
      found.push({ name: ex.name, kind: 'volume', value: totals.volume });
    } else if ((timed || !totals.maxWeight) && totals.maxReps > (prev.maxReps ? prev.maxReps.value : 0)) {
      found.push({ name: ex.name, kind: 'reps', value: totals.maxReps });
    }
  }
  return found;
}

export function describeRecord(rec) {
  if (rec.kind === 'weight') return `${rec.name}: heaviest set ${formatWeight(rec.value)}`;
  if (rec.kind === '1rm') return `${rec.name}: est. 1RM ${formatWeight(rec.value)}`;
  if (rec.kind === 'volume') return `${rec.name}: best volume ${formatVolume(rec.value)}`;
  return `${rec.name}: best set ${rec.value} ${measureLabel(rec.name)}`;
}

/** The counted sets from the most recent earlier session of `name`. */
export function previousSets(workouts, name, { excludeId, beforeDate } = {}) {
  const pool = beforeDate ? workouts.filter((w) => w.date <= beforeDate) : workouts;
  const history = exerciseHistory(pool, name, { excludeId });
  return history.length ? history[0].sets : [];
}

/* ---------------------------------------------------------------- Weeks & streaks */

/** Weekly buckets ending with the week containing `end`, oldest first. */
export function weekBuckets(workouts, weeks, weekStart = 1, end = today()) {
  const lastStart = startOfWeek(end, weekStart);
  const buckets = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(lastStart, -7 * i);
    buckets.push({ start, end: addDays(start, 6), items: [] });
  }
  const index = new Map(buckets.map((b) => [b.start, b]));
  for (const w of workouts) {
    const b = index.get(startOfWeek(w.date, weekStart));
    if (b) b.items.push(w);
  }
  return buckets.map((b) => ({ ...b, ...totalsFor(b.items) }));
}

export function totalsFor(items) {
  return {
    count: items.length,
    minutes: sum(items.map((w) => w.durationMin)),
    calories: sum(items.map((w) => w.calories)),
    distanceKm: sum(items.map((w) => w.distanceKm)),
    volume: sum(items.map(workoutVolume)),
    activeDays: new Set(items.map((w) => w.date)).size,
  };
}

function weekRuns(weekSet, currentWeek) {
  // The current week is still in progress, so an empty current week does not break the streak.
  let current = 0;
  let k = weekSet.has(currentWeek) ? currentWeek : addDays(currentWeek, -7);
  while (weekSet.has(k)) {
    current++;
    k = addDays(k, -7);
  }
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const wk of Array.from(weekSet).sort()) {
    run = prev && addDays(prev, 7) === wk ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = wk;
  }
  return { current, longest };
}

/**
 * Streaks of consecutive weeks: `active` = at least one workout,
 * `goal` = met the weekly workout goal.
 */
export function weekStreaks(workouts, weekStart = 1, goal = 3) {
  const counts = new Map();
  for (const w of workouts) {
    const k = startOfWeek(w.date, weekStart);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const currentWeek = startOfWeek(today(), weekStart);
  const active = new Set(counts.keys());
  const met = new Set(Array.from(counts.entries()).filter(([, c]) => c >= Math.max(1, goal)).map(([k]) => k));
  return { active: weekRuns(active, currentWeek), goal: weekRuns(met, currentWeek) };
}

/* ---------------------------------------------------------------- Breakdowns */

export function typeBreakdown(workouts) {
  const map = new Map();
  for (const w of workouts) {
    const t = typeInfo(w.type);
    const row = map.get(t.value) || { type: t.value, label: t.label, color: t.color, count: 0, minutes: 0 };
    row.count++;
    row.minutes += Number(w.durationMin) || 0;
    map.set(t.value, row);
  }
  const order = WORKOUT_TYPES.map((t) => t.value);
  return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes || order.indexOf(a.type) - order.indexOf(b.type));
}

/**
 * Sets and volume per muscle group. Secondary muscles receive half a set
 * per counted set so supporting work is visible without dominating.
 */
export function muscleBreakdown(workouts) {
  const map = new Map();
  const bump = (muscle, sets, volume) => {
    const row = map.get(muscle) || { muscle, label: MUSCLES[muscle] || muscle, sets: 0, volume: 0 };
    row.sets += sets;
    row.volume += volume;
    map.set(muscle, row);
  };
  for (const w of workouts) {
    for (const ex of w.exercises || []) {
      const totals = exerciseTotals(ex);
      if (!totals.sets) continue;
      const lib = findExercise(ex.name);
      bump(lib ? lib.muscle : 'other', totals.sets, totals.volume);
      if (lib) for (const m of lib.secondary) bump(m, totals.sets / 2, 0);
    }
  }
  return Array.from(map.values()).filter((r) => r.muscle !== 'cardio').sort((a, b) => b.sets - a.sets);
}

/** Minutes per day key. */
export function minutesByDay(workouts) {
  const out = {};
  for (const w of workouts) out[w.date] = (out[w.date] || 0) + (Number(w.durationMin) || 1);
  return out;
}

/** Workouts per weekday index (0 = Sunday). */
export function weekdayCounts(workouts) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const w of workouts) {
    const [y, m, d] = w.date.split('-').map(Number);
    counts[new Date(y, m - 1, d).getDay()]++;
  }
  return counts;
}

/* ---------------------------------------------------------------- Formatting */

export function formatWeight(kg) {
  if (kg == null || !Number(kg)) return 'BW';
  return `${kgToDisplay(kg)} ${weightUnit()}`;
}

export function formatVolume(kg) {
  return `${formatNumber(kgToDisplay(kg || 0))} ${weightUnit()}`;
}

export function formatSet(set, name) {
  const unit = measureLabel(name);
  const reps = set.reps == null || set.reps === '' ? '—' : set.reps;
  if (unit !== 'reps') return Number(set.weightKg) ? `${reps} ${unit} @ ${formatWeight(set.weightKg)}` : `${reps} ${unit}`;
  return Number(set.weightKg) ? `${formatWeight(set.weightKg)} × ${reps}` : `${reps} reps`;
}

/** Short description of an exercise entry, e.g. "3 × 10 @ 60 kg". */
export function summarizeExercise(exercise) {
  const sets = (exercise.sets || []).filter(isCounted);
  if (!sets.length) return 'No completed sets';
  const unit = measureLabel(exercise.name);
  const sameReps = sets.every((st) => String(st.reps) === String(sets[0].reps));
  const sameWeight = sets.every((st) => Number(st.weightKg || 0) === Number(sets[0].weightKg || 0));
  if (sameReps && sameWeight) {
    const repText = `${sets.length} × ${sets[0].reps ?? '—'}${unit === 'reps' ? '' : ` ${unit}`}`;
    return Number(sets[0].weightKg) ? `${repText} @ ${formatWeight(sets[0].weightKg)}` : repText;
  }
  const totals = exerciseTotals(exercise);
  if (totals.maxWeight) return `${sets.length} sets · top ${formatWeight(totals.maxWeight)}`;
  return `${sets.length} sets · ${totals.reps} ${unit} total`;
}

/** Suggest a title from exercise muscles or the type and time of day. */
export function suggestTitle(type, exercises = [], time) {
  const counts = new Map();
  for (const ex of exercises) {
    const m = muscleOf(ex.name);
    if (m === 'other' || m === 'cardio') continue;
    counts.set(m, (counts.get(m) || 0) + (ex.sets ? ex.sets.length : 1));
  }
  const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([m]) => MUSCLES[m]);
  if (top.length && counts.size >= 5) return 'Full body';
  if (top.length) return top.join(' & ');
  const hour = time ? Number(time.slice(0, 2)) : new Date().getHours();
  const part = hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
  return `${part} ${typeInfo(type).label.toLowerCase()}`;
}

/** Pace per display distance unit, e.g. 5:30 /km. */
export function formatPace(durationMin, distanceKm) {
  if (!durationMin || !distanceKm) return null;
  const unitLabel = distanceUnit();
  const minPerUnit = durationMin / (distanceKm / (isImperial() ? KM_PER_MI : 1));
  const m = Math.floor(minPerUnit);
  const s = Math.round((minPerUnit - m) * 60);
  return `${m}:${String(s === 60 ? 0 : s).padStart(2, '0')} /${unitLabel}`;
}

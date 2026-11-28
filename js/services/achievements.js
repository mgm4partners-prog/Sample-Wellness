// Achievement engine: builds an evaluation context from store data, checks
// every definition, records new unlocks and celebrates them with a toast.

import store from '../core/store.js';
import { toast } from '../core/ui.js';
import { today, addDays, range, weekday, startOfWeek, fromKey, timeToMinutes } from '../core/dates.js';
import { streaks, sum, mean } from '../core/stats.js';
import { ACHIEVEMENTS, ACHIEVEMENT_MAP, LEVELS, MAX_POINTS, TIERS, CATEGORIES } from '../data/achievement-defs.js';

const DATED_COLLECTIONS = [
  'habitLogs', 'goalLogs', 'moods', 'journal', 'sleep', 'water', 'body',
  'workouts', 'meals', 'meditations', 'focusSessions', 'medLogs',
];

/** Collections that represent each of the twelve tracked areas. */
const AREA_COLLECTIONS = {
  habits: ['habitLogs'],
  goals: ['goals', 'goalLogs'],
  mood: ['moods'],
  journal: ['journal'],
  sleep: ['sleep'],
  water: ['water'],
  nutrition: ['meals'],
  workouts: ['workouts'],
  body: ['body'],
  mindfulness: ['meditations'],
  focus: ['focusSessions'],
  medications: ['medLogs'],
};

const EVAL_DELAY_MS = 600;
const SETTLE_DELAY_MS = 1500;
const MAX_INDIVIDUAL_TOASTS = 3;

/* ------------------------------------------------------------ Context helpers */

function dateOf(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d) ? null : d;
}

function isoToKey(iso) {
  const d = dateOf(iso);
  if (!d) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function wordCount(text) {
  const trimmed = String(text || '').trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function uniqueSorted(keys) {
  return Array.from(new Set(keys.filter(Boolean))).sort();
}

/** Longest run of consecutive day keys. */
function longestRun(dayKeys) {
  if (!dayKeys.length) return 0;
  return streaks(dayKeys).longest;
}

/** Is a habit expected on a given day? Flexible habits (no fixed days) never are. */
export function habitScheduledOn(habit, key) {
  const wd = weekday(key);
  if (habit.schedule === 'weekdays') return wd >= 1 && wd <= 5;
  if (habit.schedule === 'custom') return Array.isArray(habit.days) && habit.days.length > 0 && habit.days.map(Number).includes(wd);
  return true;
}

/** Has a habit met its daily target given the summed count for that day? */
export function habitDoneWith(habit, count) {
  if (habit.kind === 'count') return count >= (Number(habit.target) || 1);
  return count >= 1;
}

/** Is a medication scheduled on a given day? */
export function medScheduledOn(med, key) {
  if (med.startDate && key < med.startDate) return false;
  if (med.endDate && key > med.endDate) return false;
  if (Array.isArray(med.days) && med.days.length) return med.days.map(Number).includes(weekday(key));
  return true;
}

function habitStats(c) {
  const habits = c.items('habits');
  const logs = c.items('habitLogs');
  const counts = new Map();
  for (const log of logs) {
    const k = `${log.habitId}|${log.date}`;
    counts.set(k, (counts.get(k) || 0) + (Number(log.count) || 0));
  }
  const byId = new Map(habits.map((hb) => [hb.id, hb]));
  let completions = 0;
  const doneDays = new Map();
  for (const [k, count] of counts) {
    const [habitId, date] = k.split('|');
    const habit = byId.get(habitId);
    if (!habit) continue;
    if (!habitDoneWith(habit, count)) continue;
    completions++;
    if (!doneDays.has(habitId)) doneDays.set(habitId, new Set());
    doneDays.get(habitId).add(date);
  }

  const end = today();
  let bestStreak = 0;
  for (const habit of habits) {
    const done = doneDays.get(habit.id);
    if (!done || !done.size) continue;
    const sortedDone = Array.from(done).sort();
    const flexible = habit.schedule === 'custom' && !(Array.isArray(habit.days) && habit.days.length);
    if (flexible) {
      bestStreak = Math.max(bestStreak, longestRun(sortedDone));
      continue;
    }
    let run = 0;
    for (const key of range(sortedDone[0], end)) {
      if (!habitScheduledOn(habit, key)) continue;
      if (done.has(key)) {
        run++;
        bestStreak = Math.max(bestStreak, run);
      } else if (key !== end) {
        run = 0;
      }
    }
  }

  const tracked = habits.filter((hb) => !hb.archived);
  const perfectDays = [];
  for (const date of uniqueSorted(logs.map((l) => l.date))) {
    const due = tracked.filter((hb) => {
      const created = isoToKey(hb.createdAt);
      return (!created || created <= date) && habitScheduledOn(hb, date);
    });
    if (due.length && due.every((hb) => doneDays.get(hb.id)?.has(date))) perfectDays.push(date);
  }

  return {
    completions,
    bestStreak,
    perfectDays,
    perfectStreak: longestRun(perfectDays),
    activeCount: tracked.length,
  };
}

function goalStats(c) {
  const goals = c.items('goals');
  let milestonesDone = 0;
  let completed = 0;
  let completedEarly = 0;
  for (const goal of goals) {
    milestonesDone += (goal.milestones || []).filter((m) => m.done).length;
    if (goal.status !== 'completed') continue;
    completed++;
    const doneKey = goal.completedAt ? isoToKey(goal.completedAt) : isoToKey(goal.updatedAt);
    if (goal.deadline && doneKey && doneKey <= goal.deadline) completedEarly++;
  }
  return { milestonesDone, completed, completedEarly };
}

function moodStats(c) {
  const byDay = new Map();
  for (const m of c.items('moods')) {
    if (m.score == null) continue;
    if (!byDay.has(m.date)) byDay.set(m.date, []);
    byDay.get(m.date).push(Number(m.score));
  }
  const goodDays = [];
  for (const [date, scores] of byDay) if (mean(scores) >= 4) goodDays.push(date);
  return { goodStreak: longestRun(goodDays) };
}

function journalStats(c) {
  let words = 0;
  let longestEntry = 0;
  let gratitude = 0;
  for (const entry of c.items('journal')) {
    const n = wordCount(entry.body) + wordCount(entry.title);
    words += n;
    longestEntry = Math.max(longestEntry, wordCount(entry.body));
    gratitude += (entry.gratitude || []).filter((g) => String(g || '').trim()).length;
  }
  return { words, longestEntry, gratitude };
}

function sleepStats(c) {
  const goalMin = (Number(c.settings.sleepGoalHours) || 8) * 60;
  const nights = c.items('sleep');
  const goalDays = uniqueSorted(nights.filter((n) => Number(n.durationMin) >= goalMin).map((n) => n.date));

  // Bedtimes measured relative to noon so 23:30 and 00:15 sit 45 minutes apart.
  const bedByDay = new Map();
  for (const n of nights) {
    if (!n.bedtime) continue;
    bedByDay.set(n.date, (timeToMinutes(n.bedtime) + 720) % 1440);
  }
  const days = Array.from(bedByDay.keys()).sort();
  let consistentStreak = 0;
  let window = [];
  for (const day of days) {
    if (window.length && addDays(window[window.length - 1], 1) !== day) window = [];
    window.push(day);
    while (window.length > 1) {
      const vals = window.map((d) => bedByDay.get(d));
      if (Math.max(...vals) - Math.min(...vals) <= 60) break;
      window.shift();
    }
    consistentStreak = Math.max(consistentStreak, window.length);
  }
  return { goalNights: goalDays.length, goalStreak: longestRun(goalDays), consistentStreak };
}

function waterStats(c) {
  const goal = Number(c.settings.waterGoalMl) || 2000;
  const totals = c.dailyTotals('water', (w) => Number(w.ml) || 0);
  const goalDays = Object.keys(totals).filter((d) => totals[d] >= goal).sort();
  return { goalDays };
}

function nutritionStats(c) {
  const s = c.settings;
  const meals = c.items('meals');
  const perDay = new Map();
  const foods = new Set();
  for (const meal of meals) {
    if (!perDay.has(meal.date)) perDay.set(meal.date, { types: new Set(), kcal: 0, protein: 0, fiber: 0 });
    const day = perDay.get(meal.date);
    day.types.add(meal.mealType);
    for (const item of meal.items || []) {
      day.kcal += Number(item.kcal) || 0;
      day.protein += Number(item.protein) || 0;
      day.fiber += Number(item.fiber) || 0;
      const name = String(item.name || '').trim().toLowerCase();
      if (name) foods.add(name);
    }
  }
  const calorieGoal = Number(s.calorieGoal) || 2000;
  const proteinGoal = Number(s.proteinGoalG) || 100;
  let fullDays = 0;
  let proteinDays = 0;
  let fiberDays = 0;
  let onTargetDays = 0;
  for (const day of perDay.values()) {
    if (day.types.has('breakfast') && day.types.has('lunch') && day.types.has('dinner')) fullDays++;
    if (day.protein >= proteinGoal) proteinDays++;
    if (day.fiber >= 25) fiberDays++;
    if (day.kcal > 0 && Math.abs(day.kcal - calorieGoal) <= calorieGoal * 0.1) onTargetDays++;
  }
  return { fullDays, proteinDays, fiberDays, onTargetDays, distinctFoods: foods.size };
}

function workoutStats(c) {
  const workouts = c.items('workouts');
  let volumeKg = 0;
  let longestMin = 0;
  for (const w of workouts) {
    longestMin = Math.max(longestMin, Number(w.durationMin) || 0);
    for (const ex of w.exercises || []) {
      for (const set of ex.sets || []) {
        if (set.done === false) continue;
        volumeKg += (Number(set.reps) || 0) * (Number(set.weightKg) || 0);
      }
    }
  }
  const weekStart = Number(c.settings.weekStart) || 0;
  const goal = Math.max(1, Number(c.settings.workoutGoalPerWeek) || 3);
  const perWeek = new Map();
  for (const w of workouts) {
    const wk = startOfWeek(w.date, weekStart);
    perWeek.set(wk, (perWeek.get(wk) || 0) + 1);
  }
  const goalWeeks = Array.from(perWeek.keys()).filter((wk) => perWeek.get(wk) >= goal).sort();
  let goalWeekStreak = 0;
  let run = 0;
  let prev = null;
  for (const wk of goalWeeks) {
    run = prev && addDays(prev, 7) === wk ? run + 1 : 1;
    goalWeekStreak = Math.max(goalWeekStreak, run);
    prev = wk;
  }
  return { volumeKg: Math.round(volumeKg), longestMin, goalWeekStreak };
}

function bodyStats(c) {
  const entries = c.items('body');
  const stepDays = uniqueSorted(entries.filter((b) => Number(b.steps) >= 10000).map((b) => b.date)).length;
  const goal = Number(c.settings.weightGoalKg);
  const weights = entries.filter((b) => Number(b.weightKg) > 0).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let weightGoalPct = 0;
  if (goal > 0 && weights.length) {
    const start = Number(weights[0].weightKg);
    const latest = Number(weights[weights.length - 1].weightKg);
    const span = Math.abs(start - goal);
    if (span < 0.25) {
      weightGoalPct = Math.abs(latest - goal) <= 0.5 ? 100 : 0;
    } else {
      const moved = goal < start ? start - latest : latest - start;
      weightGoalPct = Math.max(0, Math.min(100, (moved / span) * 100));
    }
  }
  return { stepDays, weightGoalPct };
}

function mindfulStats(c) {
  return { minutes: Math.round(sum(c.items('meditations').map((m) => (Number(m.durationSec) || 0) / 60))) };
}

function focusStats(c) {
  const done = c.items('focusSessions').filter((f) => f.completed);
  const perDay = new Map();
  for (const f of done) perDay.set(f.date, (perDay.get(f.date) || 0) + (Number(f.durationMin) || 0));
  return {
    completed: done.length,
    minutes: sum(done.map((f) => Number(f.durationMin) || 0)),
    clean: done.filter((f) => !Number(f.interruptions)).length,
    bestDayMin: perDay.size ? Math.max(...perDay.values()) : 0,
    days: Array.from(perDay.keys()).sort(),
  };
}

function medStats(c) {
  const meds = c.items('meds');
  const logs = c.items('medLogs');
  const taken = logs.filter((l) => l.status === 'taken');
  const takenByDay = new Map();
  for (const l of taken) {
    if (!takenByDay.has(l.date)) takenByDay.set(l.date, new Set());
    takenByDay.get(l.date).add(`${l.medId}|${l.time}`);
  }
  const perfectDays = [];
  for (const [date, doses] of takenByDay) {
    const due = [];
    for (const med of meds) {
      if (!medScheduledOn(med, date)) continue;
      const created = isoToKey(med.createdAt);
      if (created && created > date) continue;
      for (const t of med.times || []) due.push(`${med.id}|${t}`);
    }
    if (due.length && due.every((d) => doses.has(d))) perfectDays.push(date);
  }
  return { taken: taken.length, perfectDays: perfectDays.sort() };
}

function timeOfDayStats(c) {
  let lateEntries = 0;
  let earlyEntries = 0;
  for (const col of DATED_COLLECTIONS) {
    for (const item of c.items(col)) {
      const d = dateOf(item.createdAt);
      if (!d) continue;
      const hr = d.getHours();
      if (hr >= 23) lateEntries++;
      else if (hr >= 4 && hr < 6) earlyEntries++;
    }
  }
  return { lateEntries, earlyEntries };
}

/**
 * Build a lazily-evaluated, memoised context over the current store data.
 * Achievement metrics read from it; each aggregate is computed at most once.
 */
export function buildContext() {
  const cache = new Map();
  const memo = (key, fn) => {
    if (!cache.has(key)) cache.set(key, fn());
    return cache.get(key);
  };
  const ctx = {
    today: today(),
    settings: store.getSettings(),
    items: (col) => memo(`items:${col}`, () => store.list(col)),
    count: (col, pred) => (pred ? ctx.items(col).filter(pred).length : ctx.items(col).length),
    days: (col, pred) => (pred
      ? uniqueSorted(ctx.items(col).filter(pred).map((x) => x.date))
      : memo(`days:${col}`, () => uniqueSorted(ctx.items(col).map((x) => x.date)))),
    longest: (dayKeys) => longestRun(dayKeys),
    total: (col, field) => memo(`total:${col}:${field}`, () => sum(ctx.items(col).map((x) => Number(x[field]) || 0))),
    dailyTotals: (col, fn) => {
      const out = {};
      for (const x of ctx.items(col)) out[x.date] = (out[x.date] || 0) + fn(x);
      return out;
    },
    distinct: (col, fn) => {
      const set = new Set();
      for (const x of ctx.items(col)) {
        for (const v of [].concat(fn(x))) {
          const norm = typeof v === 'string' ? v.trim().toLowerCase() : v;
          if (norm != null && norm !== '') set.add(norm);
        }
      }
      return set.size;
    },
    unlockedCount: () => unlockedKeys().size,
  };
  const lazy = {
    habits: habitStats,
    goals: goalStats,
    mood: moodStats,
    journal: journalStats,
    sleep: sleepStats,
    water: waterStats,
    nutrition: nutritionStats,
    workouts: workoutStats,
    body: bodyStats,
    mindful: mindfulStats,
    focus: focusStats,
    meds: medStats,
    timeOfDay: timeOfDayStats,
    activeDays: (c) => uniqueSorted(DATED_COLLECTIONS.flatMap((col) => c.items(col).map((x) => x.date))),
    areasUsed: (c) => Object.values(AREA_COLLECTIONS).filter((cols) => cols.some((col) => c.items(col).length > 0)).length,
  };
  for (const [name, fn] of Object.entries(lazy)) {
    Object.defineProperty(ctx, name, { get: () => memo(`lazy:${name}`, () => fn(ctx)), enumerable: true });
  }
  return ctx;
}

/* ------------------------------------------------------------ Unlock state */

function unlockedRecords() {
  const map = new Map();
  for (const rec of store.list('achievements')) {
    if (!rec.key || !ACHIEVEMENT_MAP.has(rec.key)) continue;
    const prev = map.get(rec.key);
    if (!prev || (rec.unlockedAt || '') < (prev.unlockedAt || '')) map.set(rec.key, rec);
  }
  return map;
}

function unlockedKeys() {
  return new Set(unlockedRecords().keys());
}

function safeCheck(def, ctx) {
  try {
    return !!def.check(ctx);
  } catch (err) {
    console.error(`Achievement "${def.key}" check failed`, err);
    return false;
  }
}

function safeProgress(def, ctx) {
  try {
    const p = def.progress(ctx);
    const target = Number(p.target) || 1;
    const value = Math.max(0, Number(p.value) || 0);
    return { value, target, pct: Math.min(100, Math.round((value / target) * 100)) };
  } catch (err) {
    console.error(`Achievement "${def.key}" progress failed`, err);
    return { value: 0, target: 1, pct: 0 };
  }
}

let evaluating = false;

/**
 * Check every locked achievement against current data and record new unlocks.
 * Returns the newly unlocked definitions. Pass { silent: true } to skip toasts.
 */
export function evaluateAll({ silent = false } = {}) {
  if (evaluating) return [];
  evaluating = true;
  const fresh = [];
  try {
    const ctx = buildContext();
    const done = unlockedKeys();
    // Meta achievements depend on the unlock count, so loop until nothing changes.
    let changed = true;
    while (changed) {
      changed = false;
      for (const def of ACHIEVEMENTS) {
        if (done.has(def.key) || !safeCheck(def, ctx)) continue;
        const now = new Date();
        store.add('achievements', { key: def.key, unlockedAt: now.toISOString(), date: today() });
        done.add(def.key);
        fresh.push(def);
        changed = true;
      }
    }
  } finally {
    evaluating = false;
  }
  if (!silent && fresh.length) celebrate(fresh);
  return fresh;
}

function goToAchievements() {
  location.hash = '#/achievements';
}

function celebrate(defs) {
  if (defs.length > MAX_INDIVIDUAL_TOASTS) {
    const pts = sum(defs.map((d) => d.points));
    toast(`${defs.length} achievements unlocked! +${pts} points`, {
      tone: 'celebrate', duration: 6000, action: { label: 'View', onClick: goToAchievements },
    });
    return;
  }
  defs.forEach((def, i) => {
    setTimeout(() => {
      toast(`Achievement unlocked: ${def.title} (${TIERS[def.tier].label}, +${def.points})`, {
        tone: 'celebrate', duration: 5000, action: { label: 'View', onClick: goToAchievements },
      });
    }, i * 700);
  });
}

/* ------------------------------------------------------------ Status queries */

/**
 * Every definition with its unlock state and progress.
 * [{ ...def, unlocked, unlockedAt, date, progress: {value, target, pct}, categoryInfo, tierInfo }]
 */
export function getAchievementStatus() {
  const ctx = buildContext();
  const records = unlockedRecords();
  return ACHIEVEMENTS.map((def) => {
    const rec = records.get(def.key);
    const progress = rec ? { value: def.target, target: def.target, pct: 100 } : safeProgress(def, ctx);
    return {
      ...def,
      unlocked: !!rec,
      unlockedAt: rec ? rec.unlockedAt : null,
      date: rec ? rec.date || isoToKey(rec.unlockedAt) : null,
      progress,
      categoryInfo: CATEGORIES[def.category],
      tierInfo: TIERS[def.tier],
    };
  });
}

/** Points earned from unlocked achievements. */
export function totalPoints() {
  let pts = 0;
  for (const key of unlockedKeys()) pts += ACHIEVEMENT_MAP.get(key).points;
  return pts;
}

/** Level details for a point total (defaults to current points). */
export function levelInfo(points = totalPoints()) {
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) if (points >= LEVELS[i].min) idx = i;
  const current = LEVELS[idx];
  const next = LEVELS[idx + 1] || null;
  const span = next ? next.min - current.min : 1;
  return {
    level: idx + 1,
    name: current.name,
    points,
    min: current.min,
    next: next ? next.min : null,
    nextName: next ? next.name : null,
    pointsToNext: next ? next.min - points : 0,
    progress: next ? Math.min(1, (points - current.min) / span) : 1,
    maxLevel: LEVELS.length,
    maxPoints: MAX_POINTS,
  };
}

/** Recently unlocked achievements, newest first. */
export function recentUnlocks(limit = 10) {
  return Array.from(unlockedRecords().values())
    .sort((a, b) => (b.unlockedAt || '').localeCompare(a.unlockedAt || ''))
    .slice(0, limit)
    .map((rec) => ({ ...ACHIEVEMENT_MAP.get(rec.key), unlockedAt: rec.unlockedAt, date: rec.date || isoToKey(rec.unlockedAt) }));
}

/** Days since the most recent unlock, or null when nothing is unlocked. */
export function daysSinceLastUnlock() {
  const [latest] = recentUnlocks(1);
  if (!latest || !latest.date) return null;
  return Math.max(0, Math.round((fromKey(today()) - fromKey(latest.date)) / 86400000));
}

/* ------------------------------------------------------------ Engine wiring */

let started = false;
let timer = null;
let settleUntil = 0;

function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (Date.now() < settleUntil) {
      schedule(settleUntil - Date.now());
      return;
    }
    evaluateAll();
  }, delay);
}

/** Start the engine: evaluate once now and again (debounced) whenever data changes. */
export function initAchievements() {
  if (started) return;
  started = true;
  store.subscribe((change) => {
    if (evaluating) return;
    if (change.type === 'error') return;
    if (change.collection === 'achievements') return;
    if (change.type === 'reset') {
      settleUntil = Date.now() + SETTLE_DELAY_MS;
      schedule(SETTLE_DELAY_MS);
      return;
    }
    schedule(EVAL_DELAY_MS);
  });
  schedule(EVAL_DELAY_MS);
}

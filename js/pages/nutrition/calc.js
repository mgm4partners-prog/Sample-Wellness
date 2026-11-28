// Pure nutrition math: totals, scaling, macro splits, energy expenditure and goals.

import { MACROS, NUTRIENT_KEYS, FIBER_PER_1000_KCAL, MIN_SAFE_CALORIES } from './constants.js';
import { round, formatNumber } from '../../core/stats.js';

/** Coerce anything to a finite number (0 when missing). */
export function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function emptyTotals() {
  return { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
}

export function addTotals(a, b) {
  const out = emptyTotals();
  for (const k of NUTRIENT_KEYS) out[k] = num(a[k]) + num(b[k]);
  return out;
}

export function sumItems(items = []) {
  return items.reduce((acc, it) => addTotals(acc, it), emptyTotals());
}

export function mealTotals(meal) {
  return sumItems((meal && meal.items) || []);
}

export function dayTotals(meals = []) {
  return meals.reduce((acc, m) => addTotals(acc, mealTotals(m)), emptyTotals());
}

/** Round nutrient values for storage: kcal to whole numbers, grams to one decimal. */
export function roundNutrients(values) {
  const out = {};
  for (const k of NUTRIENT_KEYS) out[k] = k === 'kcal' ? Math.round(num(values[k])) : round(num(values[k]), 1);
  return out;
}

/** Nutrients of `food` (a per-serving record) for `servings` servings. */
export function scaleFood(food, servings) {
  const m = num(servings);
  const scaled = {};
  for (const k of NUTRIENT_KEYS) scaled[k] = num(food[k]) * m;
  return roundNutrients(scaled);
}

/** Build a meal item from a food record and a servings multiplier. */
export function itemFromFood(food, servings) {
  return {
    name: food.name,
    qty: round(num(food.serving || 1) * num(servings), 2),
    unit: food.unit || 'serving',
    ...scaleFood(food, servings),
  };
}

/** Return a copy of `item` with quantity changed and nutrients scaled proportionally. */
export function rescaleItem(item, newQty) {
  const oldQty = num(item.qty);
  const q = num(newQty);
  if (!oldQty || q <= 0) return { ...item, qty: q };
  return { ...item, qty: round(q, 2), ...scaleFood(item, q / oldQty) };
}

/** Calories contributed by each macro: { protein, carbs, fat } in kcal. */
export function macroCalories(totals) {
  const out = {};
  for (const m of MACROS) out[m.key] = num(totals[m.key]) * m.kcalPerGram;
  return out;
}

/** Percent of macro calories from each macro (sums to ~100 when any are present). */
export function macroSplit(totals) {
  const cals = macroCalories(totals);
  const total = MACROS.reduce((a, m) => a + cals[m.key], 0);
  const out = {};
  for (const m of MACROS) out[m.key] = total ? Math.round((cals[m.key] / total) * 100) : 0;
  return out;
}

/** Calories implied by macros alone (4/4/9). */
export function kcalFromMacros({ protein, carbs, fat }) {
  return Math.round(num(protein) * 4 + num(carbs) * 4 + num(fat) * 9);
}

/** Grams for each macro given calories and a percentage split. */
export function gramsFromSplit(calories, split) {
  const out = {};
  for (const m of MACROS) out[m.key] = Math.round((num(calories) * num(split[m.key])) / 100 / m.kcalPerGram);
  return out;
}

/** Percentage split implied by macro gram goals. */
export function splitFromGrams(grams) {
  return macroSplit(grams);
}

/** Read the nutrition goals out of settings. */
export function goalsFromSettings(settings) {
  return {
    kcal: num(settings.calorieGoal),
    protein: num(settings.proteinGoalG),
    carbs: num(settings.carbsGoalG),
    fat: num(settings.fatGoalG),
    fiber: fiberTarget(settings.calorieGoal),
  };
}

export function fiberTarget(calorieGoal) {
  const kcal = num(calorieGoal) || 2000;
  return Math.round((kcal / 1000) * FIBER_PER_1000_KCAL);
}

/**
 * Basal metabolic rate (Mifflin-St Jeor).
 * sex: 'male' | 'female'; weight in kg; height in cm; age in years.
 */
export function bmrMifflin({ sex, weightKg, heightCm, age }) {
  const w = num(weightKg);
  const hgt = num(heightCm);
  const a = num(age);
  if (!w || !hgt || !a) return null;
  const base = 10 * w + 6.25 * hgt - 5 * a;
  return Math.round(sex === 'female' ? base - 161 : base + 5);
}

export function tdee(bmr, activityFactor) {
  if (!bmr) return null;
  return Math.round(bmr * num(activityFactor || 1.2));
}

/**
 * Suggested daily goals from the calculator inputs.
 * Protein is set from body weight (g/kg), fat from a share of calories, carbs fill the rest.
 */
export function suggestGoals({ sex, weightKg, heightCm, age, activity, pace, proteinPerKg = 1.6, fatPct = 30 }) {
  const bmr = bmrMifflin({ sex, weightKg, heightCm, age });
  if (!bmr) return null;
  const maintenance = tdee(bmr, activity);
  const floor = Math.max(MIN_SAFE_CALORIES, bmr);
  const rawTarget = maintenance + num(pace);
  const calories = Math.round(Math.max(rawTarget, Math.min(floor, maintenance)) / 10) * 10;
  const protein = Math.round(num(weightKg) * num(proteinPerKg));
  const fat = Math.round((calories * num(fatPct)) / 100 / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  return {
    bmr,
    maintenance,
    calories,
    protein,
    carbs,
    fat,
    clamped: calories > rawTarget,
  };
}

/** Status tone for consumption vs goal. Fiber and protein are "reach" goals. */
export function goalTone(value, goal, { reach = false } = {}) {
  if (!goal) return 'info';
  const r = num(value) / goal;
  if (reach) return r >= 1 ? 'success' : r >= 0.6 ? 'info' : 'warning';
  if (r > 1.1) return 'danger';
  if (r > 1) return 'warning';
  return r >= 0.85 ? 'success' : 'info';
}

export function fmtKcal(v) {
  return formatNumber(Math.round(num(v)));
}

export function fmtGrams(v, digits = 0) {
  return `${formatNumber(round(num(v), digits), digits)} g`;
}

/** "1.5 cup" / "150 g" */
export function fmtQty(qty, unit) {
  const q = round(num(qty), 2);
  return `${formatNumber(q, 2)} ${unit || ''}`.trim();
}

/** Compact macro line: "P 20g · C 30g · F 10g". */
export function macroLine(t) {
  return MACROS.map((m) => `${m.short} ${formatNumber(round(num(t[m.key]), 0))}g`).join(' · ');
}

/** Number of servings represented by an amount of a food's unit. */
export function servingsFromAmount(food, amount) {
  const serving = num(food.serving) || 1;
  return num(amount) / serving;
}

/** Mean of each nutrient across days that have data. */
export function averageTotals(dayTotalsList) {
  const logged = dayTotalsList.filter((t) => t && t.kcal > 0);
  const avg = emptyTotals();
  if (!logged.length) return { avg, days: 0 };
  for (const t of logged) for (const k of NUTRIENT_KEYS) avg[k] += num(t[k]);
  for (const k of NUTRIENT_KEYS) avg[k] /= logged.length;
  return { avg, days: logged.length };
}

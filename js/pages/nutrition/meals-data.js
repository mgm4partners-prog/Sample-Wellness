// Store operations for meals. Meals hold the items eaten at one sitting;
// the diary groups them by meal type for each day.

import { store } from '../../core/store.js';
import { toTime, range, today } from '../../core/dates.js';
import { MEAL_TYPE_IDS, mealTypeInfo } from './constants.js';
import { dayTotals, roundNutrients } from './calc.js';

const byTime = (a, b) => (a.time || '').localeCompare(b.time || '') || (a.createdAt || '').localeCompare(b.createdAt || '');

export function mealsOn(date) {
  return store.byDate('meals', date).sort(byTime);
}

/** { breakfast: [meal...], lunch: [...], dinner: [...], snack: [...] } for a day. */
export function mealsByType(date) {
  const out = {};
  for (const t of MEAL_TYPE_IDS) out[t] = [];
  for (const meal of mealsOn(date)) {
    const type = MEAL_TYPE_IDS.includes(meal.mealType) ? meal.mealType : 'snack';
    out[type].push(meal);
  }
  return out;
}

/** Flatten meals of a type into [{ meal, index, item }] references. */
export function itemRefs(meals) {
  const out = [];
  for (const meal of meals) {
    (meal.items || []).forEach((item, index) => out.push({ meal, index, item }));
  }
  return out;
}

function cleanItem(item) {
  return {
    name: String(item.name || 'Food').trim().slice(0, 120) || 'Food',
    qty: Number(item.qty) || 1,
    unit: String(item.unit || 'serving').trim().slice(0, 30) || 'serving',
    ...roundNutrients(item),
  };
}

/** Default clock time for a new meal: now when logging today, otherwise the meal type's usual time. */
function defaultTime(date, mealType) {
  return date === today() ? toTime() : mealTypeInfo(mealType).time;
}

/** Append items to the first meal of `mealType` on `date`, creating the meal when needed. */
export function addItems(date, mealType, items) {
  const clean = items.map(cleanItem);
  if (!clean.length) return null;
  const existing = mealsByType(date)[mealType][0];
  if (existing) {
    return store.update('meals', existing.id, { items: [...(existing.items || []), ...clean] });
  }
  return store.add('meals', { date, time: defaultTime(date, mealType), mealType, items: clean, note: '' });
}

export function updateItem(mealId, index, patch) {
  const meal = store.get('meals', mealId);
  if (!meal || !meal.items || !meal.items[index]) return null;
  const items = meal.items.slice();
  items[index] = cleanItem({ ...items[index], ...patch });
  return store.update('meals', mealId, { items });
}

/** Remove one item. Meals left empty without a note are deleted. Returns the removed item. */
export function removeItem(mealId, index) {
  const meal = store.get('meals', mealId);
  if (!meal || !meal.items || !meal.items[index]) return null;
  const items = meal.items.slice();
  const [removed] = items.splice(index, 1);
  if (!items.length && !meal.note) store.remove('meals', mealId);
  else store.update('meals', mealId, { items });
  return removed;
}

/** Move an item to another meal type on the same day. */
export function moveItem(mealId, index, targetType) {
  const meal = store.get('meals', mealId);
  if (!meal || !meal.items || !meal.items[index] || meal.mealType === targetType) return;
  const item = meal.items[index];
  removeItem(mealId, index);
  addItems(meal.date, targetType, [item]);
}

/** Delete every meal of a type on a date; returns the removed meals for undo. */
export function removeMealType(date, mealType) {
  const removed = mealsByType(date)[mealType];
  for (const m of removed) store.remove('meals', m.id);
  return removed;
}

/** Re-insert previously removed meals (used by undo). */
export function restoreMeals(meals) {
  for (const m of meals) store.add('meals', m);
}

/**
 * Update the meals of one type on a date: time and note go to the first record,
 * a changed type moves (and merges) every record of that type.
 */
export function updateMealGroup(date, mealType, { time, note, newType }) {
  const group = mealsByType(date)[mealType];
  if (!group.length) {
    if (note) store.add('meals', { date, time: time || mealTypeInfo(newType || mealType).time, mealType: newType || mealType, items: [], note });
    return;
  }
  const [first, ...rest] = group;
  const mergedItems = [...(first.items || []), ...rest.flatMap((m) => m.items || [])];
  for (const m of rest) store.remove('meals', m.id);
  const targetType = newType || mealType;
  if (targetType !== mealType) {
    const target = mealsByType(date)[targetType][0];
    if (target) {
      store.update('meals', target.id, {
        items: [...(target.items || []), ...mergedItems],
        note: [target.note, note].filter(Boolean).join('\n'),
      });
      store.remove('meals', first.id);
      return;
    }
  }
  store.update('meals', first.id, { items: mergedItems, time: time || first.time, note: note ?? first.note, mealType: targetType });
}

/** Note shown for a meal type (first non-empty note in the group). */
export function groupNote(meals) {
  const m = meals.find((x) => x.note);
  return m ? m.note : '';
}

/**
 * Copy items from a source date into a target date.
 * With `sourceType` null, every meal type is copied into the same type.
 * Returns the number of items copied.
 */
export function copyItems({ fromDate, toDate, sourceType = null, targetType = null, replace = false }) {
  const source = mealsByType(fromDate);
  const types = sourceType ? [sourceType] : MEAL_TYPE_IDS;
  if (replace) {
    const clearTypes = sourceType ? [targetType || sourceType] : MEAL_TYPE_IDS;
    for (const t of clearTypes) removeMealType(toDate, t);
  }
  let count = 0;
  for (const t of types) {
    const items = itemRefs(source[t]).map((r) => r.item);
    if (!items.length) continue;
    addItems(toDate, targetType || t, items);
    count += items.length;
  }
  return count;
}

/** Totals for each day in [from, to], aligned with the day list. */
export function dailyTotalsRange(from, to) {
  const days = range(from, to);
  const meals = store.inRange('meals', from, to);
  const grouped = {};
  for (const m of meals) (grouped[m.date] = grouped[m.date] || []).push(m);
  return days.map((d) => ({ date: d, totals: dayTotals(grouped[d] || []), meals: grouped[d] || [] }));
}

/** Most recent body weight in kg, or null. */
export function latestWeightKg() {
  const entries = store.list('body', (b) => b.weightKg != null && Number(b.weightKg) > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  return entries.length ? Number(entries[0].weightKg) : null;
}

/** Sorted list of distinct dates that have at least one meal item. */
export function loggedDates() {
  const set = new Set(store.list('meals', (m) => (m.items || []).length > 0).map((m) => m.date));
  return Array.from(set).sort();
}

/** Most recent date before `date` that has logged food, or null. */
export function previousLoggedDate(date) {
  const dates = loggedDates().filter((d) => d < date);
  return dates.length ? dates[dates.length - 1] : null;
}

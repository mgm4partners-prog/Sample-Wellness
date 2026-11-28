// Food lookup: built-in reference foods, custom foods and foods from the log history,
// with recency/frequency ranking and fuzzy-ish search.

import { store } from '../../core/store.js';
import { addDays, today } from '../../core/dates.js';
import { FOODS, FOOD_CATEGORIES } from '../../data/foods.js';
import { HISTORY_DAYS, RECENT_LIMIT, FREQUENT_LIMIT } from './constants.js';
import { num, roundNutrients } from './calc.js';

export const CATEGORY_OPTIONS = FOOD_CATEGORIES.map((c) => ({ value: c.id, label: c.label }));

export function categoryLabel(id) {
  const c = FOOD_CATEGORIES.find((x) => x.id === id);
  return c ? c.label : 'Other';
}

/** Normalized key used to match foods by name. */
export function nameKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

const BUILTIN = FOODS.map((f, i) => ({ ...f, id: `b${i}`, source: 'builtin' }));

export function builtinFoods() {
  return BUILTIN;
}

export function customFoods() {
  return store.list('customFoods')
    .map((f) => ({ ...f, source: 'custom' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Usage history from logged meals within the last `days` days.
 * Returns { recent: [key], counts: Map(key -> n), lastItem: Map(key -> item) }.
 */
export function usageHistory(days = HISTORY_DAYS) {
  const from = addDays(today(), -days);
  const meals = store.list('meals', (m) => m.date >= from)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''));
  const recent = [];
  const counts = new Map();
  const lastItem = new Map();
  for (const meal of meals) {
    for (const item of meal.items || []) {
      const key = nameKey(item.name);
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
      if (!lastItem.has(key)) {
        lastItem.set(key, item);
        recent.push(key);
      }
    }
  }
  return { recent, counts, lastItem };
}

/** A pseudo-food built from a previously logged item (for quick-add entries without a database match). */
function historyFood(key, item) {
  return {
    id: `h:${key}`,
    source: 'history',
    name: item.name,
    category: '',
    serving: num(item.qty) || 1,
    unit: item.unit || 'serving',
    ...roundNutrients(item),
  };
}

/**
 * All foods the picker can offer, each annotated with `uses` and `recentRank`.
 * Custom foods shadow built-in foods with the same name.
 */
export function foodCatalog() {
  const history = usageHistory();
  const byKey = new Map();
  for (const f of BUILTIN) byKey.set(nameKey(f.name), f);
  for (const f of customFoods()) byKey.set(nameKey(f.name), f);
  for (const [key, item] of history.lastItem) {
    if (!byKey.has(key)) byKey.set(key, historyFood(key, item));
  }
  const recentRank = new Map(history.recent.map((k, i) => [k, i]));
  return Array.from(byKey.entries()).map(([key, f]) => ({
    ...f,
    key,
    uses: history.counts.get(key) || 0,
    recentRank: recentRank.has(key) ? recentRank.get(key) : Infinity,
  }));
}

export function recentFoods(catalog, limit = RECENT_LIMIT) {
  return catalog.filter((f) => f.recentRank !== Infinity)
    .sort((a, b) => a.recentRank - b.recentRank)
    .slice(0, limit);
}

export function frequentFoods(catalog, limit = FREQUENT_LIMIT) {
  return catalog.filter((f) => f.uses > 1)
    .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** Text relevance: 0 = no match, higher is better. */
function matchScore(food, terms, phrase) {
  const name = food.key;
  if (!terms.length) return 1;
  if (!terms.every((t) => name.includes(t) || (food.category && food.category.includes(t)))) return 0;
  let score = 10;
  if (name === phrase) score += 100;
  else if (name.startsWith(phrase)) score += 60;
  const words = name.split(/[\s,()-]+/);
  for (const t of terms) {
    if (words.some((w) => w.startsWith(t))) score += 15;
  }
  score -= Math.min(10, name.length / 10);
  return score;
}

/** Usage boost so frequently and recently eaten foods float to the top. */
function usageBoost(food) {
  let boost = Math.min(30, food.uses * 3);
  if (food.recentRank !== Infinity) boost += Math.max(0, 20 - food.recentRank);
  if (food.source === 'custom') boost += 5;
  return boost;
}

/**
 * Search and rank the catalog.
 * filter: { query, category, source: 'all'|'recent'|'frequent'|'custom' }
 */
export function searchFoods(catalog, { query = '', category = '', source = 'all' } = {}) {
  let pool = catalog;
  if (source === 'recent') pool = recentFoods(catalog, 50);
  else if (source === 'frequent') pool = frequentFoods(catalog, 50);
  else if (source === 'custom') pool = catalog.filter((f) => f.source === 'custom');
  if (category) pool = pool.filter((f) => f.category === category);

  const phrase = nameKey(query);
  const terms = phrase.split(' ').filter(Boolean);
  const scored = [];
  for (const f of pool) {
    const s = matchScore(f, terms, phrase);
    if (s > 0) scored.push({ f, s: s + usageBoost(f) });
  }
  if (!terms.length && (source === 'recent' || source === 'frequent')) return scored.map((x) => x.f);
  scored.sort((a, b) => b.s - a.s || a.f.name.localeCompare(b.f.name));
  return scored.map((x) => x.f);
}

/** Find a food by its catalog id. */
export function findFood(catalog, id) {
  return catalog.find((f) => f.id === id) || null;
}

/**
 * Top foods across a set of meals.
 * metric: 'count' (times logged) or 'kcal' (energy contributed).
 */
export function topFoods(meals, metric = 'count', limit = 8) {
  const agg = new Map();
  for (const meal of meals) {
    for (const item of meal.items || []) {
      const key = nameKey(item.name);
      if (!key) continue;
      const cur = agg.get(key) || { label: item.name, count: 0, kcal: 0, protein: 0, fiber: 0 };
      cur.count += 1;
      cur.kcal += num(item.kcal);
      cur.protein += num(item.protein);
      cur.fiber += num(item.fiber);
      agg.set(key, cur);
    }
  }
  return Array.from(agg.values())
    .map((x) => ({ ...x, value: metric === 'count' ? x.count : Math.round(x[metric] || 0) }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/** Short source label for badges. */
export function sourceLabel(food) {
  if (food.source === 'custom') return 'My food';
  if (food.source === 'history') return 'From log';
  return categoryLabel(food.category);
}

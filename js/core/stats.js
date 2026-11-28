// Small statistics and aggregation helpers.

import { addDays, today, range } from './dates.js';

export const sum = (arr) => arr.reduce((a, b) => a + (Number(b) || 0), 0);

export function mean(arr) {
  const nums = arr.filter((x) => x != null && !isNaN(x));
  return nums.length ? sum(nums) / nums.length : null;
}

export function median(arr) {
  const nums = arr.filter((x) => x != null && !isNaN(x)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

export function min(arr) {
  const nums = arr.filter((x) => x != null && !isNaN(x));
  return nums.length ? Math.min(...nums) : null;
}

export function max(arr) {
  const nums = arr.filter((x) => x != null && !isNaN(x));
  return nums.length ? Math.max(...nums) : null;
}

export function stdev(arr) {
  const m = mean(arr);
  if (m == null) return null;
  const nums = arr.filter((x) => x != null && !isNaN(x));
  return Math.sqrt(sum(nums.map((x) => (x - m) ** 2)) / nums.length);
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function round(v, digits = 0) {
  if (v == null || isNaN(v)) return v;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function percent(part, whole) {
  if (!whole) return 0;
  return clamp(Math.round((part / whole) * 100), 0, 100);
}

/** Pearson correlation of two equal-length arrays (pairs with nulls skipped). */
export function correlation(xs, ys) {
  const pairs = [];
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    if (xs[i] != null && ys[i] != null && !isNaN(xs[i]) && !isNaN(ys[i])) pairs.push([xs[i], ys[i]]);
  }
  if (pairs.length < 3) return null;
  const mx = mean(pairs.map((p) => p[0]));
  const my = mean(pairs.map((p) => p[1]));
  let num = 0, dx = 0, dy = 0;
  for (const [x, y] of pairs) {
    num += (x - mx) * (y - my);
    dx += (x - mx) ** 2;
    dy += (y - my) ** 2;
  }
  if (!dx || !dy) return null;
  return num / Math.sqrt(dx * dy);
}

/** Least-squares slope per index step. */
export function slope(values) {
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v != null && !isNaN(v));
  if (pts.length < 2) return 0;
  const mx = mean(pts.map((p) => p[0]));
  const my = mean(pts.map((p) => p[1]));
  let num = 0, den = 0;
  for (const [x, y] of pts) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return den ? num / den : 0;
}

/** Trend label from a series: 'up' | 'down' | 'flat'. */
export function trend(values, threshold = 0.01) {
  const s = slope(values);
  const m = Math.abs(mean(values) || 1);
  if (s / m > threshold) return 'up';
  if (s / m < -threshold) return 'down';
  return 'flat';
}

/** Simple moving average with window `w` (nulls preserved where insufficient data). */
export function movingAverage(values, w = 7) {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - w + 1), i + 1).filter((v) => v != null && !isNaN(v));
    return slice.length ? sum(slice) / slice.length : null;
  });
}

export function groupBy(items, keyFn) {
  const out = {};
  for (const it of items) {
    const k = typeof keyFn === 'function' ? keyFn(it) : it[keyFn];
    (out[k] = out[k] || []).push(it);
  }
  return out;
}

export function countBy(items, keyFn) {
  const out = {};
  for (const it of items) {
    const keys = [].concat(typeof keyFn === 'function' ? keyFn(it) : it[keyFn]);
    for (const k of keys) out[k] = (out[k] || 0) + 1;
  }
  return out;
}

/** Sum a numeric field per day: returns array aligned to `days`. */
export function dailySeries(items, days, field, agg = 'sum') {
  const g = groupBy(items, 'date');
  return days.map((d) => {
    const vals = (g[d] || []).map((x) => (typeof field === 'function' ? field(x) : x[field]));
    if (!vals.length) return null;
    if (agg === 'mean') return mean(vals);
    if (agg === 'max') return max(vals);
    if (agg === 'last') return vals[vals.length - 1];
    if (agg === 'count') return vals.length;
    return sum(vals);
  });
}

/**
 * Streaks over a set of day keys that "count".
 * Returns { current, longest }. Current streak may end today or yesterday.
 */
export function streaks(dayKeys, end = today()) {
  const set = new Set(dayKeys);
  let current = 0;
  let k = set.has(end) ? end : addDays(end, -1);
  while (set.has(k)) {
    current++;
    k = addDays(k, -1);
  }
  const sorted = Array.from(set).sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of sorted) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest };
}

/** Fraction of days in [from,to] that are in the set. */
export function consistency(dayKeys, from, to) {
  const days = range(from, to);
  if (!days.length) return 0;
  const set = new Set(dayKeys);
  return days.filter((d) => set.has(d)).length / days.length;
}

export function formatNumber(n, digits = 0) {
  if (n == null || isNaN(n)) return '—';
  return Number(n).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

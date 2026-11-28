// Correlation finder: compares two metrics day by day (optionally with a lag)
// and explains the result in plain language.

import { h, s } from '../../core/dom.js';
import { correlation, mean, median, round, min as minOf, max as maxOf } from '../../core/stats.js';
import { METRIC_BY_ID, metricSeries, lagSeries, metricUnit } from './metrics.js';

/**
 * Suggested pairs. `lag` shifts the outcome forward: lag 1 compares X on a day
 * with Y on the following day. Sleep is stored on the wake-up day, so
 * "last night's sleep vs today's mood" is lag 0.
 */
export const SUGGESTED_PAIRS = [
  { x: 'sleep', y: 'mood', lag: 0, question: 'Do longer nights lift your mood the next day?' },
  { x: 'sleepQuality', y: 'energy', lag: 0, question: 'Does better sleep quality mean more energy?' },
  { x: 'workouts', y: 'mood', lag: 0, question: 'Are you in a better mood on workout days?' },
  { x: 'workoutMin', y: 'sleepQuality', lag: 1, question: 'Do active days lead to better sleep that night?' },
  { x: 'water', y: 'energy', lag: 0, question: 'Does drinking more water go with higher energy?' },
  { x: 'mindful', y: 'stress', lag: 0, question: 'Is stress lower on days you practise mindfulness?' },
  { x: 'coffee', y: 'sleep', lag: 1, question: 'Does coffee shorten the following night\'s sleep?' },
  { x: 'focus', y: 'mood', lag: 0, question: 'Do focused days feel better?' },
  { x: 'habits', y: 'mood', lag: 0, question: 'Does finishing your habits go with a better mood?' },
  { x: 'calories', y: 'energy', lag: 0, question: 'Is your energy linked to how much you eat?' },
  { x: 'steps', y: 'sleep', lag: 1, question: 'Do more steps mean more sleep that night?' },
  { x: 'sleep', y: 'focus', lag: 0, question: 'Do you focus longer after a good night?' },
];

export const MIN_PAIRS = 7;

/** Align two metrics over `days`, apply the lag, and keep only complete pairs. */
export function pairValues(ds, days, xId, yId, lag = 0) {
  const xs = metricSeries(ds, METRIC_BY_ID[xId], days);
  const ys = lagSeries(metricSeries(ds, METRIC_BY_ID[yId], days), lag);
  const points = [];
  xs.forEach((x, i) => {
    if (x != null && ys[i] != null) points.push({ x, y: ys[i], day: days[i] });
  });
  return points;
}

export function strengthWord(r) {
  const a = Math.abs(r);
  if (a < 0.1) return 'no real';
  if (a < 0.3) return 'a weak';
  if (a < 0.5) return 'a moderate';
  if (a < 0.7) return 'a strong';
  return 'a very strong';
}

export function strengthLevel(r) {
  if (r == null) return 0;
  const a = Math.abs(r);
  return a < 0.1 ? 0 : a < 0.3 ? 1 : a < 0.5 ? 2 : 3;
}

/** Analyse a pair and return the numbers plus an explanation. */
export function analyzePair(ds, days, { x, y, lag = 0 }) {
  const mx = METRIC_BY_ID[x];
  const my = METRIC_BY_ID[y];
  const points = pairValues(ds, days, x, y, lag);
  const n = points.length;
  const r = n >= 3 ? correlation(points.map((p) => p.x), points.map((p) => p.y)) : null;
  const split = splitByMedian(points);
  return { mx, my, lag, points, n, r, split, text: explain({ mx, my, lag, n, r, split }) };
}

/** Compare the outcome on "high X" days versus "low X" days. */
function splitByMedian(points) {
  if (points.length < 4) return null;
  const mid = median(points.map((p) => p.x));
  let high = points.filter((p) => p.x > mid);
  let low = points.filter((p) => p.x <= mid);
  if (!high.length || !low.length) {
    high = points.filter((p) => p.x >= mid);
    low = points.filter((p) => p.x < mid);
  }
  if (!high.length || !low.length) return null;
  return { threshold: mid, highY: mean(high.map((p) => p.y)), lowY: mean(low.map((p) => p.y)), highN: high.length, lowN: low.length };
}

function describeThreshold(m, value) {
  if (m.id === 'workouts' || m.id === 'coffee') return value >= 1 ? `more than ${round(value, 1)} ${m.id === 'coffee' ? 'coffees' : 'workouts'}` : `at least one ${m.id === 'coffee' ? 'coffee' : 'workout'}`;
  return `more than ${m.format(value)}`;
}

function outcomeWhen(lag, my) {
  return lag ? `the next day's ${my.label.toLowerCase()}` : `${my.label.toLowerCase()}`;
}

/** Plain-language explanation of a correlation result. */
export function explain({ mx, my, lag, n, r, split }) {
  if (n < MIN_PAIRS) {
    return `Only ${n} day${n === 1 ? '' : 's'} have both ${mx.label.toLowerCase()} and ${outcomeWhen(lag, my)}. Log both on at least ${MIN_PAIRS} days to see a pattern.`;
  }
  if (r == null) {
    return `One of the values never changed across these ${n} days, so there is nothing to compare yet.`;
  }
  const lead = `Across ${n} days there is ${strengthWord(r)} ${Math.abs(r) < 0.1 ? 'link' : r > 0 ? 'positive link' : 'negative link'} (r = ${round(r, 2)}) between ${mx.label.toLowerCase()} and ${outcomeWhen(lag, my)}.`;
  let detail = '';
  if (Math.abs(r) >= 0.1) {
    detail = r > 0
      ? ` When ${mx.label.toLowerCase()} goes up, ${my.label.toLowerCase()} tends to go up too.`
      : ` When ${mx.label.toLowerCase()} goes up, ${my.label.toLowerCase()} tends to go down.`;
  } else {
    detail = ' These two seem to move independently of each other for you.';
  }
  let compare = '';
  if (split && Math.abs(r) >= 0.1) {
    const xIsBinaryish = split.threshold === 0;
    const cond = xIsBinaryish ? (mx.id === 'workouts' ? 'on days with a workout' : `on days with any ${mx.label.toLowerCase()}`) : `on days with ${describeThreshold(mx, split.threshold)}`;
    compare = ` ${capitalise(outcomeWhen(lag, my))} averaged ${my.format(split.highY)} ${cond}, versus ${my.format(split.lowY)} otherwise.`;
  }
  return `${lead}${detail}${compare}`;
}

const capitalise = (str) => str.charAt(0).toUpperCase() + str.slice(1);

/** Run every suggested pair and rank by strength (only pairs with enough data). */
export function rankSuggested(ds, days) {
  return SUGGESTED_PAIRS
    .map((p) => ({ pair: p, ...analyzePair(ds, days, p) }))
    .sort((a, b) => {
      const ea = a.n >= MIN_PAIRS && a.r != null ? Math.abs(a.r) : -1;
      const eb = b.n >= MIN_PAIRS && b.r != null ? Math.abs(b.r) : -1;
      return eb - ea;
    });
}

/* ---------------------------------------------------------------- Scatter plot */

/** Simple themed scatter plot with a least-squares trend line. */
export function scatterPlot(points, { mx, my, height = 240 } = {}) {
  const W = 600, H = height, P = { t: 12, r: 16, b: 36, l: 46 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const pad = (lo, hi) => (lo === hi ? [lo - 1, hi + 1] : [lo - (hi - lo) * 0.08, hi + (hi - lo) * 0.08]);
  const [x0, x1] = pad(minOf(xs) ?? 0, maxOf(xs) ?? 1);
  const [y0, y1] = pad(minOf(ys) ?? 0, maxOf(ys) ?? 1);
  const px = (v) => P.l + ((v - x0) / (x1 - x0)) * (W - P.l - P.r);
  const py = (v) => P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg ins-scatter', role: 'img',
    'aria-label': `Scatter plot of ${mx.label} against ${my.label}, ${points.length} days` });

  for (let i = 0; i <= 4; i++) {
    const yv = y0 + ((y1 - y0) * i) / 4;
    const xv = x0 + ((x1 - x0) * i) / 4;
    svg.appendChild(s('line', { x1: P.l, x2: W - P.r, y1: py(yv), y2: py(yv), class: 'chart-grid' }));
    svg.appendChild(s('text', { x: P.l - 6, y: py(yv) + 4, class: 'chart-axis', 'text-anchor': 'end' }, String(round(yv, 1))));
    svg.appendChild(s('text', { x: px(xv), y: H - 18, class: 'chart-axis', 'text-anchor': 'middle' }, String(round(xv, 1))));
  }
  svg.appendChild(s('text', { x: (P.l + W - P.r) / 2, y: H - 2, class: 'chart-axis ins-axis-title', 'text-anchor': 'middle' }, `${mx.label} (${metricUnit(mx)})`));

  const fit = linearFit(points);
  if (fit) {
    svg.appendChild(s('line', { x1: px(x0), y1: py(fit.a + fit.b * x0), x2: px(x1), y2: py(fit.a + fit.b * x1), class: 'ins-fit' }));
  }
  for (const p of points) {
    svg.appendChild(s('circle', { cx: px(p.x), cy: py(p.y), r: 5, class: 'ins-dot' },
      s('title', {}, `${p.day}: ${mx.format(p.x)} → ${my.format(p.y)}`)));
  }
  return h('div.chart.ins-scatter-wrap',
    h('div.chart-title', `${my.label} (${metricUnit(my)})`),
    svg);
}

function linearFit(points) {
  if (points.length < 2) return null;
  const mx = mean(points.map((p) => p.x));
  const my = mean(points.map((p) => p.y));
  let num = 0, den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  }
  if (!den) return null;
  const b = num / den;
  return { a: my - b * mx, b };
}

/** A small meter visualising r from -1 to +1. */
export function correlationMeter(r) {
  const pct = r == null ? 50 : ((r + 1) / 2) * 100;
  return h('div.ins-meter', { role: 'img', 'aria-label': r == null ? 'Not enough data' : `Correlation ${round(r, 2)}` },
    h('div.ins-meter-track', h('span.ins-meter-mid'), r != null && h('span', { class: ['ins-meter-mark', r >= 0 ? 'is-pos' : 'is-neg'], style: { left: `${pct}%` } })),
    h('div.ins-meter-scale', h('small', '−1'), h('small', '0'), h('small', '+1')));
}

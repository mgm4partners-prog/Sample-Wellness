// Daily summary: calorie ring, macro rings, goal progress bars, macro split donut.

import { h } from '../../core/dom.js';
import { card, button, badge } from '../../core/ui.js';
import { ring, donut } from '../../core/charts.js';
import { formatNumber, percent, round } from '../../core/stats.js';
import { MACROS, FIBER_COLOR, KCAL_COLOR } from './constants.js';
import { macroCalories, goalTone, num } from './calc.js';
import { goalRow } from './widgets.js';

function calorieRing(totals, goals) {
  const eaten = Math.round(num(totals.kcal));
  const remaining = goals.kcal - eaten;
  const over = remaining < 0;
  const tone = goalTone(eaten, goals.kcal);
  const color = tone === 'danger' ? 'var(--danger)' : tone === 'warning' ? 'var(--warning)' : KCAL_COLOR;
  return h('div.nutri-kcal-block',
    ring({
      value: eaten,
      max: goals.kcal || 1,
      size: 168,
      stroke: 14,
      color,
      label: formatNumber(Math.abs(remaining)),
      sublabel: over ? 'kcal over' : 'kcal left',
    }),
    h('dl.nutri-kcal-facts',
      h('div', h('dt', 'Goal'), h('dd', formatNumber(goals.kcal))),
      h('div', h('dt', 'Eaten'), h('dd', formatNumber(eaten))),
      h('div', h('dt', over ? 'Over' : 'Left'), h('dd', { class: over ? 'is-over' : '' }, formatNumber(Math.abs(remaining))))));
}

function macroRings(totals, goals) {
  return h('div.nutri-macro-rings', MACROS.map((m) => {
    const value = num(totals[m.key]);
    const goal = goals[m.key];
    return h('div.nutri-macro-ring',
      ring({
        value,
        max: goal || 1,
        size: 84,
        stroke: 8,
        color: m.color,
        label: `${Math.round(value)}`,
        sublabel: goal ? `/ ${goal} g` : 'g',
      }),
      h('span.nutri-macro-ring-label', m.label),
      h('small.nutri-muted', goal ? `${percent(value, goal)}%` : '—'));
  }));
}

function splitDonut(totals) {
  const cals = macroCalories(totals);
  const total = MACROS.reduce((a, m) => a + cals[m.key], 0);
  if (!total) {
    return h('div.nutri-donut-empty', h('p.nutri-muted', 'Your macro split appears once you log food.'));
  }
  return donut({
    items: MACROS.map((m) => ({ label: m.label, value: Math.round(cals[m.key]), color: m.color })),
    size: 128,
    stroke: 18,
    centerLabel: `${formatNumber(Math.round(total))}`,
    centerSub: 'kcal from macros',
  });
}

/** Short verdict about the day so far. */
function dayVerdict(totals, goals, isPast) {
  const kcal = num(totals.kcal);
  if (!kcal) return null;
  const ratio = goals.kcal ? kcal / goals.kcal : 0;
  const proteinOk = goals.protein ? num(totals.protein) >= goals.protein * 0.9 : true;
  if (ratio > 1.1) return badge('Above calorie goal', 'danger');
  if (ratio >= 0.9 && proteinOk) return badge('On target', 'success');
  if (ratio >= 0.9) return badge('Calories on target · protein low', 'warning');
  if (isPast && ratio < 0.7) return badge('Well under goal', 'warning');
  return badge(`${Math.round(ratio * 100)}% of calories`, 'info');
}

/** Summary card for one day. */
export function renderDaySummary(totals, goals, { isPast = false, onEditGoals } = {}) {
  return card({
    title: 'Daily summary',
    icon: 'target',
    className: 'nutri-summary',
    actions: [dayVerdict(totals, goals, isPast), button('Goals', { variant: 'ghost', size: 'sm', icon: 'settings', onClick: onEditGoals })],
  },
  h('div.nutri-summary-grid',
    calorieRing(totals, goals),
    h('div.nutri-summary-macros',
      macroRings(totals, goals),
      h('div.nutri-goal-rows',
        MACROS.map((m) => goalRow(m.label, totals[m.key], goals[m.key], { color: m.color, reach: m.key === 'protein' })),
        goalRow('Fiber', round(num(totals.fiber), 1), goals.fiber, { color: FIBER_COLOR, reach: true }))),
    h('div.nutri-summary-split',
      h('h4.nutri-subtitle', 'Macro split'),
      splitDonut(totals))));
}

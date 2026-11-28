// Small presentational building blocks shared by the nutrition views and dialogs.

import { h } from '../../core/dom.js';
import { field, input, progressBar } from '../../core/ui.js';
import { formatNumber, round, percent } from '../../core/stats.js';
import { MACROS, NUTRIENT_LABELS, KCAL_COLOR, FIBER_COLOR } from './constants.js';
import { macroCalories, num, goalTone } from './calc.js';

/**
 * Wrapper for content rendered inside modals (which live outside the page view),
 * so that `.view-nutrition` scoped styles still apply.
 */
export function scoped(className, ...children) {
  return h('div', { class: `view-nutrition nutri-scope ${className}` }, children);
}

const NUTRIENT_COLORS = {
  kcal: KCAL_COLOR,
  protein: MACROS[0].color,
  carbs: MACROS[1].color,
  fat: MACROS[2].color,
  fiber: FIBER_COLOR,
};

export function nutrientColor(key) {
  return NUTRIENT_COLORS[key] || 'var(--accent)';
}

/** Five compact cells: kcal, protein, carbs, fat, fiber; optional share of goals. */
export function nutrientGrid(totals, goals) {
  const keys = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
  return h('div.nutri-grid', keys.map((k) => {
    const v = num(totals[k]);
    const goal = goals ? num(goals[k]) : 0;
    return h('div.nutri-cell', { style: { '--cell-color': nutrientColor(k) } },
      h('span.nutri-cell-value', k === 'kcal' ? formatNumber(Math.round(v)) : formatNumber(round(v, 1), 1),
        h('small', k === 'kcal' ? ' kcal' : ' g')),
      h('span.nutri-cell-label', NUTRIENT_LABELS[k]),
      goal ? h('span.nutri-cell-goal', `${percent(v, goal)}% of goal`) : null);
  }));
}

/** Horizontal stacked bar of calories from protein / carbs / fat. */
export function splitBar(totals, { showLegend = true } = {}) {
  const cals = macroCalories(totals);
  const total = MACROS.reduce((a, m) => a + cals[m.key], 0);
  return h('div.nutri-split',
    h('div.nutri-split-bar', { role: 'img', 'aria-label': 'Calories by macronutrient' },
      total
        ? MACROS.map((m) => cals[m.key] > 0 && h('span.nutri-split-seg', {
          style: { width: `${(cals[m.key] / total) * 100}%`, background: m.color },
          title: `${m.label}: ${Math.round((cals[m.key] / total) * 100)}%`,
        }))
        : h('span.nutri-split-empty')),
    showLegend && h('div.nutri-split-legend', MACROS.map((m) => h('span.legend-item',
      h('span.legend-swatch', { style: { background: m.color } }),
      `${m.label} ${total ? Math.round((cals[m.key] / total) * 100) : 0}%`))));
}

/** Labeled progress row: "Protein  62 / 100 g" with bar. */
export function goalRow(label, value, goal, { unit = 'g', reach = false, color } = {}) {
  const v = num(value);
  const tone = goalTone(v, goal, { reach });
  const left = goal ? goal - v : null;
  const note = left == null ? '' : left >= 0 ? `${formatNumber(Math.round(left))} ${unit} left` : `${formatNumber(Math.round(-left))} ${unit} over`;
  return h('div.nutri-goal-row', { style: color ? { '--row-color': color } : null },
    h('div.nutri-goal-head',
      h('span.nutri-goal-label', color && h('span.legend-swatch', { style: { background: color } }), label),
      h('span.nutri-goal-value', h('strong', formatNumber(Math.round(v))), goal ? ` / ${formatNumber(goal)} ${unit}` : ` ${unit}`)),
    progressBar(v, goal || 1, { label, tone: tone === 'info' ? null : tone }),
    note && h('small.nutri-goal-note', { class: left < 0 && !reach ? 'is-over' : '' }, note));
}

/** Number input row for the five nutrients. */
export function nutrientInputs(values = {}, { requiredKcal = false, onInput } = {}) {
  const make = (name, label, step, hint) => {
    const el = input(name, { type: 'number', value: values[name] ?? '', min: 0, step, placeholder: '0', required: name === 'kcal' && requiredKcal });
    if (onInput) el.addEventListener('input', onInput);
    return field(label, el, { hint });
  };
  return h('div.nutri-inputs',
    make('kcal', 'Calories (kcal)', '1'),
    make('protein', 'Protein (g)', '0.1'),
    make('carbs', 'Carbs (g)', '0.1'),
    make('fat', 'Fat (g)', '0.1'),
    make('fiber', 'Fiber (g)', '0.1'));
}

/** Inline "P 20 · C 30 · F 10" chips. */
export function macroChips(totals) {
  return h('span.nutri-macro-chips', MACROS.map((m) => h('span.nutri-macro-chip', { style: { '--chip-dot': m.color } },
    `${m.short} ${formatNumber(round(num(totals[m.key]), 0))}g`)));
}

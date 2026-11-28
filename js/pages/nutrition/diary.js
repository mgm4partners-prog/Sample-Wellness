// Day diary: meals grouped by type with per-meal totals and item actions.

import { h } from '../../core/dom.js';
import { button, iconButton, moreMenu, confirmDialog, toast } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { formatTime } from '../../core/dates.js';
import { formatNumber, percent } from '../../core/stats.js';
import { MEAL_TYPES } from './constants.js';
import { sumItems, fmtQty, num } from './calc.js';
import { mealsByType, itemRefs, groupNote, removeMealType, restoreMeals } from './meals-data.js';
import { macroChips } from './widgets.js';
import { openEditItem, openEditMeal, openQuickAdd, removeItemWithUndo } from './item-forms.js';
import { openCopyMeal } from './copy.js';

async function deleteMealGroup(date, type) {
  const ok = await confirmDialog({
    title: `Delete ${type.label.toLowerCase()}?`,
    message: 'All foods logged for this meal on this day will be removed.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  const removed = removeMealType(date, type.id);
  toast(`${type.label} deleted`, { action: { label: 'Undo', onClick: () => restoreMeals(removed) } });
}

function itemRow(ref) {
  const { meal, index, item } = ref;
  return h('li.nutri-item',
    h('button.nutri-item-main', { type: 'button', onclick: () => openEditItem({ meal, index }), title: 'Edit' },
      h('span.nutri-item-name', item.name),
      h('span.nutri-item-meta', fmtQty(item.qty, item.unit), macroChips(item))),
    h('span.nutri-item-kcal', formatNumber(Math.round(num(item.kcal))), h('small', ' kcal')),
    iconButton('x', `Remove ${item.name}`, () => removeItemWithUndo(meal, index), { className: 'is-danger nutri-item-remove', size: 16 }));
}

function mealSection(date, type, meals, { dayKcal, onAddFood }) {
  const refs = itemRefs(meals);
  const totals = sumItems(refs.map((r) => r.item));
  const time = meals[0] && meals[0].time;
  const note = groupNote(meals);
  const share = dayKcal ? percent(totals.kcal, dayKcal) : 0;

  const menuItems = [
    { label: 'Quick add calories', icon: 'zap', onClick: () => openQuickAdd({ date, mealType: type.id }) },
    { label: 'Copy meal from…', icon: 'copy', onClick: () => openCopyMeal({ date, mealType: type.id }) },
    { label: meals.length ? 'Edit time & note' : 'Add a note', icon: 'edit', onClick: () => openEditMeal({ date, mealType: type.id }) },
  ];
  if (meals.length) menuItems.push({ label: 'Delete meal', icon: 'trash', danger: true, onClick: () => deleteMealGroup(date, type) });

  return h('section', { class: ['nutri-meal', !refs.length && 'is-empty'], dataset: { meal: type.id } },
    h('header.nutri-meal-head',
      h('span.nutri-meal-icon', icon(type.icon, { size: 18 })),
      h('div.nutri-meal-title',
        h('h3', type.label),
        h('span.nutri-meal-sub',
          time && refs.length ? formatTime(time) : null,
          refs.length ? h('span', `${refs.length} ${refs.length === 1 ? 'item' : 'items'}`) : h('span', 'Nothing logged'),
          share ? h('span', `${share}% of day`) : null)),
      h('div.nutri-meal-total',
        h('strong', formatNumber(Math.round(totals.kcal))), h('small', ' kcal'),
        refs.length ? macroChips(totals) : null),
      h('div.nutri-meal-actions',
        iconButton('plus', `Add food to ${type.label.toLowerCase()}`, () => onAddFood(type.id)),
        moreMenu(menuItems, `${type.label} options`))),
    note && h('p.nutri-meal-note', icon('book', { size: 14 }), note),
    refs.length
      ? h('ul.nutri-items', refs.map(itemRow))
      : h('div.nutri-meal-empty',
        button('Add food', { variant: 'ghost', size: 'sm', icon: 'plus', onClick: () => onAddFood(type.id) }),
        button('Copy from another day', { variant: 'ghost', size: 'sm', icon: 'copy', onClick: () => openCopyMeal({ date, mealType: type.id }) })));
}

/** All four meal sections for a date. */
export function renderDiary(date, { dayKcal, onAddFood }) {
  const groups = mealsByType(date);
  return h('div.nutri-meals', MEAL_TYPES.map((t) => mealSection(date, t, groups[t.id], { dayKcal, onAddFood })));
}

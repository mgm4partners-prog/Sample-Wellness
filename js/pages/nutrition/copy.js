// Dialogs for copying a meal or a whole day of food from another date.

import { h, mount } from '../../core/dom.js';
import { field, input, select, row, formModal, toast, checkbox, emptyState, button } from '../../core/ui.js';
import { addDays, formatDay, relativeDay, today } from '../../core/dates.js';
import { formatNumber } from '../../core/stats.js';
import { MEAL_TYPES, MEAL_TYPE_OPTIONS, mealTypeInfo } from './constants.js';
import { sumItems, fmtQty, dayTotals } from './calc.js';
import { mealsByType, itemRefs, copyItems, previousLoggedDate, mealsOn } from './meals-data.js';
import { scoped, macroChips } from './widgets.js';

/** Preview list of items for one meal type on a date. */
function mealPreview(date, mealType) {
  const items = itemRefs(mealsByType(date)[mealType]).map((r) => r.item);
  if (!items.length) {
    return emptyState({ icon: 'utensils', title: 'Nothing logged', text: `No ${mealTypeInfo(mealType).label.toLowerCase()} on ${formatDay(date)}.` });
  }
  const totals = sumItems(items);
  return h('div.nutri-copy-preview',
    h('ul.nutri-copy-items', items.map((it) => h('li',
      h('span.nutri-copy-name', it.name),
      h('span.nutri-copy-qty', fmtQty(it.qty, it.unit)),
      h('span.nutri-copy-kcal', `${formatNumber(it.kcal)} kcal`)))),
    h('div.nutri-copy-total', h('strong', `${formatNumber(totals.kcal)} kcal`), macroChips(totals)));
}

/** Preview for a whole day: totals per meal type. */
function dayPreview(date) {
  const groups = mealsByType(date);
  const rows = MEAL_TYPES.map((t) => {
    const items = itemRefs(groups[t.id]).map((r) => r.item);
    return { type: t, items, totals: sumItems(items) };
  }).filter((r) => r.items.length);
  if (!rows.length) return emptyState({ icon: 'calendar', title: 'Nothing logged', text: `No food logged on ${formatDay(date)}.` });
  const total = dayTotals(mealsOn(date));
  return h('div.nutri-copy-preview',
    h('ul.nutri-copy-items', rows.map((r) => h('li',
      h('span.nutri-copy-name', r.type.label),
      h('span.nutri-copy-qty', `${r.items.length} ${r.items.length === 1 ? 'item' : 'items'}`),
      h('span.nutri-copy-kcal', `${formatNumber(r.totals.kcal)} kcal`)))),
    h('div.nutri-copy-total', h('strong', `${formatNumber(total.kcal)} kcal`), macroChips(total)));
}

function defaultSourceDate(date) {
  return previousLoggedDate(date) || addDays(date, -1);
}

/** Shortcut buttons for common source dates. */
function dateShortcuts(date, dateInput, onPick) {
  const options = [
    { label: 'Previous day', key: addDays(date, -1) },
    { label: 'Same day last week', key: addDays(date, -7) },
  ];
  const lastLogged = previousLoggedDate(date);
  if (lastLogged && !options.some((o) => o.key === lastLogged)) options.unshift({ label: `Last logged (${relativeDay(lastLogged)})`, key: lastLogged });
  return h('div.cluster.nutri-copy-shortcuts', options.map((o) => button(o.label, {
    variant: 'ghost', size: 'sm',
    onClick: () => { dateInput.value = o.key; onPick(); },
  })));
}

/** Copy one meal from another date into `date`. */
export function openCopyMeal({ date, mealType = 'breakfast' }) {
  const preview = h('div.nutri-copy-preview-wrap');
  const dateInput = input('fromDate', { type: 'date', value: defaultSourceDate(date), max: today(), required: true });
  const sourceSelect = select('sourceType', MEAL_TYPE_OPTIONS, mealType);
  const draw = () => mount(preview, dateInput.value ? mealPreview(dateInput.value, sourceSelect.value) : null);
  dateInput.addEventListener('change', draw);
  sourceSelect.addEventListener('change', draw);

  const fields = scoped('nutri-copy-form',
    row(field('From date', dateInput), field('Meal to copy', sourceSelect)),
    dateShortcuts(date, dateInput, draw),
    preview,
    row(field(`Add to (${relativeDay(date)})`, select('targetType', MEAL_TYPE_OPTIONS, mealType))),
    checkbox('replace', 'Replace foods already in that meal', false));
  draw();

  return formModal({
    title: 'Copy a meal',
    fields,
    submitLabel: 'Copy meal',
    onSubmit: (values) => {
      if (values.fromDate === date && values.sourceType === values.targetType) return 'Pick a different date or meal to copy from.';
      const count = copyItems({ fromDate: values.fromDate, toDate: date, sourceType: values.sourceType, targetType: values.targetType, replace: values.replace });
      if (!count) return 'That meal has no foods to copy.';
      toast(`Copied ${count} ${count === 1 ? 'item' : 'items'} to ${mealTypeInfo(values.targetType).label.toLowerCase()}`, { tone: 'success' });
      return true;
    },
  });
}

/** Copy all meals from another date into `date`. */
export function openCopyDay({ date }) {
  const preview = h('div.nutri-copy-preview-wrap');
  const dateInput = input('fromDate', { type: 'date', value: defaultSourceDate(date), max: today(), required: true });
  const draw = () => mount(preview, dateInput.value ? dayPreview(dateInput.value) : null);
  dateInput.addEventListener('change', draw);

  const fields = scoped('nutri-copy-form',
    field('Copy everything from', dateInput),
    dateShortcuts(date, dateInput, draw),
    preview,
    checkbox('replace', `Replace what is already logged on ${formatDay(date)}`, false));
  draw();

  return formModal({
    title: `Copy a day into ${relativeDay(date)}`,
    fields,
    submitLabel: 'Copy day',
    onSubmit: (values) => {
      if (values.fromDate === date) return 'Pick a different date to copy from.';
      const count = copyItems({ fromDate: values.fromDate, toDate: date, replace: values.replace });
      if (!count) return 'Nothing is logged on that date.';
      toast(`Copied ${count} ${count === 1 ? 'item' : 'items'} from ${formatDay(values.fromDate)}`, { tone: 'success' });
      return true;
    },
  });
}

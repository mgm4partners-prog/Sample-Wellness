// Dialogs for quick-adding calories, editing logged items and editing a meal.

import { h } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { field, input, select, textarea, row, formModal, button, toast, checkbox } from '../../core/ui.js';
import { relativeDay } from '../../core/dates.js';
import { formatNumber, round } from '../../core/stats.js';
import { MEAL_TYPE_OPTIONS, mealTypeInfo, NUTRIENT_KEYS } from './constants.js';
import { kcalFromMacros, roundNutrients, num, scaleFood } from './calc.js';
import { addItems, updateItem, removeItem, moveItem, updateMealGroup, mealsByType, groupNote, restoreMeals } from './meals-data.js';
import { nutrientInputs, scoped } from './widgets.js';

/** Read nutrient values from a form, filling kcal from macros when left blank. */
function readNutrients(values) {
  const n = roundNutrients(values);
  if ((values.kcal == null || values.kcal === '') && (n.protein || n.carbs || n.fat)) n.kcal = kcalFromMacros(n);
  return n;
}

function macroEstimateEl() {
  const el = h('small.nutri-estimate');
  const update = (form) => {
    const kcal = kcalFromMacros({ protein: form.protein.value, carbs: form.carbs.value, fat: form.fat.value });
    const typed = num(form.kcal.value);
    if (!kcal) el.textContent = '';
    else if (!form.kcal.value) el.textContent = `Calories will be estimated from macros: ${formatNumber(kcal)} kcal.`;
    else if (Math.abs(kcal - typed) > Math.max(25, typed * 0.15)) el.textContent = `Macros add up to ${formatNumber(kcal)} kcal, which differs from the calories entered.`;
    else el.textContent = `Macros add up to ${formatNumber(kcal)} kcal.`;
  };
  return { el, update };
}

/** Log calories and macros directly, without a food from the database. */
export function openQuickAdd({ date, mealType = 'snack', name = '' } = {}) {
  const estimate = macroEstimateEl();
  const fields = scoped('nutri-quick-form',
    row(
      field('Description', input('name', { value: name || '', placeholder: 'Quick add', maxlength: 120, autofocus: true })),
      field('Meal', select('mealType', MEAL_TYPE_OPTIONS, mealType))),
    nutrientInputs({}, { onInput: (e) => estimate.update(e.target.form) }),
    estimate.el,
    h('p.nutri-form-hint', 'Leave calories blank to calculate them from protein, carbs and fat (4 / 4 / 9 kcal per gram).'));

  return formModal({
    title: `Quick add · ${relativeDay(date)}`,
    fields,
    submitLabel: 'Add',
    onSubmit: (values) => {
      const nutrients = readNutrients(values);
      if (!nutrients.kcal && !nutrients.protein && !nutrients.carbs && !nutrients.fat) {
        return 'Enter calories or at least one macronutrient.';
      }
      const item = { name: String(values.name || '').trim() || 'Quick add', qty: 1, unit: 'serving', ...nutrients };
      addItems(date, values.mealType, [item]);
      toast(`Added ${formatNumber(item.kcal)} kcal to ${mealTypeInfo(values.mealType).label.toLowerCase()}`, { tone: 'success' });
      return true;
    },
  });
}

/**
 * Edit a logged item. Changing the quantity rescales nutrients proportionally
 * while "Scale nutrition with quantity" is checked.
 */
export function openEditItem({ meal, index }) {
  const item = meal.items[index];
  if (!item) return null;
  const original = { ...item };
  const estimate = macroEstimateEl();

  const qtyInput = input('qty', { type: 'number', value: item.qty, min: 0.01, step: 'any', required: true });
  const scaleBox = checkbox('scale', 'Scale nutrition with quantity', true);
  const inputs = nutrientInputs(item, { onInput: (e) => estimate.update(e.target.form) });

  qtyInput.addEventListener('input', () => {
    const form = qtyInput.form;
    if (!form.scale.checked) return;
    const oldQty = num(original.qty);
    const q = num(qtyInput.value);
    if (!oldQty || q <= 0) return;
    const scaled = scaleFood(original, q / oldQty);
    for (const k of NUTRIENT_KEYS) form[k].value = scaled[k];
    estimate.update(form);
  });

  const fields = scoped('nutri-edit-form',
    field('Name', input('name', { value: item.name, maxlength: 120, required: true })),
    row(
      field('Quantity', qtyInput),
      field('Unit', input('unit', { value: item.unit, maxlength: 30, required: true })),
      field('Meal', select('mealType', MEAL_TYPE_OPTIONS, meal.mealType))),
    scaleBox,
    inputs,
    estimate.el);

  const m = formModal({
    title: 'Edit food',
    fields,
    submitLabel: 'Save',
    extraActions: [button('Remove', {
      variant: 'ghost', icon: 'trash', className: 'nutri-danger-text',
      onClick: () => {
        m.close();
        removeItemWithUndo(meal, index);
      },
    })],
    onSubmit: (values) => {
      const qty = num(values.qty);
      if (qty <= 0) return 'Quantity must be greater than zero.';
      const nutrients = readNutrients(values);
      updateItem(meal.id, index, { name: values.name, qty: round(qty, 2), unit: values.unit, ...nutrients });
      if (values.mealType !== meal.mealType) {
        moveItem(meal.id, index, values.mealType);
        toast(`Moved to ${mealTypeInfo(values.mealType).label.toLowerCase()}`, { tone: 'success' });
      }
      return true;
    },
  });
  return m;
}

/** Remove an item and offer to undo. */
export function removeItemWithUndo(meal, index) {
  const before = store.get('meals', meal.id);
  const removed = removeItem(meal.id, index);
  if (!removed) return;
  toast(`Removed ${removed.name}`, {
    action: {
      label: 'Undo',
      onClick: () => {
        if (store.get('meals', meal.id)) store.update('meals', meal.id, { items: before.items });
        else restoreMeals([before]);
      },
    },
  });
}

/** Edit the time, note and type of a day's meal group. */
export function openEditMeal({ date, mealType }) {
  const group = mealsByType(date)[mealType];
  const first = group[0];
  const info = mealTypeInfo(mealType);
  const fields = scoped('nutri-meal-form',
    row(
      field('Meal', select('newType', MEAL_TYPE_OPTIONS, mealType), { hint: 'Changing the meal moves all of its foods.' }),
      field('Time', input('time', { type: 'time', value: (first && first.time) || info.time, required: true }))),
    field('Note', textarea('note', { value: groupNote(group), rows: 3, maxlength: 500, placeholder: 'Where, with whom, how you felt…' })));

  return formModal({
    title: `${info.label} · ${relativeDay(date)}`,
    fields,
    submitLabel: 'Save',
    onSubmit: (values) => {
      updateMealGroup(date, mealType, { time: values.time, note: String(values.note || '').trim(), newType: values.newType });
      return true;
    },
  });
}

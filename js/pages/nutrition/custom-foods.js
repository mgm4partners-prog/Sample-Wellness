// Custom foods: create/edit dialog and the "Foods" tab (my foods + reference browser).

import { h, mount, debounce } from '../../core/dom.js';
import { store } from '../../core/store.js';
import {
  card, button, iconButton, field, input, select, row, formModal, confirmDialog, toast,
  emptyState, searchBox, chip, badge, moreMenu, segmented,
} from '../../core/ui.js';
import { formatNumber } from '../../core/stats.js';
import { FOOD_CATEGORIES } from '../../data/foods.js';
import { builtinFoods, customFoods, categoryLabel, nameKey, CATEGORY_OPTIONS } from './food-index.js';
import { kcalFromMacros, roundNutrients, num, fmtQty } from './calc.js';
import { nutrientInputs, macroChips, scoped, splitBar } from './widgets.js';

const UNIT_SUGGESTIONS = ['g', 'ml', 'serving', 'piece', 'slice', 'cup', 'tbsp', 'tsp', 'bowl', 'bar', 'scoop', 'medium', 'large'];

/** Validate and normalize the custom food form values. Returns a record or an error string. */
function parseFoodForm(values, existingId) {
  const name = String(values.name || '').trim();
  if (!name) return 'Please give the food a name.';
  const duplicate = store.list('customFoods', (f) => f.id !== existingId && nameKey(f.name) === nameKey(name));
  if (duplicate.length) return 'You already have a custom food with this name.';
  const serving = num(values.serving);
  if (serving <= 0) return 'Serving size must be greater than zero.';
  const nutrients = roundNutrients(values);
  if (values.kcal == null && (nutrients.protein || nutrients.carbs || nutrients.fat)) {
    nutrients.kcal = kcalFromMacros(nutrients);
  }
  if (!nutrients.kcal && !nutrients.protein && !nutrients.carbs && !nutrients.fat) {
    return 'Enter calories or at least one macronutrient.';
  }
  return {
    name: name.slice(0, 80),
    serving,
    unit: String(values.unit || 'serving').trim().slice(0, 20) || 'serving',
    category: values.category || 'prepared',
    ...nutrients,
  };
}

/**
 * Open the custom food editor. `food` may be an existing custom food (edit),
 * a built-in food (duplicate into my foods) or a partial object with a name.
 */
export function openCustomFoodForm({ food = null, onSaved } = {}) {
  const editing = food && food.source === 'custom' ? food : null;
  const base = food || {};
  const datalistId = `nutri-units-${Math.random().toString(36).slice(2, 7)}`;
  const estimate = h('small.nutri-estimate');
  const updateEstimate = (e) => {
    const form = e.target.form;
    const kcal = kcalFromMacros({ protein: form.protein.value, carbs: form.carbs.value, fat: form.fat.value });
    estimate.textContent = kcal ? `Macros add up to about ${formatNumber(kcal)} kcal.` : '';
  };
  const fields = scoped('nutri-food-form',
    field('Name', input('name', { value: base.name || '', placeholder: 'e.g. Homemade granola', required: true, maxlength: 80, autofocus: true })),
    row(
      field('Serving size', input('serving', { type: 'number', value: base.serving ?? 100, min: 0.01, step: 'any', required: true })),
      field('Unit', input('unit', { value: base.unit || 'g', list: datalistId, maxlength: 20, required: true })),
      field('Category', select('category', CATEGORY_OPTIONS, base.category || 'prepared'))),
    h('datalist', { id: datalistId }, UNIT_SUGGESTIONS.map((u) => h('option', { value: u }))),
    h('p.nutri-form-hint', 'Nutrition values are per serving as entered above.'),
    nutrientInputs(base, { onInput: updateEstimate }),
    estimate);

  const extraActions = editing ? [button('Delete', {
    variant: 'ghost', icon: 'trash', className: 'nutri-danger-text',
    onClick: async () => {
      m.close();
      await deleteCustomFood(editing);
    },
  })] : [];

  const m = formModal({
    title: editing ? 'Edit custom food' : food && food.source === 'builtin' ? 'Save as my food' : 'New custom food',
    fields,
    submitLabel: editing ? 'Save changes' : 'Add food',
    extraActions,
    onSubmit: (values) => {
      const record = parseFoodForm(values, editing && editing.id);
      if (typeof record === 'string') return record;
      const saved = editing ? store.update('customFoods', editing.id, record) : store.add('customFoods', record);
      toast(editing ? 'Food updated' : `“${saved.name}” added to my foods`, { tone: 'success' });
      if (onSaved) onSaved(saved);
      return true;
    },
  });
  return m;
}

export async function deleteCustomFood(food) {
  const ok = await confirmDialog({
    title: 'Delete custom food?',
    message: `“${food.name}” will be removed from your foods. Meals already logged keep their values.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  const snapshot = store.get('customFoods', food.id);
  store.remove('customFoods', food.id);
  toast('Custom food deleted', { action: snapshot ? { label: 'Undo', onClick: () => store.add('customFoods', snapshot) } : null });
}

/* ------------------------------------------------------------------ Foods tab */

/**
 * Render the Foods tab. `state` persists filters between re-renders.
 * onAddToDiary(food) opens the serving dialog for that food.
 */
export function renderFoodsTab(container, state, { onAddToDiary }) {
  const myFoods = customFoods();
  mount(container,
    h('div.nutri-foods-layout',
      renderMyFoods(myFoods, state, onAddToDiary),
      renderReference(state, onAddToDiary)));
}

function foodRow(food, { onAdd, actions }) {
  return h('div.nutri-food-row',
    h('div.nutri-food-main',
      h('div.nutri-food-name', food.name),
      h('div.nutri-food-meta',
        h('span', fmtQty(food.serving, food.unit)),
        h('span.nutri-dot-sep', '·'),
        h('strong', `${formatNumber(Math.round(num(food.kcal)))} kcal`),
        macroChips(food))),
    h('div.nutri-food-actions',
      onAdd && iconButton('plus', `Add ${food.name} to diary`, () => onAdd(food)),
      actions));
}

function myFoodRows(foods, query, onAddToDiary) {
  const q = nameKey(query || '');
  const shown = q ? foods.filter((f) => nameKey(f.name).includes(q)) : foods;
  if (!shown.length) {
    return emptyState({
      icon: foods.length ? 'search' : 'utensils',
      title: foods.length ? 'No matching foods' : 'No custom foods yet',
      text: foods.length ? 'Try a different search.' : 'Save recipes and packaged foods you eat often with their own nutrition values.',
    });
  }
  return shown.map((f) => foodRow(f, {
    onAdd: onAddToDiary,
    actions: moreMenu([
      { label: 'Edit', icon: 'edit', onClick: () => openCustomFoodForm({ food: f }) },
      { label: 'Duplicate', icon: 'copy', onClick: () => duplicateCustomFood(f) },
      { label: 'Delete', icon: 'trash', danger: true, onClick: () => deleteCustomFood(f) },
    ]),
  }));
}

function renderMyFoods(foods, state, onAddToDiary) {
  const listEl = h('div.nutri-food-list', myFoodRows(foods, state.myQuery, onAddToDiary));
  const onSearch = debounce((v) => {
    state.myQuery = v;
    mount(listEl, myFoodRows(foods, v, onAddToDiary));
  }, 150);
  return card({
    title: 'My foods',
    subtitle: `${foods.length} custom ${foods.length === 1 ? 'food' : 'foods'}`,
    icon: 'star',
    className: 'nutri-myfoods',
    actions: button('New food', { variant: 'soft', icon: 'plus', size: 'sm', onClick: () => openCustomFoodForm() }),
  },
  foods.length > 4 && searchBox(onSearch, { placeholder: 'Search my foods…', value: state.myQuery || '' }),
  listEl);
}

function duplicateCustomFood(food) {
  const names = new Set(store.list('customFoods').map((f) => nameKey(f.name)));
  let n = 2;
  let name = `${food.name} (copy)`;
  while (names.has(nameKey(name))) name = `${food.name} (copy ${n++})`;
  const { id, createdAt, updatedAt, source, ...rest } = food;
  store.add('customFoods', { ...rest, name });
  toast(`Duplicated as “${name}”`, { tone: 'success' });
}

const SORTS = [
  { value: 'name', label: 'A–Z' },
  { value: 'protein', label: 'Protein' },
  { value: 'fiber', label: 'Fiber' },
  { value: 'kcal', label: 'Calories' },
];

/** Built-in food reference with category chips, search and sorting. */
function renderReference(state, onAddToDiary) {
  const listEl = h('div.nutri-food-list.nutri-reference-list');
  const countEl = h('span.nutri-count');
  const all = builtinFoods();

  const sortValue = (f) => {
    if (state.refSort === 'protein') return num(f.kcal) ? num(f.protein) / num(f.kcal) : 0;
    if (state.refSort === 'fiber') return num(f.kcal) ? num(f.fiber) / num(f.kcal) : num(f.fiber);
    return num(f.kcal);
  };

  const draw = () => {
    const q = nameKey(state.refQuery || '');
    let foods = all.filter((f) => (!state.refCategory || f.category === state.refCategory) && (!q || nameKey(f.name).includes(q)));
    if (state.refSort && state.refSort !== 'name') {
      foods = foods.slice().sort((a, b) => sortValue(b) - sortValue(a));
      if (state.refSort === 'kcal') foods.reverse();
    } else {
      foods = foods.slice().sort((a, b) => a.name.localeCompare(b.name));
    }
    countEl.textContent = `${foods.length} of ${all.length}`;
    mount(listEl, foods.length
      ? foods.slice(0, state.refLimit || 40).map((f) => foodRow(f, {
        onAdd: onAddToDiary,
        actions: iconButton('star', 'Save as my food to customize', () => openCustomFoodForm({ food: f })),
      }))
      : emptyState({ icon: 'search', title: 'No foods found', text: 'Try another search or create a custom food.' }));
    if (foods.length > (state.refLimit || 40)) {
      listEl.appendChild(h('div.nutri-more',
        button(`Show more (${foods.length - (state.refLimit || 40)} hidden)`, {
          variant: 'ghost', size: 'sm',
          onClick: () => { state.refLimit = (state.refLimit || 40) + 60; draw(); },
        })));
    }
  };

  const chips = h('div.pill-row.nutri-cat-chips',
    chip('All', { active: !state.refCategory, onClick: () => setCategory('') }),
    FOOD_CATEGORIES.map((c) => chip(c.label, { active: state.refCategory === c.id, onClick: () => setCategory(c.id) })));

  function setCategory(id) {
    state.refCategory = id;
    state.refLimit = 40;
    chips.querySelectorAll('.chip').forEach((el, i) => {
      const active = i === 0 ? !id : FOOD_CATEGORIES[i - 1].id === id;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-pressed', String(active));
    });
    draw();
  }

  draw();

  return card({
    title: 'Food reference',
    subtitle: 'Approximate values for common generic foods',
    icon: 'book',
    className: 'nutri-reference',
    actions: countEl,
  },
  h('div.nutri-reference-tools',
    searchBox(debounce((v) => { state.refQuery = v; state.refLimit = 40; draw(); }, 150), { placeholder: 'Search foods…', value: state.refQuery || '' }),
    h('div.nutri-sort', h('span.nutri-sort-label', 'Sort'), segmented(SORTS, state.refSort || 'name', (v) => { state.refSort = v; draw(); }, { name: 'nutri-ref-sort' }))),
  chips,
  listEl);
}

/** Small detail block used by the picker to describe a food. */
export function foodSummary(food) {
  return h('div.nutri-food-summary',
    h('div.nutri-food-summary-head',
      h('strong', food.name),
      food.source === 'custom' ? badge('My food', 'accent') : food.category ? badge(categoryLabel(food.category)) : badge('From log', 'info')),
    h('small', `Per ${fmtQty(food.serving, food.unit)}: ${formatNumber(Math.round(num(food.kcal)))} kcal`),
    splitBar(food, { showLegend: false }));
}

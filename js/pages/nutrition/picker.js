// Food picker: search built-in, custom and previously logged foods, then choose
// a serving amount with a live nutrition preview and add it to a meal.

import { h, mount, debounce } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { modal, button, iconButton, select, field, searchBox, segmented, toast, emptyState } from '../../core/ui.js';
import { formatDay, relativeDay } from '../../core/dates.js';
import { formatNumber, round, percent } from '../../core/stats.js';
import { MEAL_TYPE_OPTIONS, mealTypeInfo, PICKER_PAGE_SIZE } from './constants.js';
import { foodCatalog, searchFoods, recentFoods, frequentFoods, CATEGORY_OPTIONS, sourceLabel } from './food-index.js';
import { itemFromFood, dayTotals, addTotals, goalsFromSettings, num, fmtQty, servingsFromAmount } from './calc.js';
import { addItems, mealsOn } from './meals-data.js';
import { nutrientGrid, splitBar, scoped, macroChips } from './widgets.js';
import { openCustomFoodForm, foodSummary } from './custom-foods.js';
import { openQuickAdd } from './item-forms.js';

const SOURCES = [
  { value: 'all', label: 'All' },
  { value: 'recent', label: 'Recent' },
  { value: 'frequent', label: 'Frequent' },
  { value: 'custom', label: 'My foods' },
];

const QUICK_SERVINGS = [0.5, 1, 1.5, 2, 3];

/**
 * Open the picker.
 * opts: { date, mealType, food? } — when `food` is given the serving step opens directly.
 */
export function openFoodPicker({ date, mealType = 'snack', food = null } = {}) {
  const state = {
    date,
    mealType,
    query: '',
    source: 'all',
    category: '',
    limit: PICKER_PAGE_SIZE,
    catalog: foodCatalog(),
    selected: null,
    added: 0,
  };

  const body = scoped('nutri-picker');
  const unsubscribe = store.subscribe((change) => {
    if (change.collection === 'customFoods' || change.type === 'reset') state.catalog = foodCatalog();
  });
  const m = modal({
    title: `Add food · ${relativeDay(date)}`,
    size: 'lg',
    body,
    onClose: unsubscribe,
    actions: [button('Done', { variant: 'primary', onClick: () => m.close() })],
  });

  const showList = () => {
    state.selected = null;
    renderList(body, state, { onSelect: showDetail, onQuickAdd, onCreate });
  };
  const showDetail = (f) => {
    state.selected = f;
    renderDetail(body, state, { onBack: showList, onAdded });
  };
  const onAdded = (item) => {
    state.added += 1;
    state.catalog = foodCatalog();
    toast(`Added ${item.name} to ${mealTypeInfo(state.mealType).label.toLowerCase()}`, { tone: 'success', duration: 2000 });
    showList();
  };
  const onQuickAdd = () => {
    m.close();
    openQuickAdd({ date: state.date, mealType: state.mealType, name: state.query });
  };
  const onCreate = () => {
    openCustomFoodForm({
      food: { name: state.query },
      onSaved: (saved) => {
        state.catalog = foodCatalog();
        const entry = state.catalog.find((f) => f.id === saved.id);
        if (entry) showDetail(entry);
      },
    });
  };

  if (food) {
    const entry = state.catalog.find((f) => f.id === food.id) || { ...food, uses: 0, recentRank: Infinity };
    showDetail(entry);
  } else {
    showList();
  }
  return m;
}

/* ------------------------------------------------------------------ list step */

function renderList(body, state, { onSelect, onQuickAdd, onCreate }) {
  const results = h('div.nutri-picker-results', { role: 'list' });
  const searchInputWrap = searchBox(debounce((v) => {
    state.query = v;
    state.limit = PICKER_PAGE_SIZE;
    drawResults();
  }, 120), { placeholder: 'Search foods, e.g. oats, chicken, latte…', value: state.query });

  const drawResults = () => mount(results, buildResults(state, { onSelect, onQuickAdd, onCreate, onMore: () => { state.limit += PICKER_PAGE_SIZE; drawResults(); } }));

  mount(body,
    h('div.nutri-picker-toolbar',
      searchInputWrap,
      h('div.nutri-picker-filters',
        segmented(SOURCES, state.source, (v) => { state.source = v; state.limit = PICKER_PAGE_SIZE; drawResults(); }, { name: 'nutri-picker-src' }),
        select('category', [{ value: '', label: 'All categories' }, ...CATEGORY_OPTIONS], state.category, {
          className: 'nutri-picker-cat',
          onChange: (e) => { state.category = e.target.value; state.limit = PICKER_PAGE_SIZE; drawResults(); },
        }),
        field('Meal', select('mealType', MEAL_TYPE_OPTIONS, state.mealType, { onChange: (e) => { state.mealType = e.target.value; } }), { className: 'nutri-picker-meal' }))),
    results);

  drawResults();
  requestAnimationFrame(() => {
    const inp = searchInputWrap.querySelector('input');
    if (inp) inp.focus();
  });
}

function buildResults(state, { onSelect, onQuickAdd, onCreate, onMore }) {
  const browsing = !state.query && state.source === 'all' && !state.category;
  if (browsing) {
    const recent = recentFoods(state.catalog, 8);
    const frequent = frequentFoods(state.catalog, 8).filter((f) => !recent.includes(f));
    const sections = [];
    if (recent.length) sections.push(resultSection('Recent', recent, onSelect));
    if (frequent.length) sections.push(resultSection('Frequent', frequent, onSelect));
    const rest = searchFoods(state.catalog, {}).filter((f) => !recent.includes(f) && !frequent.includes(f));
    sections.push(resultSection(sections.length ? 'All foods' : 'Popular foods', rest.slice(0, state.limit), onSelect));
    if (rest.length > state.limit) sections.push(moreButton(rest.length - state.limit, onMore));
    sections.push(pickerFooter(state, onQuickAdd, onCreate));
    return sections;
  }

  const found = searchFoods(state.catalog, { query: state.query, category: state.category, source: state.source });
  if (!found.length) {
    return [
      emptyState({
        icon: 'search',
        title: state.source === 'custom' && !state.query ? 'No custom foods yet' : 'No foods found',
        text: state.query ? `Nothing matches “${state.query}”. Add it as a custom food or log the calories directly.` : 'Try another filter.',
      }),
      pickerFooter(state, onQuickAdd, onCreate),
    ];
  }
  return [
    h('div.nutri-picker-count', `${found.length} ${found.length === 1 ? 'result' : 'results'}`),
    resultSection(null, found.slice(0, state.limit), onSelect),
    found.length > state.limit && moreButton(found.length - state.limit, onMore),
    pickerFooter(state, onQuickAdd, onCreate),
  ];
}

function resultSection(title, foods, onSelect) {
  return h('div.nutri-picker-section',
    title && h('h4.nutri-picker-section-title', title),
    foods.map((f) => h('button.nutri-picker-item', { type: 'button', role: 'listitem', onclick: () => onSelect(f) },
      h('div.nutri-picker-item-main',
        h('span.nutri-picker-item-name', f.name),
        h('span.nutri-picker-item-meta',
          fmtQty(f.serving, f.unit),
          h('span.nutri-dot-sep', '·'),
          sourceLabel(f),
          f.uses > 1 && h('span.nutri-picker-uses', `logged ${f.uses}×`))),
      h('div.nutri-picker-item-side',
        h('strong', `${formatNumber(Math.round(num(f.kcal)))}`), h('small', 'kcal')))));
}

function moreButton(hidden, onMore) {
  return h('div.nutri-more', button(`Show ${Math.min(hidden, PICKER_PAGE_SIZE)} more`, { variant: 'ghost', size: 'sm', onClick: onMore }));
}

function pickerFooter(state, onQuickAdd, onCreate) {
  return h('div.nutri-picker-footer',
    h('span', 'Can’t find it?'),
    button('Quick add calories', { variant: 'ghost', size: 'sm', icon: 'zap', onClick: onQuickAdd }),
    button(state.query ? `Create “${state.query}”` : 'Create custom food', { variant: 'ghost', size: 'sm', icon: 'plus', onClick: onCreate }));
}

/* ------------------------------------------------------------------ detail step */

function renderDetail(body, state, { onBack, onAdded }) {
  const food = state.selected;
  let servings = 1;

  const servingsInput = h('input.input', { type: 'number', name: 'servings', min: 0.05, step: 0.25, value: 1, 'aria-label': 'Servings' });
  const amountInput = h('input.input', { type: 'number', name: 'amount', min: 0.01, step: 'any', value: round(num(food.serving) || 1, 2), 'aria-label': `Amount in ${food.unit}` });
  const preview = h('div.nutri-picker-preview');
  const addBtn = button('Add to diary', { variant: 'primary', icon: 'plus' });
  const quickRow = h('div.nutri-quick-servings');

  const setServings = (value, from) => {
    servings = Math.max(0, round(num(value), 3));
    if (from !== 'servings') servingsInput.value = round(servings, 2);
    if (from !== 'amount') amountInput.value = round(servings * (num(food.serving) || 1), 2);
    quickRow.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.v) === servings));
    drawPreview();
  };

  const drawPreview = () => {
    const item = itemFromFood(food, servings);
    const settings = store.getSettings();
    const goals = goalsFromSettings(settings);
    const before = dayTotals(mealsOn(state.date));
    const after = addTotals(before, item);
    const kcalPct = percent(item.kcal, goals.kcal);
    addBtn.disabled = servings <= 0;
    mount(preview,
      h('div.nutri-preview-head',
        h('div',
          h('span.nutri-preview-kcal', formatNumber(item.kcal)),
          h('span.nutri-preview-unit', ' kcal')),
        h('span.nutri-preview-qty', fmtQty(item.qty, item.unit))),
      nutrientGrid(item, goals),
      splitBar(item),
      h('p.nutri-preview-note',
        goals.kcal
          ? `This is ${kcalPct}% of your daily calories. Day total after adding: ${formatNumber(after.kcal)} / ${formatNumber(goals.kcal)} kcal.`
          : `Day total after adding: ${formatNumber(after.kcal)} kcal.`));
  };

  servingsInput.addEventListener('input', () => setServings(servingsInput.value, 'servings'));
  amountInput.addEventListener('input', () => setServings(servingsFromAmount(food, amountInput.value), 'amount'));

  for (const q of QUICK_SERVINGS) {
    quickRow.appendChild(h('button', { type: 'button', class: 'chip', dataset: { v: String(q) }, onclick: () => setServings(q) }, `${q}×`));
  }

  const step = (delta) => setServings(Math.max(0.25, round(servings + delta, 2)));
  const mealSelect = select('mealType', MEAL_TYPE_OPTIONS, state.mealType, { onChange: (e) => { state.mealType = e.target.value; } });

  const submit = () => {
    if (servings <= 0) return;
    const item = itemFromFood(food, servings);
    addItems(state.date, state.mealType, [item]);
    onAdded(item);
  };
  addBtn.addEventListener('click', submit);

  const form = h('form.nutri-picker-detail', { onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('div.nutri-picker-detail-top',
      iconButton('chevronLeft', 'Back to search', onBack),
      h('div.nutri-picker-detail-title',
        foodSummary(food),
        food.uses > 0 && h('small.nutri-muted', `Logged ${food.uses}× in the last 90 days`))),
    h('div.nutri-serving-grid',
      field('Servings', h('div.nutri-stepper',
        iconButton('minus', 'Fewer servings', () => step(-0.25)),
        servingsInput,
        iconButton('plus', 'More servings', () => step(0.25)))),
      field(`Amount (${food.unit})`, amountInput, { hint: `1 serving = ${fmtQty(food.serving, food.unit)}` }),
      field('Meal', mealSelect)),
    quickRow,
    preview,
    h('div.nutri-picker-detail-actions',
      button('Back', { variant: 'ghost', onClick: onBack }),
      h('span.nutri-muted', `${formatDay(state.date)} · `, macroChips(food), ' per serving'),
      addBtn),
    h('button', { type: 'submit', hidden: true, tabindex: '-1', 'aria-hidden': 'true' }));

  mount(body, form);
  setServings(1);
  requestAnimationFrame(() => servingsInput.select());
}

// Searchable, filterable exercise picker used by the strength builder.

import { h, mount, debounce } from '../../core/dom.js';
import { button, searchBox, select, chip, badge, toast } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { list } from '../../core/store.js';
import { EXERCISES, MUSCLES, EQUIPMENT, CATEGORIES, DIFFICULTIES, findExercise } from '../../data/exercises.js';
import { sortWorkouts } from './calc.js';
import { pageModal } from './shared.js';

const MAX_RESULTS = 80;

/** Options for a filter <select> with an "All" entry first. */
export function filterOptions(labels, allLabel) {
  return [{ value: '', label: allLabel }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))];
}

/** Muscle options limited to groups that exist in the library. */
export function muscleOptions(allLabel = 'All muscles') {
  const used = new Set(EXERCISES.map((e) => e.muscle));
  return [{ value: '', label: allLabel }, ...Object.entries(MUSCLES).filter(([k]) => used.has(k)).map(([value, label]) => ({ value, label }))];
}

/** Filter the library. Every criterion is optional. */
export function filterExercises(items, { q = '', muscle = '', equipment = '', category = '', difficulty = '', includeSecondary = false } = {}) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((ex) => {
    if (muscle && ex.muscle !== muscle && !(includeSecondary && ex.secondary.includes(muscle))) return false;
    if (equipment && ex.equipment !== equipment) return false;
    if (category && ex.category !== category) return false;
    if (difficulty && ex.difficulty !== difficulty) return false;
    if (!terms.length) return true;
    const hay = `${ex.name} ${MUSCLES[ex.muscle]} ${EQUIPMENT[ex.equipment]} ${ex.secondary.map((m) => MUSCLES[m]).join(' ')}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

/** Distinct exercise names from recent workouts, most recent first. */
export function recentExerciseNames(limit = 10) {
  const seen = new Set();
  const out = [];
  for (const w of sortWorkouts(list('workouts'))) {
    for (const ex of w.exercises || []) {
      const key = String(ex.name).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(ex.name);
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

/**
 * Open the picker. onPick(names[]) receives the chosen exercise names in the
 * order they were selected.
 */
export function openExercisePicker({ title = 'Add exercises', onPick, multi = true, muscle = '' } = {}) {
  const filters = { q: '', muscle, equipment: '', category: '' };
  const selected = [];
  const results = h('div.wk-picker-results', { role: 'listbox', 'aria-multiselectable': String(multi) });
  const countEl = h('span.wk-picker-count');
  const customSlot = h('div.wk-picker-custom');
  const recentSlot = h('div.wk-picker-recent');

  const confirmBtn = button('Add', { variant: 'primary', icon: 'plus', onClick: () => finish() });

  function finish() {
    if (!selected.length) {
      toast('Pick at least one exercise', { tone: 'info' });
      return;
    }
    m.close();
    onPick(selected.slice());
  }

  function toggle(name) {
    const idx = selected.findIndex((n) => n.toLowerCase() === name.toLowerCase());
    if (idx >= 0) selected.splice(idx, 1);
    else if (multi) selected.push(name);
    else selected.splice(0, selected.length, name);
    renderResults();
    if (!multi && selected.length) finish();
  }

  function isSelected(name) {
    return selected.some((n) => n.toLowerCase() === name.toLowerCase());
  }

  function renderRecent() {
    const names = recentExerciseNames(8);
    if (!names.length || filters.q) {
      mount(recentSlot);
      return;
    }
    mount(recentSlot,
      h('div.wk-picker-label', 'Recently used'),
      h('div.cluster', names.map((n) => chip(n, { active: isSelected(n), onClick: () => toggle(n) }))));
  }

  function renderCustom() {
    const text = filters.q.trim();
    if (!text || findExercise(text)) {
      mount(customSlot);
      return;
    }
    const name = text.replace(/\s+/g, ' ').replace(/^./, (c) => c.toUpperCase());
    mount(customSlot, button(`Add custom exercise "${name}"`, { variant: 'soft', size: 'sm', icon: 'plus', onClick: () => toggle(name) }));
  }

  function resultRow(ex) {
    const active = isSelected(ex.name);
    return h('button', {
      type: 'button',
      role: 'option',
      'aria-selected': String(active),
      class: ['wk-picker-row', active && 'is-selected'],
      onclick: () => toggle(ex.name),
    },
    h('span.wk-picker-check', active ? icon('check', { size: 16 }) : null),
    h('span.wk-picker-main',
      h('span.wk-picker-name', ex.name),
      h('span.wk-picker-meta', `${MUSCLES[ex.muscle]} · ${EQUIPMENT[ex.equipment]}`)),
    badge(DIFFICULTIES[ex.difficulty], ex.difficulty === 'beginner' ? 'success' : ex.difficulty === 'advanced' ? 'danger' : 'warning'));
  }

  function renderResults() {
    const matches = filterExercises(EXERCISES, filters);
    const shown = matches.slice(0, MAX_RESULTS);
    mount(results,
      shown.length ? shown.map(resultRow) : h('p.wk-picker-empty', 'No exercises match. Try fewer filters or add a custom exercise.'),
      matches.length > MAX_RESULTS && h('p.wk-picker-more', `Showing ${MAX_RESULTS} of ${matches.length}. Refine your search to see more.`));
    countEl.textContent = selected.length ? `${selected.length} selected` : `${matches.length} exercises`;
    confirmBtn.querySelector('span').textContent = selected.length > 1 ? `Add ${selected.length}` : 'Add';
    confirmBtn.disabled = !selected.length;
    renderRecent();
    renderCustom();
  }

  const onSearch = debounce((value) => { filters.q = value; renderResults(); }, 120);

  const categoryChips = h('div.cluster');
  function renderCategoryChips() {
    mount(categoryChips,
      chip('All', { active: !filters.category, onClick: () => { filters.category = ''; renderCategoryChips(); renderResults(); } }),
      Object.entries(CATEGORIES).map(([value, label]) => chip(label, {
        active: filters.category === value,
        onClick: () => { filters.category = filters.category === value ? '' : value; renderCategoryChips(); renderResults(); },
      })));
  }
  renderCategoryChips();

  const body = h('div.wk-picker',
    searchBox(onSearch, { placeholder: 'Search by name, muscle or equipment' }),
    h('div.wk-picker-filters',
      select('muscle', muscleOptions(), filters.muscle, { onChange: (e) => { filters.muscle = e.target.value; renderResults(); } }),
      select('equipment', filterOptions(EQUIPMENT, 'All equipment'), '', { onChange: (e) => { filters.equipment = e.target.value; renderResults(); } })),
    categoryChips,
    recentSlot,
    customSlot,
    results);

  const m = pageModal({
    title,
    size: 'md',
    body,
    actions: [countEl, h('span.spacer'), button('Cancel', { variant: 'ghost', onClick: () => m.close() }), confirmBtn],
  });
  renderResults();
  return m;
}

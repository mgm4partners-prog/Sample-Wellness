// Strength builder: an editable list of exercises with sets
// (reps, weight, done). Used by the workout editor and live mode.

import { h, mount } from '../../core/dom.js';
import { button, iconButton, badge, moreMenu } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { list } from '../../core/store.js';
import { kgToDisplay, displayToKg, weightUnit, isImperial } from '../../core/units.js';
import { findExercise, MUSCLES } from '../../data/exercises.js';
import { previousSets, measureLabel, measureOf, exerciseTotals, formatSet, formatVolume, formatWeight } from './calc.js';
import { openExercisePicker } from './picker.js';

const DEFAULT_SETS = 3;
const DEFAULT_REPS = { reps: 10, seconds: 30, minutes: 10 };

/**
 * Deep copy exercises into the shape stored on a workout. In live mode a set
 * is only done once explicitly ticked; when editing, missing flags mean done.
 */
export function cloneExercises(exercises = [], { live = false } = {}) {
  return exercises.map((ex) => ({
    name: ex.name,
    sets: (ex.sets || []).map((st) => ({
      reps: st.reps ?? null,
      weightKg: st.weightKg ?? null,
      done: live ? st.done === true : st.done !== false,
    })),
  }));
}

/** Remove empty sets/exercises before saving. */
export function cleanExercises(exercises = []) {
  return exercises
    .map((ex) => ({
      name: String(ex.name || '').trim(),
      sets: (ex.sets || [])
        .filter((st) => Number(st.reps) > 0 || Number(st.weightKg) > 0)
        .map((st) => ({
          reps: st.reps == null || st.reps === '' ? null : Number(st.reps),
          weightKg: st.weightKg == null || st.weightKg === '' ? null : Math.round(Number(st.weightKg) * 100) / 100,
          done: st.done !== false,
        })),
    }))
    .filter((ex) => ex.name && ex.sets.length);
}

/**
 * Build a new exercise entry. Reuses the sets from the most recent session
 * of the same exercise so weights carry over automatically.
 */
export function newExerciseEntry(name, { sets = DEFAULT_SETS, reps, done = true, excludeId, beforeDate, weightKg } = {}) {
  const prev = previousSets(list('workouts'), name, { excludeId, beforeDate });
  const fallbackReps = reps ?? DEFAULT_REPS[measureOf(name)] ?? 10;
  const out = [];
  for (let i = 0; i < sets; i++) {
    const p = prev[i] || prev[prev.length - 1];
    out.push({
      reps: reps ?? (p ? p.reps : fallbackReps),
      weightKg: weightKg ?? (p ? p.weightKg ?? null : null),
      done,
    });
  }
  return { name, sets: out };
}

function numberInput({ value, step, label, onInput, className = '' }) {
  return h('input', {
    class: `input wk-set-input ${className}`,
    type: 'number',
    inputmode: 'decimal',
    min: 0,
    step,
    value: value ?? '',
    'aria-label': label,
    onfocus: (e) => e.target.select(),
    oninput: (e) => onInput(e.target.value === '' ? null : Number(e.target.value)),
  });
}

/**
 * createBuilder({ exercises, mode: 'edit'|'live', date, excludeId, onChange, onSetComplete, onShowExercise })
 * Returns { el, getExercises, setExercises, addExercises }.
 */
export function createBuilder({ exercises = [], mode = 'edit', date, excludeId, onChange, onSetComplete, onShowExercise } = {}) {
  const live = mode === 'live';
  let state = cloneExercises(exercises, { live });
  const el = h('div.wk-builder');
  const changed = () => onChange && onChange(state);

  function previousFor(name) {
    return previousSets(list('workouts'), name, { excludeId, beforeDate: date });
  }

  function addExercises(names) {
    for (const name of names) {
      state.push(newExerciseEntry(name, { done: !live, excludeId, beforeDate: date }));
    }
    render();
    changed();
  }

  function moveExercise(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= state.length) return;
    const [item] = state.splice(index, 1);
    state.splice(target, 0, item);
    render();
    changed();
  }

  function removeExercise(index) {
    state.splice(index, 1);
    render();
    changed();
  }

  function addSet(ex) {
    const last = ex.sets[ex.sets.length - 1];
    ex.sets.push({
      reps: last ? last.reps : DEFAULT_REPS[measureOf(ex.name)],
      weightKg: last ? last.weightKg : null,
      done: !live,
    });
    render();
    changed();
  }

  function duplicateSet(ex, index) {
    const src = ex.sets[index];
    ex.sets.splice(index + 1, 0, { reps: src.reps, weightKg: src.weightKg, done: !live ? src.done : false });
    render();
    changed();
  }

  function removeSet(ex, index) {
    ex.sets.splice(index, 1);
    render();
    changed();
  }

  function setRow(ex, set, index, prev) {
    const unit = measureLabel(ex.name);
    const prevSet = prev[index];
    const row = h('div', { class: ['wk-set-row', set.done && live && 'is-done'] });
    const doneBox = h('input', {
      type: 'checkbox',
      class: 'wk-set-done',
      checked: !!set.done,
      'aria-label': `Set ${index + 1} done`,
      onchange: (e) => {
        set.done = e.target.checked;
        row.classList.toggle('is-done', set.done && live);
        changed();
        if (set.done && onSetComplete) onSetComplete(ex, set);
        renderTotals(ex);
      },
    });
    const weightInput = numberInput({
      value: kgToDisplay(set.weightKg),
      step: isImperial() ? 1 : 0.5,
      label: `Set ${index + 1} weight in ${weightUnit()}`,
      onInput: (v) => { set.weightKg = v == null ? null : displayToKg(v); changed(); renderTotals(ex); },
    });
    const repsInput = numberInput({
      value: set.reps,
      step: 1,
      label: `Set ${index + 1} ${unit}`,
      onInput: (v) => { set.reps = v; changed(); renderTotals(ex); },
    });
    const usePrevious = prevSet && h('button', {
      type: 'button',
      class: 'wk-set-prev',
      title: 'Use previous values',
      onclick: () => {
        set.reps = prevSet.reps;
        set.weightKg = prevSet.weightKg;
        weightInput.value = kgToDisplay(set.weightKg) ?? '';
        repsInput.value = set.reps ?? '';
        changed();
        renderTotals(ex);
      },
    }, formatSet(prevSet, ex.name));
    mount(row,
      h('span.wk-set-num', String(index + 1)),
      h('span.wk-set-prev-cell', usePrevious || h('span.faint', '—')),
      weightInput,
      repsInput,
      h('label.wk-set-check', doneBox, h('span.visually-hidden', 'Done')),
      h('span.wk-set-actions',
        iconButton('copy', `Duplicate set ${index + 1}`, () => duplicateSet(ex, index), { size: 16 }),
        iconButton('x', `Remove set ${index + 1}`, () => removeSet(ex, index), { size: 16, className: 'is-danger' })));
    return row;
  }

  const totalsEls = new Map();

  function renderTotals(ex) {
    const target = totalsEls.get(ex);
    if (!target) return;
    const t = exerciseTotals(ex);
    const parts = [`${t.sets}/${ex.sets.length} sets`];
    if (t.volume) parts.push(`${formatVolume(t.volume)} volume`);
    if (t.best1RM) parts.push(`est. 1RM ${formatWeight(t.best1RM)}`);
    target.textContent = parts.join(' · ');
  }

  function exerciseCard(ex, index) {
    const lib = findExercise(ex.name);
    const prev = previousFor(ex.name);
    const unit = measureLabel(ex.name);
    const totals = h('span.wk-ex-totals');
    totalsEls.set(ex, totals);
    const card = h('div.wk-ex-card',
      h('div.wk-ex-head',
        h('span.wk-ex-index', String(index + 1)),
        h('div.wk-ex-title',
          onShowExercise
            ? h('button.wk-ex-name', { type: 'button', onclick: () => onShowExercise(ex.name) }, ex.name)
            : h('span.wk-ex-name', ex.name),
          h('div.cluster.wk-ex-tags',
            badge(lib ? MUSCLES[lib.muscle] : 'Custom', lib ? 'accent' : 'neutral'),
            totals)),
        moreMenu([
          { label: 'Move up', icon: 'arrowUp', onClick: () => moveExercise(index, -1) },
          { label: 'Move down', icon: 'arrowDown', onClick: () => moveExercise(index, 1) },
          { label: 'Add set', icon: 'plus', onClick: () => addSet(ex) },
          { label: 'Remove exercise', icon: 'trash', danger: true, onClick: () => removeExercise(index) },
        ], `Actions for ${ex.name}`)),
      h('div.wk-set-table', { role: 'group', 'aria-label': `${ex.name} sets` },
        h('div.wk-set-row.wk-set-header',
          h('span', 'Set'),
          h('span', 'Previous'),
          h('span', weightUnit()),
          h('span', unit),
          h('span', icon('check', { size: 14 })),
          h('span.visually-hidden', 'Actions')),
        ex.sets.map((set, i) => setRow(ex, set, i, prev))),
      h('div.wk-ex-foot',
        button('Add set', { variant: 'ghost', size: 'sm', icon: 'plus', onClick: () => addSet(ex) })));
    renderTotals(ex);
    return card;
  }

  function render() {
    totalsEls.clear();
    mount(el,
      state.length
        ? state.map(exerciseCard)
        : h('div.wk-builder-empty', icon('dumbbell', { size: 22 }), h('span', 'No exercises yet. Add some from the library.')),
      h('div.wk-builder-actions',
        button('Add exercises', {
          variant: 'soft',
          icon: 'plus',
          onClick: () => openExercisePicker({ onPick: addExercises }),
        })));
  }

  render();

  return {
    el,
    getExercises: () => state,
    setExercises(next) {
      state = cloneExercises(next, { live });
      render();
      changed();
    },
    addExercises,
  };
}

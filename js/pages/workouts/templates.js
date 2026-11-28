// Workout routines: built-in starter templates plus templates the user saves
// from their own workouts (kept in settings so they travel with backups).

import { h, mount } from '../../core/dom.js';
import { button, badge, card, emptyState, field, input, textarea, select, toast, confirmDialog, moreMenu, segmented } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { list, setting, updateSettings, uid } from '../../core/store.js';
import { relativeDay, formatDuration } from '../../core/dates.js';
import { WORKOUT_TEMPLATES } from '../../data/workout-templates.js';
import { MUSCLES, DIFFICULTIES, findExercise } from '../../data/exercises.js';
import { WORKOUT_TYPES, SETTINGS_TEMPLATES, typeInfo } from './constants.js';
import { newExerciseEntry, cleanExercises } from './builder.js';
import { measureLabel, formatWeight } from './calc.js';
import { pageModal, pageFormModal } from './shared.js';

/* ---------------------------------------------------------------- Storage */

export function getUserTemplates() {
  const saved = setting(SETTINGS_TEMPLATES);
  return Array.isArray(saved) ? saved : [];
}

function setUserTemplates(items) {
  updateSettings({ [SETTINGS_TEMPLATES]: items });
}

export function allTemplates() {
  return [...getUserTemplates().map((t) => ({ ...t, custom: true })), ...WORKOUT_TEMPLATES];
}

export function findAnyTemplate(id) {
  return allTemplates().find((t) => t.id === id) || null;
}

export function saveUserTemplate({ name, description = '', type = 'strength', exercises = [] }) {
  const tpl = {
    id: uid('utpl-'),
    name: name.trim(),
    description: description.trim(),
    type,
    exercises: cleanExercises(exercises).map((ex) => ({
      name: ex.name,
      sets: ex.sets.map((st) => ({ reps: st.reps, weightKg: st.weightKg })),
    })),
    createdAt: new Date().toISOString(),
  };
  setUserTemplates([tpl, ...getUserTemplates()]);
  return tpl;
}

export function updateUserTemplate(id, patch) {
  setUserTemplates(getUserTemplates().map((t) => (t.id === id ? { ...t, ...patch } : t)));
}

export function deleteUserTemplate(id) {
  setUserTemplates(getUserTemplates().filter((t) => t.id !== id));
}

/* ---------------------------------------------------------------- Conversion */

const setCount = (ex) => (Array.isArray(ex.sets) ? ex.sets.length : Number(ex.sets) || 0);

/** Exercises ready for the builder. `done` sets the initial done flag. */
export function templateToExercises(tpl, { done = true } = {}) {
  return (tpl.exercises || []).map((ex) => {
    if (Array.isArray(ex.sets)) {
      return { name: ex.name, sets: ex.sets.map((st) => ({ reps: st.reps, weightKg: st.weightKg ?? null, done })) };
    }
    return newExerciseEntry(ex.name, { sets: ex.sets, reps: ex.reps, done });
  });
}

/** Estimated duration: template value, or sets × (work + rest). */
export function templateMinutes(tpl) {
  if (tpl.estMinutes) return tpl.estMinutes;
  const sets = (tpl.exercises || []).reduce((a, ex) => a + setCount(ex), 0);
  return Math.max(10, Math.round((sets * 150) / 60));
}

export function templateFocus(tpl) {
  if (tpl.focus && tpl.focus.length) return tpl.focus;
  const seen = [];
  for (const ex of tpl.exercises || []) {
    const lib = findExercise(ex.name);
    if (lib && !seen.includes(lib.muscle)) seen.push(lib.muscle);
  }
  return seen.slice(0, 4);
}

/** Broad grouping used by the routines filter: 'strength' | 'cardio' | 'mobility'. */
export function templateGroup(tpl) {
  if (tpl.type === 'strength') return 'strength';
  if (tpl.type === 'yoga') return 'mobility';
  const cats = (tpl.exercises || []).map((ex) => findExercise(ex.name)?.category).filter(Boolean);
  if (cats.length && cats.every((c) => c === 'mobility')) return 'mobility';
  if (cats.length && cats.filter((c) => c === 'strength').length > cats.length / 2) return 'strength';
  return 'cardio';
}

export function templateUsage(id) {
  const used = list('workouts', (w) => w.templateId === id).sort((a, b) => (a.date < b.date ? 1 : -1));
  return { count: used.length, last: used[0] ? used[0].date : null };
}

/* ---------------------------------------------------------------- Dialogs */

/** Ask for a name and save a workout (or builder state) as a reusable template. */
export function openSaveTemplateDialog({ title = '', type = 'strength', exercises = [] }, { onSaved } = {}) {
  const usable = cleanExercises(exercises);
  if (!usable.length) {
    toast('Add at least one exercise with a set before saving a routine', { tone: 'info' });
    return null;
  }
  return pageFormModal({
    title: 'Save as routine',
    submitLabel: 'Save routine',
    fields: [
      field('Name', input('name', { value: title, required: true, maxlength: 60, placeholder: 'e.g. Monday upper body' })),
      field('Type', select('type', WORKOUT_TYPES.map((t) => ({ value: t.value, label: t.label })), type)),
      field('Description', textarea('description', { rows: 2, maxlength: 200, placeholder: 'Optional notes about this routine' })),
      h('p.muted.text-sm', `${usable.length} exercise${usable.length === 1 ? '' : 's'} and their sets will be saved.`),
    ],
    onSubmit(values) {
      if (!values.name.trim()) return 'Please give the routine a name.';
      const tpl = saveUserTemplate({ name: values.name, description: values.description, type: values.type, exercises: usable });
      toast(`Saved routine "${tpl.name}"`, { tone: 'success' });
      if (onSaved) onSaved(tpl);
      return true;
    },
  });
}

function renameTemplate(tpl) {
  pageFormModal({
    title: 'Edit routine',
    fields: [
      field('Name', input('name', { value: tpl.name, required: true, maxlength: 60 })),
      field('Description', textarea('description', { value: tpl.description || '', rows: 2, maxlength: 200 })),
    ],
    onSubmit(values) {
      if (!values.name.trim()) return 'Please give the routine a name.';
      updateUserTemplate(tpl.id, { name: values.name.trim(), description: values.description.trim() });
      return true;
    },
  });
}

function templateExerciseLine(ex) {
  const unit = measureLabel(ex.name);
  if (Array.isArray(ex.sets)) {
    const top = ex.sets.reduce((m, st) => Math.max(m, Number(st.weightKg) || 0), 0);
    return `${ex.sets.length} sets${top ? ` · up to ${formatWeight(top)}` : ''}`;
  }
  return `${ex.sets} × ${ex.reps}${unit === 'reps' ? '' : ` ${unit}`}${ex.restSec ? ` · rest ${ex.restSec}s` : ''}`;
}

/** Read-only preview with start/log buttons. */
export function openTemplatePreview(tpl, { onStart, onLog, onShowExercise } = {}) {
  const t = typeInfo(tpl.type);
  const body = h('div.stack',
    tpl.description && h('p.muted', tpl.description),
    h('div.cluster',
      badge(t.label, 'accent'),
      tpl.level && badge(DIFFICULTIES[tpl.level] || tpl.level, 'neutral'),
      badge(`~${formatDuration(templateMinutes(tpl))}`, 'neutral'),
      templateFocus(tpl).map((m) => badge(MUSCLES[m] || m, 'info'))),
    tpl.exercises && tpl.exercises.length
      ? h('ol.wk-tpl-list', tpl.exercises.map((ex) => h('li',
        onShowExercise && findExercise(ex.name)
          ? h('button.wk-link', { type: 'button', onclick: () => onShowExercise(ex.name) }, ex.name)
          : h('strong', ex.name),
        h('span.muted', templateExerciseLine(ex)))))
      : null,
    tpl.plan && tpl.plan.length ? h('div',
      h('h4.wk-subhead', 'Plan'),
      h('ol.wk-plan-list', tpl.plan.map((step) => h('li', step)))) : null);
  const m = pageModal({
    title: tpl.name,
    size: 'md',
    body,
    actions: [
      button('Log as done', { variant: 'ghost', icon: 'edit', onClick: () => { m.close(); onLog(tpl); } }),
      button('Start now', { variant: 'primary', icon: 'play', onClick: () => { m.close(); onStart(tpl); } }),
    ],
  });
  return m;
}

/* ---------------------------------------------------------------- Tab */

function templateCard(tpl, handlers) {
  const t = typeInfo(tpl.type);
  const usage = templateUsage(tpl.id);
  const exerciseCount = (tpl.exercises || []).length;
  const actions = tpl.custom
    ? moreMenu([
      { label: 'Edit name', icon: 'edit', onClick: () => renameTemplate(tpl) },
      {
        label: 'Delete routine',
        icon: 'trash',
        danger: true,
        onClick: async () => {
          const ok = await confirmDialog({ title: 'Delete routine?', message: `"${tpl.name}" will be removed. Logged workouts are kept.`, confirmLabel: 'Delete', danger: true });
          if (ok) {
            deleteUserTemplate(tpl.id);
            toast('Routine deleted');
          }
        },
      },
    ], `Actions for ${tpl.name}`)
    : null;
  return h('article.wk-tpl-card', { style: { '--wk-type-color': t.color } },
    h('div.wk-tpl-top',
      h('span.wk-type-icon', icon(t.icon, { size: 18 })),
      h('div.wk-tpl-heading',
        h('button.wk-tpl-name', { type: 'button', onclick: () => openTemplatePreview(tpl, handlers) }, tpl.name),
        h('div.wk-tpl-meta',
          `${t.label} · ~${formatDuration(templateMinutes(tpl))}`,
          exerciseCount ? ` · ${exerciseCount} exercises` : '',
          tpl.level ? ` · ${DIFFICULTIES[tpl.level] || tpl.level}` : '')),
      actions),
    tpl.description && h('p.wk-tpl-desc', tpl.description),
    h('div.cluster.wk-tpl-focus', templateFocus(tpl).map((m) => badge(MUSCLES[m] || m, 'neutral'))),
    h('div.wk-tpl-foot',
      h('span.faint.text-sm', usage.count ? `Done ${usage.count}× · last ${relativeDay(usage.last)}` : 'Not done yet'),
      h('div.cluster',
        button('Preview', { variant: 'ghost', size: 'sm', onClick: () => openTemplatePreview(tpl, handlers) }),
        button('Start', { variant: 'primary', size: 'sm', icon: 'play', onClick: () => handlers.onStart(tpl) }))));
}

/**
 * Render the routines tab. handlers = { onStart(tpl), onLog(tpl), onShowExercise(name) }.
 * viewState.templateFilter: 'all' | 'mine' | workout type.
 */
export function renderTemplatesTab(container, viewState, handlers) {
  const mine = getUserTemplates().map((t) => ({ ...t, custom: true }));
  const filter = viewState.templateFilter || 'all';
  const matches = (tpl) => filter === 'all' || (filter === 'mine' ? tpl.custom : templateGroup(tpl) === filter);
  const builtIns = WORKOUT_TEMPLATES.filter(matches);
  const custom = mine.filter(matches);

  const filterBar = segmented([
    { value: 'all', label: 'All' },
    { value: 'mine', label: `Mine (${mine.length})` },
    { value: 'strength', label: 'Strength' },
    { value: 'cardio', label: 'Cardio' },
    { value: 'mobility', label: 'Mobility' },
  ], filter, (v) => { viewState.templateFilter = v; renderTemplatesTab(container, viewState, handlers); });

  mount(container,
    h('div.wk-toolbar', filterBar),
    filter !== 'mine' || custom.length ? null : card({},
      emptyState({
        icon: 'copy',
        title: 'No saved routines yet',
        text: 'Open any logged workout or finish a live session and choose "Save as routine" to reuse it here.',
      })),
    custom.length ? h('section.wk-section',
      h('h3.section-title', 'My routines'),
      h('div.wk-tpl-grid', custom.map((tpl) => templateCard(tpl, handlers)))) : null,
    filter !== 'mine' && builtIns.length ? h('section.wk-section',
      h('h3.section-title', 'Starter routines'),
      h('div.wk-tpl-grid', builtIns.map((tpl) => templateCard(tpl, handlers)))) : null,
    filter !== 'mine' && !builtIns.length && !custom.length ? card({}, emptyState({ icon: 'search', title: 'No routines in this category' })) : null);
}

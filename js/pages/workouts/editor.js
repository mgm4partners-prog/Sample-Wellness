// Create / edit workout modal with calorie estimate and strength builder.

import { h, mount, formData } from '../../core/dom.js';
import { button, field, input, textarea, row, ratingInput, toast, confirmDialog } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { list, add, update, remove } from '../../core/store.js';
import { today, toTime } from '../../core/dates.js';
import { round } from '../../core/stats.js';
import { kmToDisplay, displayToKm, distanceUnit, fmtWeight } from '../../core/units.js';
import { WORKOUT_TYPES, INTENSITY_LABELS, typeInfo } from './constants.js';
import { estimateCalories, metFor, latestWeightKg, weightForEstimates, suggestTitle, detectNewRecords, describeRecord, formatPace } from './calc.js';
import { createBuilder, cleanExercises } from './builder.js';
import { openSaveTemplateDialog } from './templates.js';
import { pageModal } from './shared.js';

/** Persist a workout and celebrate any new personal records. Returns the saved record. */
export function saveWorkout(record, existingId) {
  const saved = existingId ? update('workouts', existingId, record) : add('workouts', record);
  const records = detectNewRecords(saved, list('workouts'));
  if (records.length) {
    toast(records.length === 1 ? `New record! ${describeRecord(records[0])}` : `${records.length} new personal records: ${records.map((r) => r.name).join(', ')}`, { tone: 'celebrate', duration: 5000 });
  } else {
    toast(existingId ? 'Workout updated' : 'Workout logged', { tone: 'success' });
  }
  return saved;
}

/** Delete with confirmation and an undo action. Resolves true when removed. */
export async function deleteWorkout(workout) {
  const ok = await confirmDialog({
    title: 'Delete workout?',
    message: `"${workout.title || typeInfo(workout.type).label}" on ${workout.date} will be removed.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return false;
  remove('workouts', workout.id);
  const { id, createdAt, updatedAt, ...rest } = workout;
  toast('Workout deleted', { action: { label: 'Undo', onClick: () => add('workouts', { ...rest, createdAt }) } });
  return true;
}

function typePicker(selected, onChange) {
  return h('div.wk-type-picker', { role: 'radiogroup', 'aria-label': 'Workout type' },
    WORKOUT_TYPES.map((t) => {
      const id = `wk-type-${t.value}-${Math.random().toString(36).slice(2, 6)}`;
      return [
        h('input', { type: 'radio', name: 'type', id, value: t.value, checked: t.value === selected, onchange: () => onChange(t.value) }),
        h('label', { for: id, style: { '--wk-type-color': t.color } }, icon(t.icon, { size: 18 }), h('span', t.label)),
      ];
    }));
}

/**
 * Open the editor.
 *   workout: existing record to edit (has id) or a draft to prefill.
 *   options: { heading, submitLabel, onSaved(record), onShowExercise(name), onCancel }
 */
export function openWorkoutEditor(workout = {}, { heading, submitLabel, onSaved, onShowExercise, onCancel } = {}) {
  const isEdit = !!workout.id;
  const draft = {
    type: workout.type || 'strength',
    date: workout.date || today(),
    time: workout.time || toTime(),
    durationMin: workout.durationMin ?? null,
    intensity: workout.intensity ?? 3,
    distanceKm: workout.distanceKm ?? null,
    calories: workout.calories ?? null,
    title: workout.title || '',
    note: workout.note || '',
    templateId: workout.templateId || null,
    exercises: workout.exercises || [],
  };
  let caloriesManual = isEdit && draft.calories != null;
  let saved = false;

  const builder = createBuilder({
    exercises: draft.exercises,
    mode: 'edit',
    date: draft.date,
    excludeId: workout.id,
    onShowExercise,
    onChange: () => updateTitlePlaceholder(),
  });

  /* ----- Controls ----- */
  const titleInput = input('title', { value: draft.title, maxlength: 80 });
  const durationInput = input('durationMin', { type: 'number', value: draft.durationMin, min: 1, max: 1440, step: 1, required: true, placeholder: 'e.g. 45' });
  const distanceInput = input('distance', { type: 'number', value: kmToDisplay(draft.distanceKm), min: 0, step: 0.01, placeholder: '0.0' });
  const caloriesInput = input('calories', { type: 'number', value: draft.calories, min: 0, max: 10000, step: 1, placeholder: 'kcal' });
  const estimateHint = h('small.field-hint.wk-estimate-hint');
  const paceHint = h('small.field-hint');
  const distanceField = field(`Distance (${distanceUnit()})`, distanceInput);
  distanceField.append(paceHint);
  const builderSection = h('section.wk-editor-builder');
  let builderOpen = typeInfo(draft.type).builder || draft.exercises.length > 0;

  const form = h('form.form.wk-editor', { novalidate: false });

  function currentValues() {
    const v = formData(form);
    return {
      type: v.type || draft.type,
      durationMin: Number(v.durationMin) || 0,
      intensity: Number(v.intensity) || 3,
      distanceKm: typeInfo(v.type || draft.type).distance ? displayToKm(v.distance) : null,
      time: v.time,
    };
  }

  function updateEstimate() {
    const vals = currentValues();
    const kg = weightForEstimates();
    const kcal = estimateCalories(vals, kg);
    const met = metFor(vals);
    const weightNote = latestWeightKg() ? `your latest weight ${fmtWeight(kg)}` : `a default ${fmtWeight(kg)} (log your weight on the Body page for accuracy)`;
    estimateHint.textContent = vals.durationMin
      ? `Estimated ${kcal} kcal · MET ${met} using ${weightNote}.`
      : 'Enter a duration to estimate calories.';
    if (!caloriesManual) caloriesInput.value = vals.durationMin ? kcal : '';
    const pace = typeInfo(vals.type).distance ? formatPace(vals.durationMin, vals.distanceKm) : null;
    paceHint.textContent = pace ? `Pace ${pace}` : '';
  }

  function updateTitlePlaceholder() {
    const vals = currentValues();
    titleInput.placeholder = suggestTitle(vals.type, builder.getExercises(), vals.time);
  }

  function renderBuilderSection() {
    if (builderOpen) {
      mount(builderSection, h('div.between.wk-editor-builder-head', h('h3.wk-subhead', 'Exercises'), h('span.faint.text-sm', 'Tick sets you completed')), builder.el);
    } else {
      mount(builderSection, button('Add exercises to this workout', {
        variant: 'ghost', icon: 'plus', onClick: () => { builderOpen = true; renderBuilderSection(); },
      }));
    }
  }

  function onTypeChange(type) {
    const info = typeInfo(type);
    distanceField.hidden = !info.distance;
    if (info.builder && !builderOpen) builderOpen = true;
    renderBuilderSection();
    updateEstimate();
    updateTitlePlaceholder();
  }

  caloriesInput.addEventListener('input', () => { caloriesManual = caloriesInput.value !== ''; });

  const estimateBtn = button('Use estimate', {
    variant: 'ghost', size: 'sm', icon: 'refresh',
    onClick: () => { caloriesManual = false; updateEstimate(); },
  });

  const error = h('p.form-error', { hidden: true });

  mount(form,
    field('Type', typePicker(draft.type, onTypeChange)),
    field('Title', titleInput, { hint: 'Leave blank to use the suggested title.' }),
    row(
      field('Date', input('date', { type: 'date', value: draft.date, required: true, max: today() })),
      field('Start time', input('time', { type: 'time', value: draft.time }))),
    row(
      field('Duration (min)', durationInput),
      distanceField),
    field('Intensity', ratingInput('intensity', draft.intensity, { labels: INTENSITY_LABELS, symbols: ['1', '2', '3', '4', '5'] })),
    h('div.field',
      h('div.between', h('label.field-label', { for: 'wk-calories' }, 'Calories (kcal)'), estimateBtn),
      Object.assign(caloriesInput, { id: 'wk-calories' }),
      estimateHint),
    builderSection,
    field('Notes', textarea('note', { value: draft.note, rows: 3, maxlength: 1000, placeholder: 'How did it feel? Anything to remember next time?' })),
    error,
    h('button', { type: 'submit', hidden: true, tabindex: '-1', 'aria-hidden': 'true' }));

  form.addEventListener('input', (e) => {
    if (e.target === caloriesInput || e.target.closest('.wk-builder')) return;
    updateEstimate();
    updateTitlePlaceholder();
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'intensity' || e.target.name === 'date') updateEstimate();
  });

  function buildRecord() {
    const v = formData(form);
    const type = v.type || draft.type;
    const info = typeInfo(type);
    const exercises = builderOpen ? cleanExercises(builder.getExercises()) : [];
    return {
      date: v.date,
      time: v.time || '',
      type,
      title: (v.title || '').trim() || suggestTitle(type, exercises, v.time),
      durationMin: Math.round(Number(v.durationMin) || 0),
      calories: v.calories === '' || v.calories == null ? null : Math.round(Number(v.calories)),
      distanceKm: info.distance && v.distance !== '' && v.distance != null ? round(displayToKm(v.distance), 3) : null,
      intensity: Number(v.intensity) || 3,
      exercises,
      note: (v.note || '').trim(),
      templateId: draft.templateId,
    };
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const record = buildRecord();
    if (!record.durationMin) {
      error.textContent = 'Please enter how long the workout lasted.';
      error.hidden = false;
      return;
    }
    saved = true;
    const result = saveWorkout(record, isEdit ? workout.id : null);
    m.close();
    if (onSaved) onSaved(result);
  });

  const actions = [
    isEdit && button('', {
      variant: 'ghost', icon: 'trash', attrs: { 'aria-label': 'Delete workout' },
      onClick: async () => {
        if (await deleteWorkout(workout)) {
          saved = true;
          m.close();
        }
      },
    }),
    button('Save as routine', {
      variant: 'ghost', icon: 'copy',
      onClick: () => {
        const rec = buildRecord();
        openSaveTemplateDialog({ title: rec.title, type: rec.type, exercises: builder.getExercises() });
      },
    }),
    h('span.spacer'),
    button('Cancel', { variant: 'ghost', onClick: () => m.close() }),
    button(submitLabel || (isEdit ? 'Save changes' : 'Log workout'), { variant: 'primary', icon: 'check', onClick: () => form.requestSubmit() }),
  ].filter(Boolean);

  const m = pageModal({
    title: heading || (isEdit ? 'Edit workout' : 'Log workout'),
    size: 'lg',
    body: form,
    actions,
    onClose: () => { if (!saved && onCancel) onCancel(); },
  });

  distanceField.hidden = !typeInfo(draft.type).distance;
  renderBuilderSection();
  updateEstimate();
  updateTitlePlaceholder();
  return m;
}

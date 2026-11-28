// Read-only workout detail modal with quick actions.

import { h } from '../../core/dom.js';
import { button, badge, moreMenu } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { list, get } from '../../core/store.js';
import { formatDay, formatTime, formatDuration, today, toTime } from '../../core/dates.js';
import { fmtDistance } from '../../core/units.js';
import { findExercise, MUSCLES } from '../../data/exercises.js';
import { typeInfo, INTENSITY_LABELS } from './constants.js';
import {
  exerciseTotals, workoutVolume, workoutSetCount, formatSet, formatVolume, formatWeight,
  isCounted, detectNewRecords, describeRecord, formatPace,
} from './calc.js';
import { openSaveTemplateDialog, findAnyTemplate } from './templates.js';
import { openWorkoutEditor, deleteWorkout } from './editor.js';
import { pageModal } from './shared.js';

function statCell(label, value) {
  return h('div.wk-detail-stat', h('span.wk-detail-stat-label', label), h('strong', value));
}

function exerciseBlock(ex, onShowExercise) {
  const lib = findExercise(ex.name);
  const totals = exerciseTotals(ex);
  const summary = [`${totals.sets} sets`];
  if (totals.volume) summary.push(`${formatVolume(totals.volume)}`);
  if (totals.best1RM) summary.push(`est. 1RM ${formatWeight(totals.best1RM)}`);
  return h('li.wk-detail-ex',
    h('div.between',
      h('div',
        onShowExercise
          ? h('button.wk-link', { type: 'button', onclick: () => onShowExercise(ex.name) }, ex.name)
          : h('strong', ex.name),
        h('div.faint.text-sm', lib ? MUSCLES[lib.muscle] : 'Custom exercise')),
      h('span.muted.text-sm.nowrap', summary.join(' · '))),
    h('div.wk-set-chips', (ex.sets || []).map((st, i) => h('span', {
      class: ['wk-set-chip', !isCounted(st) && 'is-skipped'],
      title: isCounted(st) ? `Set ${i + 1}` : `Set ${i + 1} (not completed)`,
    }, formatSet(st, ex.name)))));
}

/**
 * Show a workout. handlers = { onStartLive(workout), onShowExercise(name) }.
 */
export function openWorkoutDetail(workout, { onStartLive, onShowExercise } = {}) {
  const t = typeInfo(workout.type);
  const tpl = workout.templateId ? findAnyTemplate(workout.templateId) : null;
  const earlier = list('workouts');
  const records = detectNewRecords(workout, earlier);
  const volume = workoutVolume(workout);
  const sets = workoutSetCount(workout);
  const pace = t.distance ? formatPace(workout.durationMin, workout.distanceKm) : null;

  const stats = [
    statCell('Duration', formatDuration(workout.durationMin)),
    statCell('Calories', workout.calories != null ? `${workout.calories} kcal` : '—'),
    statCell('Intensity', workout.intensity ? `${workout.intensity}/5 · ${INTENSITY_LABELS[workout.intensity - 1]}` : '—'),
    workout.distanceKm ? statCell('Distance', fmtDistance(workout.distanceKm)) : null,
    pace ? statCell('Pace', pace) : null,
    sets ? statCell('Sets', String(sets)) : null,
    volume ? statCell('Volume', formatVolume(volume)) : null,
  ];

  const body = h('div.stack-lg.wk-detail',
    h('div.wk-detail-head', { style: { '--wk-type-color': t.color } },
      h('span.wk-type-icon.is-lg', icon(t.icon, { size: 22 })),
      h('div',
        h('div.wk-detail-when', `${formatDay(workout.date, { year: true })}${workout.time ? ` · ${formatTime(workout.time)}` : ''}`),
        h('div.cluster', badge(t.label, 'accent'), tpl && badge(`Routine: ${tpl.name}`, 'neutral')))),
    h('div.wk-detail-stats', stats),
    records.length ? h('div.callout.is-success', icon('trophy', { size: 18 }),
      h('div', h('strong', records.length === 1 ? 'Personal record' : `${records.length} personal records`),
        h('ul.wk-pr-list', records.map((r) => h('li', describeRecord(r)))))) : null,
    workout.exercises && workout.exercises.length
      ? h('section', h('h3.wk-subhead', 'Exercises'), h('ol.wk-detail-list', workout.exercises.map((ex) => exerciseBlock(ex, onShowExercise))))
      : null,
    workout.note ? h('section', h('h3.wk-subhead', 'Notes'), h('p.wk-note', workout.note)) : null);

  const latest = () => get('workouts', workout.id) || workout;

  const m = pageModal({
    title: workout.title || t.label,
    size: 'lg',
    body,
    actions: [
      moreMenu([
        { label: 'Log again today', icon: 'refresh', onClick: () => { m.close(); repeatToday(latest(), onShowExercise); } },
        { label: 'Save as routine', icon: 'copy', onClick: () => openSaveTemplateDialog(latest()) },
        { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await deleteWorkout(latest())) m.close(); } },
      ], 'More workout actions'),
      h('span.spacer'),
      onStartLive && workout.exercises && workout.exercises.length
        ? button('Repeat live', { variant: 'ghost', icon: 'play', onClick: () => { m.close(); onStartLive(latest()); } })
        : null,
      button('Edit', { variant: 'primary', icon: 'edit', onClick: () => { m.close(); openWorkoutEditor(latest(), { onShowExercise }); } }),
    ].filter(Boolean),
  });
  return m;
}

/** Open the editor prefilled with a copy of `workout` dated today. */
export function repeatToday(workout, onShowExercise) {
  const { id, createdAt, updatedAt, date, time, ...rest } = workout;
  openWorkoutEditor({ ...rest, date: today(), time: toTime() }, { heading: 'Log again', onShowExercise });
}

// Quick actions used by the Today page: logging water, habits, doses, moods,
// and the widget customisation dialog.

import { h } from '../../core/dom.js';
import { add, update, remove, updateSettings } from '../../core/store.js';
import { today, toTime } from '../../core/dates.js';
import { icon } from '../../core/icons.js';
import {
  toast, formModal, modal, button, iconButton, field, ratingInput, slider, chipChoices, textarea, checkbox,
} from '../../core/ui.js';
import { fmtVolume } from '../../core/units.js';
import { habitProgress } from '../insights/metrics.js';
import { WIDGETS, resolveWidgetOrder } from './widgets.js';

/** Time to stamp on a new record: now for today, midday for other days. */
export function stampTime(day) {
  return day === today() ? toTime() : '12:00';
}

/* ---------------------------------------------------------------- Water */

export function logWater(day, ml = 250, drink = 'water') {
  const rec = add('water', { date: day, time: stampTime(day), ml, drink });
  toast(`Logged ${fmtVolume(ml)} of ${drink}`, {
    tone: 'success',
    action: { label: 'Undo', onClick: () => remove('water', rec.id) },
  });
  return rec;
}

/* ---------------------------------------------------------------- Habits */

/** Toggle a check habit, or add one to a count habit. */
export function bumpHabit(ds, habit, day) {
  const { done, logs, count } = habitProgress(ds, habit, day);
  if (habit.kind !== 'count') {
    if (done) {
      logs.forEach((l) => remove('habitLogs', l.id));
      toast(`${habit.name} unchecked`);
    } else {
      add('habitLogs', { habitId: habit.id, date: day, count: 1, note: '' });
      toast(`${habit.name} done`, { tone: 'success' });
    }
    return;
  }
  const next = count + 1;
  if (logs.length) update('habitLogs', logs[0].id, { count: (Number(logs[0].count) || 0) + 1 });
  else add('habitLogs', { habitId: habit.id, date: day, count: 1, note: '' });
  const target = Math.max(1, Number(habit.target) || 1);
  if (next === target) toast(`${habit.name}: target reached`, { tone: 'celebrate' });
}

/** Remove one unit from a count habit. */
export function decrementHabit(ds, habit, day) {
  const { logs } = habitProgress(ds, habit, day);
  const last = logs[logs.length - 1];
  if (!last) return;
  const c = Number(last.count) || 1;
  if (c <= 1) remove('habitLogs', last.id);
  else update('habitLogs', last.id, { count: c - 1 });
}

/* ---------------------------------------------------------------- Medications */

export function setDoseStatus(dose, day, status) {
  if (dose.log && dose.log.status === status) {
    remove('medLogs', dose.log.id);
    return;
  }
  const patch = { medId: dose.med.id, date: day, time: dose.time, takenAt: status === 'taken' ? stampTime(day) : null, status };
  if (dose.log) update('medLogs', dose.log.id, patch);
  else add('medLogs', patch);
  if (status === 'taken') {
    toast(`${dose.med.name} marked as taken`, { tone: 'success' });
    if (typeof dose.med.stock === 'number' && dose.med.stock > 0) update('meds', dose.med.id, { stock: dose.med.stock - 1 });
  }
}

/* ---------------------------------------------------------------- Mood check-in */

export const MOOD_LABELS = ['Awful', 'Low', 'Okay', 'Good', 'Great'];
export const MOOD_SYMBOLS = ['\u{1F61E}', '\u{1F615}', '\u{1F610}', '\u{1F642}', '\u{1F604}'];
const EMOTIONS = ['Calm', 'Happy', 'Grateful', 'Excited', 'Tired', 'Anxious', 'Sad', 'Irritated', 'Focused', 'Lonely', 'Hopeful', 'Overwhelmed'];
const FACTORS = ['Sleep', 'Work', 'Exercise', 'Food', 'Family', 'Friends', 'Weather', 'Health', 'Money', 'Hobbies'];

/** Open the quick mood check-in dialog; saves into `moods` for `day`. */
export function openMoodCheckin(day, preset = {}) {
  const levelLabel = (v) => ['Very low', 'Low', 'Medium', 'High', 'Very high'][v - 1] || String(v);
  formModal({
    title: 'Quick mood check-in',
    submitLabel: 'Save check-in',
    fields: [
      field('How are you feeling?', ratingInput('score', preset.score, { labels: MOOD_LABELS, symbols: MOOD_SYMBOLS })),
      h('div.form-row',
        field('Energy', slider('energy', { value: preset.energy ?? 3, min: 1, max: 5, format: levelLabel })),
        field('Stress', slider('stress', { value: preset.stress ?? 2, min: 1, max: 5, format: levelLabel }))),
      field('Emotions', chipChoices('emotions', EMOTIONS, preset.emotions || []), { hint: 'Pick any that fit.' }),
      field('What is affecting you?', chipChoices('factors', FACTORS, preset.factors || [])),
      field('Note', textarea('note', { rows: 3, placeholder: 'Anything worth remembering…', maxlength: 500 })),
    ],
    onSubmit: (v) => {
      const score = Number(v.score);
      if (!score) return 'Choose how you are feeling to save the check-in.';
      add('moods', {
        date: day,
        time: stampTime(day),
        score,
        energy: Number(v.energy) || null,
        stress: Number(v.stress) || null,
        emotions: v.emotions || [],
        factors: v.factors || [],
        note: (v.note || '').trim(),
      });
      toast(`Mood saved: ${MOOD_LABELS[score - 1]}`, { tone: 'success' });
      return true;
    },
  });
}

/* ---------------------------------------------------------------- Custom water amount */

export function openWaterDialog(day, { unitLabel, toMl, presets }) {
  formModal({
    title: 'Log a drink',
    size: 'sm',
    submitLabel: 'Add drink',
    fields: [
      field(`Amount (${unitLabel})`, h('input.input', { name: 'amount', type: 'number', min: 1, max: 5000, step: 'any', required: true, autofocus: true, value: presets[0] })),
      h('div.cluster.dash-preset-row', presets.map((p) => button(`${p} ${unitLabel}`, {
        size: 'sm', variant: 'soft',
        onClick: (e) => { e.currentTarget.closest('form').elements.amount.value = p; },
      }))),
      field('Drink', h('select.input', { name: 'drink' },
        ['water', 'tea', 'coffee', 'juice', 'milk', 'other'].map((d) => h('option', { value: d }, d[0].toUpperCase() + d.slice(1))))),
    ],
    onSubmit: (v) => {
      const ml = Math.round(toMl(v.amount));
      if (!ml || ml <= 0) return 'Enter an amount greater than zero.';
      if (ml > 5000) return 'That is more than 5 litres in one go. Please split it up.';
      logWater(day, ml, v.drink || 'water');
      return true;
    },
  });
}

/* ---------------------------------------------------------------- Widget customisation */

/**
 * Show/hide and reorder dashboard widgets. The order of visible widgets is saved
 * to settings.dashboardWidgets; hidden widgets are simply left out.
 */
export function openCustomizeWidgets(settings) {
  const visible = new Set(resolveWidgetOrder(settings));
  const order = [...resolveWidgetOrder(settings), ...WIDGETS.map((w) => w.id).filter((id) => !visible.has(id))];
  const listEl = h('ol.dash-customize-list', { 'aria-label': 'Widgets' });

  const draw = (focusId, focusDir) => {
    listEl.replaceChildren(...order.map((id, i) => {
      const w = WIDGETS.find((x) => x.id === id);
      const box = checkbox('visible', '', visible.has(id), { value: id });
      const input = box.querySelector('input');
      input.setAttribute('aria-label', `Show ${w.title}`);
      input.addEventListener('change', () => { if (input.checked) visible.add(id); else visible.delete(id); item.classList.toggle('is-hidden', !input.checked); });
      const up = iconButton('chevronUp', `Move ${w.title} up`, () => move(i, -1));
      const down = iconButton('chevronDown', `Move ${w.title} down`, () => move(i, 1));
      up.dataset.dir = 'up';
      down.dataset.dir = 'down';
      if (i === 0) up.disabled = true;
      if (i === order.length - 1) down.disabled = true;
      const item = h('li', { class: ['dash-customize-item', !visible.has(id) && 'is-hidden'], dataset: { id } },
        box,
        h('span.dash-customize-icon', icon(w.icon, { size: 18 })),
        h('div.dash-customize-text', h('strong', w.title), h('small', w.description)),
        h('div.dash-customize-move', up, down));
      return item;
    }));
    if (focusId) {
      const target = listEl.querySelector(`[data-id="${focusId}"] [data-dir="${focusDir}"]`);
      const fallback = listEl.querySelector(`[data-id="${focusId}"] button:not([disabled])`);
      (target && !target.disabled ? target : fallback)?.focus();
    }
  };

  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    draw(order[j], dir < 0 ? 'up' : 'down');
  };

  const setAll = (on) => {
    order.forEach((id) => (on ? visible.add(id) : visible.delete(id)));
    draw();
  };

  draw();
  const m = modal({
    title: 'Customize Today',
    size: 'md',
    body: h('div.stack',
      h('p.dash-customize-hint', 'Choose which cards appear on your Today page and drag them into place with the arrow buttons.'),
      h('div.cluster',
        button('Show all', { size: 'sm', variant: 'ghost', icon: 'eye', onClick: () => setAll(true) }),
        button('Hide all', { size: 'sm', variant: 'ghost', icon: 'x', onClick: () => setAll(false) })),
      listEl),
    actions: [
      button('Reset to default', {
        variant: 'ghost', icon: 'refresh',
        onClick: () => { updateSettings({ dashboardWidgets: null }); toast('Today layout reset'); m.close(); },
      }),
      button('Cancel', { variant: 'ghost', onClick: () => m.close() }),
      button('Save layout', {
        variant: 'primary',
        onClick: () => {
          const ids = order.filter((id) => visible.has(id));
          updateSettings({ dashboardWidgets: ids });
          toast(ids.length ? 'Layout saved' : 'All widgets hidden. Use Customize to bring them back.', { tone: 'success' });
          m.close();
        },
      }),
    ],
  });
  return m;
}

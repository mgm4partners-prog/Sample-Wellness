// Create / edit habit dialog with live preview and validation.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import {
  formModal, field, input, select, textarea, segmented, chipChoices, colorPicker, row, toast, button,
} from '../../core/ui.js';
import { WEEKDAYS_SHORT } from '../../core/dates.js';
import {
  HABIT_CATEGORIES, HABIT_ICONS, SCHEDULE_OPTIONS, DEFAULT_COLOR,
  normalizeHabit, validateHabit, createHabit, updateHabit,
} from './model.js';

const KIND_OPTIONS = [
  { value: 'check', label: 'Yes / no' },
  { value: 'count', label: 'Count' },
];

/** Weekday chips ordered Monday first, as most people plan their week. */
const DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: String(d), label: WEEKDAYS_SHORT[d] }));

function iconPicker(name, value) {
  const groupId = `${name}-${Math.random().toString(36).slice(2, 6)}`;
  return h('div.habit-icon-picker', { role: 'radiogroup', 'aria-label': 'Icon' },
    HABIT_ICONS.map((ic) => {
      const id = `${groupId}-${ic}`;
      return [
        h('input', { type: 'radio', name, id, value: ic, checked: ic === value }),
        h('label', { for: id, title: ic }, icon(ic, { size: 18 })),
      ];
    }));
}

function preview() {
  return h('div.habit-form-preview', { 'aria-live': 'polite' },
    h('span.habit-badge', { 'data-role': 'badge' }),
    h('div',
      h('strong', { 'data-role': 'name' }),
      h('small', { 'data-role': 'meta' })));
}

/** Show or hide (and disable) a block of fields so formData skips it. */
function setSectionEnabled(section, enabled) {
  section.hidden = !enabled;
  section.querySelectorAll('input, select, textarea').forEach((el) => { el.disabled = !enabled; });
}

/**
 * Open the habit editor.
 * habit: existing record to edit; preset: template values to prefill a new habit.
 */
export function openHabitForm({ habit = null, preset = null, onSaved } = {}) {
  const base = habit || preset || {};
  const values = {
    name: base.name || '',
    icon: base.icon || 'check',
    color: base.color || DEFAULT_COLOR,
    kind: base.kind || 'check',
    target: base.target || 1,
    unit: base.unit || '',
    schedule: base.schedule || 'daily',
    days: (base.days || []).map(String),
    timesPerWeek: base.timesPerWeek || '',
    category: base.category || 'health',
    reminderTime: base.reminderTime || '',
    note: base.note || base.description || '',
  };

  const countSection = h('div.habit-form-section',
    row(
      field('Daily target', input('target', { type: 'number', min: 1, max: 100000, step: 1, value: values.target, required: true })),
      field('Unit', input('unit', { value: values.unit, placeholder: 'e.g. glasses, pages, min', maxlength: 20 })),
    ));
  const daysSection = h('div.habit-form-section',
    field('Repeat on', chipChoices('days', DAY_OPTIONS, values.days)));

  const previewEl = preview();
  const nameInput = input('name', { value: values.name, placeholder: 'e.g. Read 20 pages', required: true, maxlength: 60, autofocus: true });

  const fields = [
    previewEl,
    field('Name', nameInput),
    row(
      field('Category', select('category', HABIT_CATEGORIES, values.category)),
      field('Reminder time', input('reminderTime', { type: 'time', value: values.reminderTime }), { hint: 'Optional' }),
    ),
    field('Icon', iconPicker('icon', values.icon)),
    field('Color', colorPicker('color', values.color)),
    field('Type', segmented(KIND_OPTIONS, values.kind, (v) => setSectionEnabled(countSection, v === 'count'), { name: 'kind' })),
    countSection,
    field('Schedule', segmented(SCHEDULE_OPTIONS, values.schedule, (v) => setSectionEnabled(daysSection, v === 'custom'), { name: 'schedule' })),
    daysSection,
    field('Weekly goal', input('timesPerWeek', { type: 'number', min: 1, max: 7, step: 1, value: values.timesPerWeek, placeholder: 'Any' }),
      { hint: 'Optional: how many scheduled days per week count as a good week.' }),
    field('Note', textarea('note', { value: values.note, rows: 2, maxlength: 300, placeholder: 'Why this habit matters to you' })),
  ];

  const m = formModal({
    title: habit ? 'Edit habit' : 'New habit',
    size: 'md',
    submitLabel: habit ? 'Save changes' : 'Create habit',
    fields,
    onSubmit: (data) => {
      const error = validateHabit(data, habit?.id);
      if (error) return error;
      const saved = habit ? updateHabit(habit.id, data) : createHabit(data);
      toast(habit ? 'Habit updated' : `"${saved.name}" added`, { tone: 'success' });
      if (onSaved) onSaved(saved);
      return true;
    },
  });

  const form = m.el.querySelector('form');
  setSectionEnabled(countSection, values.kind === 'count');
  setSectionEnabled(daysSection, values.schedule === 'custom');

  const updatePreview = () => {
    const data = normalizeHabit(Object.fromEntries(new FormData(form)));
    const badge = previewEl.querySelector('[data-role="badge"]');
    badge.style.setProperty('--habit-color', data.color);
    badge.replaceChildren(icon(data.icon, { size: 20 }));
    previewEl.querySelector('[data-role="name"]').textContent = data.name || 'Your new habit';
    const target = data.kind === 'count' ? `${data.target}${data.unit ? ` ${data.unit}` : ''} a day` : 'Once a day';
    previewEl.querySelector('[data-role="meta"]').textContent = `${target} · ${HABIT_CATEGORIES.find((c) => c.value === data.category)?.label || 'Other'}`;
  };
  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);
  updatePreview();
  return m;
}

/** Inline button used by empty states to start the editor. */
export function newHabitButton(onSaved, label = 'New habit') {
  return button(label, { variant: 'primary', icon: 'plus', onClick: () => openHabitForm({ onSaved }) });
}

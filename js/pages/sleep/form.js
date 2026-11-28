// Sleep log form: create and edit nights with a live duration preview.

import { h } from '../../core/dom.js';
import { add, update, remove } from '../../core/store.js';
import { today, addDays, formatDuration, formatDay } from '../../core/dates.js';
import { formModal, field, input, textarea, row, chipChoices, ratingInput, button, toast, confirmDialog } from '../../core/ui.js';
import { SLEEP_TAGS, QUALITY_LABELS, QUALITY_SYMBOLS, computeDuration, validateNight, toRecord, goalMinutes, allNights } from './model.js';

/** Sensible defaults for a new entry: last logged times, or 23:00 to 07:00. */
function defaultsForNew() {
  const last = allNights()[0];
  return {
    date: today(),
    bedtime: last?.bedtime || '23:00',
    wakeTime: last?.wakeTime || '07:00',
    quality: null,
    awakenings: 0,
    latencyMin: last?.latencyMin ?? 15,
    tags: [],
    note: '',
  };
}

function durationPreview() {
  return h('div.sleep-preview', { 'aria-live': 'polite' },
    h('span.sleep-preview-label', 'Time in bed'),
    h('strong.sleep-preview-value', '—'),
    h('small.sleep-preview-hint', ''));
}

function refreshPreview(form, preview) {
  const bed = form.elements.bedtime.value;
  const wake = form.elements.wakeTime.value;
  const date = form.elements.date.value;
  const dur = computeDuration(bed, wake);
  const valueEl = preview.querySelector('.sleep-preview-value');
  const hintEl = preview.querySelector('.sleep-preview-hint');
  if (!dur) {
    valueEl.textContent = '—';
    hintEl.textContent = 'Enter bedtime and wake time';
    preview.dataset.state = 'empty';
    return;
  }
  valueEl.textContent = formatDuration(dur);
  const goal = goalMinutes();
  const diff = dur - goal;
  const crosses = bed > wake;
  const night = crosses && date ? `Night of ${formatDay(addDays(date, -1), { weekday: true })}` : 'Same-day sleep';
  hintEl.textContent = `${night} · ${diff >= 0 ? '+' : '−'}${formatDuration(Math.abs(diff))} vs goal`;
  preview.dataset.state = dur > 14 * 60 ? 'warn' : diff >= 0 ? 'good' : 'short';
}

/** Open the add/edit modal. Pass an existing night to edit it. */
export function openSleepForm(night = null, { date } = {}) {
  const isEdit = !!night;
  const v = isEdit ? { ...night } : { ...defaultsForNew(), ...(date ? { date } : {}) };
  const preview = durationPreview();

  const fields = [
    row(
      field('Woke up on', input('date', { type: 'date', value: v.date, max: today(), required: true }), { hint: 'The night is filed under your wake day' }),
    ),
    row(
      field('Bedtime', input('bedtime', { type: 'time', value: v.bedtime, required: true })),
      field('Wake time', input('wakeTime', { type: 'time', value: v.wakeTime, required: true })),
    ),
    preview,
    h('div.field',
      h('span.field-label', { id: 'sleep-quality-label' }, 'Sleep quality'),
      h('div', { role: 'group', 'aria-labelledby': 'sleep-quality-label' },
        ratingInput('quality', v.quality, { labels: QUALITY_LABELS, symbols: QUALITY_SYMBOLS }))),
    row(
      field('Awakenings', input('awakenings', { type: 'number', value: v.awakenings ?? 0, min: 0, max: 30, step: 1 }), { hint: 'Times you woke during the night' }),
      field('Minutes to fall asleep', input('latencyMin', { type: 'number', value: v.latencyMin ?? '', min: 0, max: 240, step: 1, placeholder: '15' })),
    ),
    h('div.field',
      h('span.field-label', { id: 'sleep-tags-label' }, 'What happened before bed?'),
      h('div', { role: 'group', 'aria-labelledby': 'sleep-tags-label' }, chipChoices('tags', SLEEP_TAGS, v.tags || []))),
    field('Note', textarea('note', { value: v.note, rows: 3, maxlength: 500, placeholder: 'Dreams, how you felt on waking, anything notable…' })),
  ];

  const extraActions = isEdit ? [button('Delete', { variant: 'danger', icon: 'trash', onClick: () => { m.close(); deleteNight(night); } })] : [];

  const m = formModal({
    title: isEdit ? `Edit night · ${formatDay(night.date)}` : 'Log sleep',
    fields,
    submitLabel: isEdit ? 'Save changes' : 'Save night',
    extraActions,
    onSubmit: (values) => {
      const error = validateNight(values, { existingId: night?.id });
      if (error) return error;
      const record = toRecord(values);
      if (isEdit) {
        update('sleep', night.id, record);
        toast('Night updated', { tone: 'success' });
      } else {
        add('sleep', record);
        toast(`Logged ${formatDuration(record.durationMin)} of sleep`, { tone: 'success' });
      }
      return true;
    },
  });

  m.el.classList.add('view-sleep');
  const form = m.el.querySelector('form');
  const onChange = () => refreshPreview(form, preview);
  ['bedtime', 'wakeTime', 'date'].forEach((name) => form.elements[name].addEventListener('input', onChange));
  refreshPreview(form, preview);
  return m;
}

/** Delete a night after confirmation, offering undo. */
export async function deleteNight(night) {
  const ok = await confirmDialog({
    title: 'Delete this night?',
    message: `The entry for ${formatDay(night.date)} (${formatDuration(night.durationMin)}) will be removed.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  remove('sleep', night.id);
  toast('Night deleted', { action: { label: 'Undo', onClick: () => add('sleep', night) }, duration: 5000 });
}

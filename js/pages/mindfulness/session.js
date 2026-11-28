// Shared session pieces: mood picker, save dialog and type labels.

import { h } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { formModal, field, ratingInput, textarea, toast } from '../../core/ui.js';
import { toKey, toTime, formatClock } from '../../core/dates.js';

export const MOOD_LABELS = ['Low', 'Uneasy', 'Okay', 'Good', 'Great'];

export const TYPE_LABELS = {
  meditation: 'Meditation',
  breathing: 'Breathing',
  'body-scan': 'Body scan',
  sleep: 'Sleep',
};

export const TYPE_ICONS = {
  meditation: 'leaf',
  breathing: 'wind',
  'body-scan': 'user',
  sleep: 'moon',
};

/** Shortest session worth saving, in seconds. */
export const MIN_SAVE_SEC = 10;

/**
 * Inline 1–5 mood selector. Clicking the selected value clears it.
 * Returns { el, get value(), set(value) }.
 */
export function moodPicker(label, initial = null, onChange) {
  let value = initial;
  const buttons = MOOD_LABELS.map((text, i) => h('button', {
    type: 'button',
    class: 'mood-btn',
    title: text,
    'aria-label': `${label}: ${i + 1} – ${text}`,
    onclick: () => set(value === i + 1 ? null : i + 1),
  }, h('strong', String(i + 1)), h('small', text)));
  const el = h('div.mood-picker', h('span.mood-picker-label', label), h('div.mood-picker-row', { role: 'group', 'aria-label': label }, buttons));
  function paint() {
    buttons.forEach((b, i) => {
      b.classList.toggle('is-active', value === i + 1);
      b.setAttribute('aria-pressed', String(value === i + 1));
    });
  }
  function set(v) {
    value = v;
    paint();
    onChange && onChange(value);
  }
  paint();
  return { el, get value() { return value; }, set };
}

/**
 * Ask for mood-after and a note, then save to `meditations`.
 */
export function saveSessionDialog({ type, technique, durationSec, moodBefore = null, startedAt = new Date() } = {}) {
  const secs = Math.round(durationSec);
  if (secs < MIN_SAVE_SEC) {
    toast('Session was too short to save.', { tone: 'info' });
    return null;
  }
  return formModal({
    title: 'Session complete',
    submitLabel: 'Save session',
    size: 'sm',
    fields: [
      h('p.mf-save-summary',
        h('strong', technique), ' · ', TYPE_LABELS[type] || type, ' · ', formatClock(secs)),
      field('How do you feel now?', ratingInput('moodAfter', null, { labels: MOOD_LABELS, symbols: ['1', '2', '3', '4', '5'] }),
        { hint: moodBefore ? `Before: ${moodBefore} – ${MOOD_LABELS[moodBefore - 1]}` : 'Optional' }),
      field('Note', textarea('note', { rows: 3, placeholder: 'Anything you noticed? (optional)', maxlength: 500 })),
    ],
    onSubmit: (values) => {
      store.add('meditations', {
        date: toKey(startedAt),
        time: toTime(startedAt),
        type,
        technique,
        durationSec: secs,
        moodBefore: moodBefore || null,
        moodAfter: values.moodAfter ? Number(values.moodAfter) : null,
        note: (values.note || '').trim(),
      });
      const mins = Math.max(1, Math.round(secs / 60));
      toast(`Saved ${mins} mindful minute${mins === 1 ? '' : 's'}.`, { tone: 'success' });
    },
  });
}

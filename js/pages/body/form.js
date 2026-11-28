// Body dialogs: measurement entry (add/edit/delete) and profile (height, weight goal).

import { h } from '../../core/dom.js';
import { add, update, remove, getSettings, updateSettings } from '../../core/store.js';
import { today, formatDay } from '../../core/dates.js';
import { round } from '../../core/stats.js';
import { formModal, field, input, textarea, row, button, toast, confirmDialog } from '../../core/ui.js';
import { isImperial, kgToDisplay, displayToKg, CM_PER_IN, weightUnit, fmtWeight } from '../../core/units.js';
import { METRIC_MAP, unitFor, toDisplay, fromDisplay, validateEntry, latestWith, allEntries } from './model.js';

const GROUPS = [
  { title: 'Body composition', keys: ['weightKg', 'bodyFatPct'] },
  { title: 'Circumference', keys: ['waistCm', 'hipCm', 'chestCm', 'armCm', 'thighCm'] },
  { title: 'Heart & activity', keys: ['restingHr', 'systolic', 'diastolic', 'steps'] },
];

function stepFor(metric) {
  if (metric.step) return metric.step;
  return 0.1;
}

function metricInput(metric, value, placeholder) {
  const unit = unitFor(metric);
  const display = toDisplay(metric, value);
  return field(`${metric.label}${unit ? ` (${unit})` : ''}`,
    input(metric.key, { type: 'number', value: display ?? '', step: stepFor(metric), min: 0, placeholder: placeholder ?? '' }));
}

/** Open the measurement form. Pass an existing entry to edit it. */
export function openEntryForm(entry = null, { focus } = {}) {
  const isEdit = !!entry;
  const entries = allEntries();
  const fields = [
    field('Date', input('date', { type: 'date', value: isEdit ? entry.date : today(), max: today(), required: true })),
    ...GROUPS.map((g) => h('fieldset.body-fieldset',
      h('legend', g.title),
      h('div.form-row', g.keys.map((key) => {
        const metric = METRIC_MAP[key];
        const last = !isEdit && latestWith(key, entries);
        return metricInput(metric, isEdit ? entry[key] : null, last ? String(toDisplay(metric, last[key])) : '');
      })))),
    field('Note', textarea('note', { value: isEdit ? entry.note : '', rows: 2, maxlength: 300, placeholder: 'Time of day, conditions, how you feel…' })),
    h('p.body-muted', 'Leave any field blank to skip it. Placeholders show your last recorded values.'),
  ];

  const m = formModal({
    title: isEdit ? `Edit measurements · ${formatDay(entry.date)}` : 'Log measurements',
    fields,
    size: 'lg',
    submitLabel: isEdit ? 'Save changes' : 'Save',
    extraActions: isEdit ? [button('Delete', { variant: 'danger', icon: 'trash', onClick: () => { m.close(); deleteEntry(entry); } })] : [],
    onSubmit: (values) => {
      const record = { date: values.date, note: (values.note || '').trim() };
      for (const key of Object.keys(METRIC_MAP)) record[key] = fromDisplay(METRIC_MAP[key], values[key]);
      const error = validateEntry(record);
      if (error) return error;
      if (isEdit) {
        update('body', entry.id, record);
        toast('Measurements updated', { tone: 'success' });
      } else {
        add('body', record);
        toast('Measurements saved', { tone: 'success' });
      }
      return true;
    },
  });
  m.el.classList.add('view-body');
  const target = focus && m.el.querySelector(`[name="${focus}"]`);
  if (target) requestAnimationFrame(() => target.focus());
  return m;
}

/** Delete an entry after confirmation, with undo. */
export async function deleteEntry(entry) {
  const ok = await confirmDialog({
    title: 'Delete measurements?',
    message: `All measurements logged on ${formatDay(entry.date)} in this entry will be removed.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  remove('body', entry.id);
  toast('Entry deleted', { duration: 5000, action: { label: 'Undo', onClick: () => add('body', entry) } });
}

/** Height and weight goal, stored in settings (metric). */
export function openProfileForm() {
  const { heightCm, weightGoalKg } = getSettings();
  const imperial = isImperial();
  const totalIn = heightCm ? heightCm / CM_PER_IN : null;
  const heightFields = imperial
    ? row(
      field('Height (ft)', input('heightFt', { type: 'number', value: totalIn ? Math.floor(totalIn / 12) : '', min: 3, max: 8, step: 1 })),
      field('Height (in)', input('heightIn', { type: 'number', value: totalIn ? round(totalIn % 12, 1) : '', min: 0, max: 11.9, step: 0.1 })))
    : field('Height (cm)', input('heightCm', { type: 'number', value: heightCm ?? '', min: 90, max: 250, step: 0.5 }));

  const fields = [
    heightFields,
    field(`Weight goal (${weightUnit()})`, input('goal', { type: 'number', value: weightGoalKg ? kgToDisplay(weightGoalKg) : '', min: 0, step: 0.1 }),
      { hint: 'Optional. Shown as a dashed line on your weight chart.' }),
    h('p.body-muted', 'Height is used to calculate BMI. Leave a field blank to clear it.'),
  ];

  const m = formModal({
    title: 'Body profile',
    size: 'sm',
    fields,
    onSubmit: (values) => {
      let cm = null;
      if (imperial) {
        if (values.heightFt != null || values.heightIn != null) cm = ((values.heightFt || 0) * 12 + (values.heightIn || 0)) * CM_PER_IN;
      } else {
        cm = values.heightCm;
      }
      if (cm != null && (cm < 90 || cm > 250)) return 'Height should be between 90 and 250 cm (about 3 to 8 ft).';
      const goalKg = values.goal == null ? null : displayToKg(values.goal);
      if (goalKg != null && (goalKg < 25 || goalKg > 300)) return `Weight goal should be between ${fmtWeight(25)} and ${fmtWeight(300)}.`;
      updateSettings({ heightCm: cm == null ? null : round(cm, 1), weightGoalKg: goalKg == null ? null : round(goalKg, 2) });
      toast('Profile saved', { tone: 'success' });
      return true;
    },
  });
  m.el.classList.add('view-body');
  return m;
}

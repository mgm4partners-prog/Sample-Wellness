// Water dialogs: custom/edit entry and daily goal.

import { h } from '../../core/dom.js';
import { add, update, remove, updateSettings } from '../../core/store.js';
import { today, toTime, formatTime } from '../../core/dates.js';
import { formModal, field, input, row, select, button, toast } from '../../core/ui.js';
import { volumeUnit, mlToDisplay, displayToMl, fmtVolume, isImperial } from '../../core/units.js';
import { DRINKS, drinkInfo, validateEntry, goalMl, suggestedGoal, presets } from './model.js';

/** Add one drink and offer an undo toast. */
export function quickAdd(ml, drink, date = today()) {
  const time = date === today() ? toTime() : '12:00';
  const record = add('water', { date, time, ml: Math.round(ml), drink });
  toast(`Added ${fmtVolume(record.ml)} of ${drinkInfo(drink).label.toLowerCase()}`, {
    tone: 'success',
    duration: 4000,
    action: { label: 'Undo', onClick: () => remove('water', record.id) },
  });
  return record;
}

/** Delete an entry with an undo toast that restores the same record. */
export function deleteEntry(entry) {
  remove('water', entry.id);
  toast(`Removed ${fmtVolume(entry.ml)} at ${formatTime(entry.time)}`, {
    duration: 5000,
    action: { label: 'Undo', onClick: () => add('water', entry) },
  });
}

/** Create or edit an entry with a custom amount, drink type, date and time. */
export function openEntryForm(entry = null, { date = today(), drink = 'water' } = {}) {
  const isEdit = !!entry;
  const unit = volumeUnit();
  const amount = isEdit ? mlToDisplay(entry.ml) : '';
  const step = isImperial() ? 0.1 : 10;
  const amountInput = input('amount', { type: 'number', value: amount, min: step, max: isImperial() ? 170 : 5000, step, required: true, placeholder: isImperial() ? '8' : '250' });
  const quickFill = h('div.water-fill-row', { role: 'group', 'aria-label': 'Fill with a preset amount' },
    presets().map((p) => button(`${p.label} · ${fmtVolume(p.ml)}`, { variant: 'soft', size: 'sm', onClick: () => { amountInput.value = mlToDisplay(p.ml); amountInput.focus(); } })));

  const fields = [
    field(`Amount (${unit})`, amountInput),
    quickFill,
    field('Drink', select('drink', DRINKS.map((d) => ({ value: d.value, label: d.label })), isEdit ? entry.drink : drink)),
    row(
      field('Date', input('date', { type: 'date', value: isEdit ? entry.date : date, max: today(), required: true })),
      field('Time', input('time', { type: 'time', value: isEdit ? entry.time : (date === today() ? toTime() : '12:00'), required: true })),
    ),
  ];

  const m = formModal({
    title: isEdit ? 'Edit drink' : 'Add a drink',
    size: 'sm',
    fields,
    submitLabel: isEdit ? 'Save' : 'Add',
    extraActions: isEdit ? [button('Delete', { variant: 'danger', icon: 'trash', onClick: () => { m.close(); deleteEntry(entry); } })] : [],
    onSubmit: (values) => {
      const ml = displayToMl(values.amount);
      const record = { date: values.date, time: values.time, drink: values.drink, ml: ml == null ? null : Math.round(ml) };
      const error = validateEntry(record);
      if (error) return error;
      if (isEdit) {
        update('water', entry.id, record);
        toast('Drink updated', { tone: 'success' });
      } else {
        add('water', record);
        toast(`Added ${fmtVolume(record.ml)}`, { tone: 'success' });
      }
      return true;
    },
  });
  m.el.classList.add('view-water');
  return m;
}

/** Change the daily goal, with an optional weight-based suggestion. */
export function openGoalForm() {
  const unit = volumeUnit();
  const suggestion = suggestedGoal();
  const goalInput = input('goal', { type: 'number', value: mlToDisplay(goalMl()), min: isImperial() ? 17 : 500, max: isImperial() ? 200 : 6000, step: isImperial() ? 1 : 50, required: true });
  const fields = [
    field(`Daily goal (${unit})`, goalInput, { hint: 'Includes all drinks you log. Needs vary with activity, climate and health.' }),
    suggestion
      ? h('div.callout.water-suggest',
        h('div',
          h('strong', `Suggested: ${fmtVolume(suggestion.ml)}`),
          h('div', `Based on your latest weight × ${33} ml per kg.`),
          button('Use suggestion', { variant: 'soft', size: 'sm', onClick: () => { goalInput.value = mlToDisplay(suggestion.ml); } })))
      : h('p.water-muted', 'Log your weight on the Body page to get a weight-based suggestion.'),
  ];
  const m = formModal({
    title: 'Daily water goal',
    size: 'sm',
    fields,
    onSubmit: ({ goal }) => {
      const ml = displayToMl(goal);
      if (ml == null || ml < 500 || ml > 6000) return `Choose a goal between ${fmtVolume(500)} and ${fmtVolume(6000)}.`;
      updateSettings({ waterGoalMl: Math.round(ml / 10) * 10 });
      toast(`Daily goal set to ${fmtVolume(Math.round(ml / 10) * 10)}`, { tone: 'success' });
      return true;
    },
  });
  m.el.classList.add('view-water');
  return m;
}

/** Apply the weight-based suggestion directly. */
export function applySuggestedGoal() {
  const s = suggestedGoal();
  if (!s) return;
  const previous = goalMl();
  updateSettings({ waterGoalMl: s.ml });
  toast(`Daily goal set to ${fmtVolume(s.ml)}`, { tone: 'success', action: { label: 'Undo', onClick: () => updateSettings({ waterGoalMl: previous }) } });
}

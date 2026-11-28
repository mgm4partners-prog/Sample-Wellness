// Add / edit medication dialog and the quick refill dialog.

import { h } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { formModal, field, input, select, textarea, chipChoices, colorPicker, checkbox, row, iconButton, button, toast, PALETTE } from '../../core/ui.js';
import { today, WEEKDAYS_SHORT } from '../../core/dates.js';
import { FORMS, UNITS, DEFAULT_TIMES, sortedTimes } from './logic.js';

const MAX_TIMES = 8;

function timesEditor(initial) {
  const listEl = h('div.md-times-list');
  const countSel = select('timesCount', [1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n}× per day` })), Math.min(6, Math.max(1, initial.length)), {
    onChange: (e) => setTimes(DEFAULT_TIMES[Number(e.target.value)]),
  });
  const addBtn = button('Add time', { variant: 'ghost', size: 'sm', icon: 'plus', onClick: () => {
    const current = read();
    if (current.length >= MAX_TIMES) return;
    const last = current[current.length - 1] || '08:00';
    const [hh, mm] = last.split(':').map(Number);
    const next = `${String((hh + 4) % 24).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    setTimes([...current, next]);
  } });

  function row1(value) {
    const r = h('div.md-time-row',
      h('input.input', { type: 'time', name: 'times', value, required: true, 'aria-label': 'Dose time' }),
      iconButton('x', 'Remove time', () => {
        if (listEl.children.length <= 1) return;
        r.remove();
        sync();
      }, { size: 16 }));
    return r;
  }
  function read() {
    return Array.from(listEl.querySelectorAll('input[name="times"]')).map((i) => i.value).filter(Boolean);
  }
  function sync() {
    const n = listEl.children.length;
    if (n <= 6) countSel.value = String(n);
    addBtn.disabled = n >= MAX_TIMES;
    listEl.querySelectorAll('.icon-btn').forEach((b) => { b.disabled = n <= 1; });
  }
  function setTimes(times) {
    listEl.replaceChildren(...times.map(row1));
    sync();
  }
  setTimes(initial.length ? initial : DEFAULT_TIMES[1]);
  const el = h('div.md-times', h('div.md-times-head', countSel, addBtn), listEl);
  return { el, read };
}

/** Open the add/edit dialog. `med` omitted = new medication. */
export function openMedForm(med = null) {
  const isNew = !med;
  const m = med || { name: '', dose: '', unit: 'mg', form: 'tablet', times: ['08:00'], days: [], startDate: today(), endDate: '', instructions: '', color: PALETTE[0], active: true, stock: '', refillAt: '' };
  const times = timesEditor(sortedTimes(m));
  const allDays = !(m.days || []).length || m.days.length === 7;
  const dayChoices = chipChoices('days', WEEKDAYS_SHORT.map((d, i) => ({ value: String(i), label: d })), allDays ? ['0', '1', '2', '3', '4', '5', '6'] : m.days.map(String));

  formModal({
    title: isNew ? 'Add medication' : `Edit ${m.name}`,
    submitLabel: isNew ? 'Add medication' : 'Save changes',
    size: 'lg',
    fields: [
      row(
        field('Name', input('name', { value: m.name, required: true, maxlength: 60, placeholder: 'e.g. Vitamin D', autofocus: true })),
        field('Form', select('form', FORMS.map((f) => ({ value: f, label: f[0].toUpperCase() + f.slice(1) })), m.form))),
      row(
        field('Dose', input('dose', { type: 'number', min: 0, step: 'any', value: m.dose, placeholder: 'Amount' })),
        field('Unit', select('unit', UNITS, m.unit))),
      field('Times', times.el, { hint: 'When each dose is scheduled.' }),
      field('Days', dayChoices, { hint: 'Leave all selected for every day.' }),
      row(
        field('Start date', input('startDate', { type: 'date', value: m.startDate || '' })),
        field('End date', input('endDate', { type: 'date', value: m.endDate || '' }), { hint: 'Optional' })),
      row(
        field('Doses in stock', input('stock', { type: 'number', min: 0, step: 1, value: m.stock ?? '', placeholder: 'Optional' }), { hint: 'Goes down by one each time a dose is taken.' }),
        field('Refill reminder at', input('refillAt', { type: 'number', min: 0, step: 1, value: m.refillAt ?? '', placeholder: 'e.g. 7' }), { hint: 'Warn when stock falls to this.' })),
      field('Instructions', textarea('instructions', { value: m.instructions || '', rows: 2, maxlength: 300, placeholder: 'e.g. Take with food' })),
      field('Color', colorPicker('color', m.color)),
      checkbox('active', 'Active (show in schedule)', m.active !== false),
    ],
    onSubmit: (v) => {
      const name = (v.name || '').trim();
      if (!name) return 'Please enter a name.';
      const tlist = Array.from(new Set(times.read())).sort();
      if (!tlist.length) return 'Add at least one dose time.';
      const days = (v.days || []).map(Number);
      if (!days.length) return 'Choose at least one day.';
      if (v.endDate && v.startDate && v.endDate < v.startDate) return 'End date must be after the start date.';
      const data = {
        name,
        dose: v.dose == null ? '' : v.dose,
        unit: v.unit,
        form: v.form,
        times: tlist,
        days: days.length === 7 ? [] : days.sort(),
        startDate: v.startDate || today(),
        endDate: v.endDate || '',
        instructions: (v.instructions || '').trim(),
        color: v.color || PALETTE[0],
        active: !!v.active,
        stock: v.stock == null ? null : Math.max(0, Math.round(v.stock)),
        refillAt: v.refillAt == null ? null : Math.max(0, Math.round(v.refillAt)),
      };
      if (isNew) {
        store.add('meds', data);
        toast(`${name} added.`, { tone: 'success' });
      } else {
        store.update('meds', m.id, data);
        toast(`${name} updated.`, { tone: 'success' });
      }
    },
  });
}

/** Add doses to a medication's stock. */
export function openRefill(med) {
  formModal({
    title: `Refill ${med.name}`,
    submitLabel: 'Update stock',
    size: 'sm',
    fields: [
      h('p.md-muted', `Current stock: ${med.stock ?? 'not tracked'}`),
      row(
        field('Add doses', input('add', { type: 'number', min: 0, step: 1, value: 30, autofocus: true })),
        field('Or set total', input('total', { type: 'number', min: 0, step: 1, placeholder: 'Optional' }))),
    ],
    onSubmit: (v) => {
      let stock;
      if (v.total != null) stock = Math.max(0, Math.round(v.total));
      else if (v.add != null) stock = Math.max(0, Number(med.stock || 0) + Math.round(v.add));
      else return 'Enter an amount.';
      store.update('meds', med.id, { stock });
      toast(`${med.name}: ${stock} doses in stock.`, { tone: 'success' });
    },
  });
}

// Settings › Goals: every daily/weekly target, edited in the user's units.

import { h, mount } from '../../core/dom.js';
import { card, button, toast, confirmDialog } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import store, { DEFAULT_SETTINGS } from '../../core/store.js';
import { bmi, bmiCategory } from '../../core/units.js';
import {
  GOAL_FIELDS, GOAL_GROUPS, parseGoalValue, displayGoalValue, inputBounds, macroCalories,
} from './goalFields.js';

const GROUP_ICONS = { 'Hydration & sleep': 'droplet', Nutrition: 'utensils', Activity: 'dumbbell', Mind: 'brain', Body: 'scale' };

function goalInput(def, value, onInput) {
  const id = `settings-goal-${def.key}`;
  const errId = `${id}-error`;
  const inputEl = h('input.input', {
    id, name: def.key, type: 'number', inputmode: 'decimal',
    value: displayGoalValue(def, value), placeholder: def.optional ? 'Not set' : '',
    'aria-describedby': errId, ...inputBounds(def),
    oninput: onInput,
  });
  return h('div.field.settings-goal-field', { dataset: { key: def.key } },
    h('label.field-label', { for: id }, icon(def.icon, { size: 14 }), h('span', def.label)),
    h('div.settings-input-unit', inputEl, h('span.settings-unit', def.unit())),
    def.hint ? h('small.field-hint', def.hint) : null,
    h('small.form-error', { id: errId, hidden: true, role: 'alert' }));
}

/** Render the Goals tab. Returns a cleanup function. */
export function renderGoals(container) {
  const wrap = h('div.settings-section.settings-goals');
  let dirty = false;

  const draw = () => {
    dirty = false;
    const settings = store.getSettings();
    const form = h('form.form', { novalidate: true });
    const status = h('span.settings-save-status', { 'aria-live': 'polite' });
    const macroNote = h('div.settings-macro-note');
    const bmiNote = h('div.settings-bmi-note');

    const markDirty = () => {
      dirty = true;
      status.textContent = 'Unsaved changes';
      status.classList.add('is-dirty');
      updateHints();
    };

    const readRaw = () => Object.fromEntries(GOAL_FIELDS.map((d) => [d.key, form.elements[d.key].value]));

    const updateHints = () => {
      const raw = readRaw();
      const parsed = {};
      for (const def of GOAL_FIELDS) {
        const { value, error } = parseGoalValue(def, raw[def.key]);
        parsed[def.key] = error ? null : value;
      }
      const macroKcal = macroCalories(parsed);
      const cal = parsed.calorieGoal;
      if (cal && macroKcal) {
        const diff = macroKcal - cal;
        const off = Math.abs(diff) / cal > 0.15;
        mount(macroNote, h('div', { class: ['callout', off ? 'is-warning' : 'is-success'] },
          icon(off ? 'alert' : 'checkCircle', { size: 18 }),
          h('p', `Your macros add up to about ${macroKcal.toLocaleString()} kcal `,
            off ? `(${Math.abs(diff).toLocaleString()} kcal ${diff > 0 ? 'above' : 'below'} your calorie goal). Consider adjusting them.` : '— close to your calorie goal.')));
      } else {
        mount(macroNote);
      }
      const value = bmi(parsed.weightGoalKg, parsed.heightCm);
      mount(bmiNote, value ? h('p.field-hint', `Target BMI: ${value} (${bmiCategory(value).toLowerCase()}). BMI is a rough guide only.`) : null);
    };

    for (const group of GOAL_GROUPS) {
      const defs = GOAL_FIELDS.filter((d) => d.group === group);
      form.appendChild(h('fieldset.settings-fieldset',
        h('legend.settings-legend', icon(GROUP_ICONS[group] || 'target', { size: 16 }), h('span', group)),
        h('div.settings-goal-grid', defs.map((d) => goalInput(d, settings[d.key], markDirty))),
        group === 'Nutrition' ? macroNote : null,
        group === 'Body' ? bmiNote : null));
    }

    const save = () => {
      const raw = readRaw();
      const patch = {};
      let firstInvalid = null;
      for (const def of GOAL_FIELDS) {
        const fieldEl = form.querySelector(`[data-key="${def.key}"]`);
        const errEl = fieldEl.querySelector('.form-error');
        const inputEl = form.elements[def.key];
        const { value, error } = parseGoalValue(def, raw[def.key]);
        errEl.textContent = error || '';
        errEl.hidden = !error;
        inputEl.setAttribute('aria-invalid', String(!!error));
        if (error && !firstInvalid) firstInvalid = inputEl;
        if (!error) patch[def.key] = value;
      }
      if (firstInvalid) {
        firstInvalid.focus();
        toast('Please fix the highlighted goals.', { tone: 'error' });
        return;
      }
      store.updateSettings(patch);
      dirty = false;
      status.textContent = 'Saved';
      status.classList.remove('is-dirty');
      toast('Goals saved.', { tone: 'success' });
    };

    const resetDefaults = async () => {
      const ok = await confirmDialog({ title: 'Reset goals?', message: 'All goals return to their default values. Height and target weight are cleared.', confirmLabel: 'Reset goals' });
      if (!ok) return;
      store.updateSettings(Object.fromEntries(GOAL_FIELDS.map((d) => [d.key, DEFAULT_SETTINGS[d.key]])));
      draw();
      toast('Goals reset to defaults.', { tone: 'success' });
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      save();
    });
    form.appendChild(h('div.settings-form-actions',
      status,
      h('span.spacer'),
      button('Reset to defaults', { variant: 'ghost', icon: 'refresh', onClick: resetDefaults }),
      button('Save goals', { variant: 'primary', icon: 'check', type: 'submit' })));

    mount(wrap, card({ title: 'Goals', icon: 'target', subtitle: `Targets used across the app, shown in ${settings.units} units` }, form));
    updateHints();
  };

  draw();
  container.appendChild(wrap);
  return store.subscribe((change) => {
    if (change.type === 'reset') draw();
    else if (change.type === 'settings' && !dirty) {
      const active = document.activeElement;
      if (!active || !wrap.contains(active)) draw();
    }
  });
}

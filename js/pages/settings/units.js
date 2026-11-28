// Settings › Units: metric / imperial with a conversion reference.

import { h, mount } from '../../core/dom.js';
import { card, toast } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import store from '../../core/store.js';
import { KG_PER_LB, CM_PER_IN, ML_PER_OZ, KM_PER_MI, fmtWeight, fmtVolume, fmtLength } from '../../core/units.js';
import { round } from '../../core/stats.js';

const SYSTEMS = [
  {
    id: 'metric', label: 'Metric', icon: 'ruler',
    examples: ['Weight in kilograms (kg)', 'Height & measurements in centimetres (cm)', 'Water in millilitres (ml)', 'Distance in kilometres (km)'],
  },
  {
    id: 'imperial', label: 'Imperial', icon: 'ruler',
    examples: ['Weight in pounds (lb)', 'Height & measurements in inches (in)', 'Water in fluid ounces (oz)', 'Distance in miles (mi)'],
  },
];

const REFERENCE = [
  { label: 'Weight', metric: '1 kg', imperial: `${round(1 / KG_PER_LB, 2)} lb`, back: `1 lb = ${round(KG_PER_LB, 3)} kg` },
  { label: 'Length', metric: '1 cm', imperial: `${round(1 / CM_PER_IN, 3)} in`, back: `1 in = ${CM_PER_IN} cm` },
  { label: 'Volume', metric: '100 ml', imperial: `${round(100 / ML_PER_OZ, 2)} oz`, back: `1 oz = ${round(ML_PER_OZ, 1)} ml` },
  { label: 'Distance', metric: '1 km', imperial: `${round(1 / KM_PER_MI, 3)} mi`, back: `1 mi = ${round(KM_PER_MI, 3)} km` },
];

/** Render the Units tab. Returns a cleanup function. */
export function renderUnits(container) {
  const choices = h('div.settings-unit-grid', { role: 'radiogroup', 'aria-label': 'Unit system' });
  const goalsPreview = h('dl.kv');

  const drawChoices = () => {
    const current = store.getSettings().units;
    mount(choices, SYSTEMS.map((sys) => {
      const id = `settings-units-${sys.id}`;
      return h('label.settings-unit-option', { for: id },
        h('input', { type: 'radio', name: 'settings-units', id, value: sys.id, checked: sys.id === current,
          onchange: () => {
            store.updateSettings({ units: sys.id });
            toast(`Showing ${sys.label.toLowerCase()} units.`, { tone: 'success', duration: 1800 });
          } }),
        h('span.settings-unit-card',
          h('span.settings-unit-title', icon(sys.icon, { size: 18 }), h('strong', sys.label), sys.id === current ? h('span.badge.badge-accent', 'In use') : null),
          h('ul', sys.examples.map((e) => h('li', e)))));
    }));
  };

  const drawGoals = () => {
    const s = store.getSettings();
    mount(goalsPreview,
      h('dt', 'Daily water goal'), h('dd', fmtVolume(s.waterGoalMl)),
      h('dt', 'Target weight'), h('dd', s.weightGoalKg ? fmtWeight(s.weightGoalKg) : 'Not set'),
      h('dt', 'Height'), h('dd', s.heightCm ? fmtLength(s.heightCm) : 'Not set'));
  };

  const wrap = h('div.settings-section.settings-units',
    card({ title: 'Unit system', icon: 'ruler', subtitle: 'Choose how measurements are displayed and entered' },
      choices,
      h('div.callout', icon('info', { size: 18 }),
        h('p', 'Your data is always stored in metric, so switching units never changes or rounds what you have recorded.'))),
    h('div.grid.grid-2.settings-grid',
      card({ title: 'Your goals in these units', icon: 'target' }, goalsPreview),
      card({ title: 'Conversion reference', icon: 'refresh' },
        h('div.settings-table-wrap',
          h('table.settings-table',
            h('thead', h('tr', h('th', 'Measure'), h('th', 'Metric'), h('th', 'Imperial'))),
            h('tbody', REFERENCE.map((r) => h('tr', { title: r.back },
              h('td', r.label), h('td', r.metric), h('td', r.imperial)))))))),
  );

  drawChoices();
  drawGoals();
  container.appendChild(wrap);
  return store.subscribe((change) => {
    if (change.type === 'settings' || change.type === 'reset') {
      const focused = document.activeElement;
      const focusedValue = focused && choices.contains(focused) ? focused.value : null;
      drawChoices();
      drawGoals();
      if (focusedValue) {
        const again = choices.querySelector(`input[value="${focusedValue}"]`);
        if (again) again.focus();
      }
    }
  });
}

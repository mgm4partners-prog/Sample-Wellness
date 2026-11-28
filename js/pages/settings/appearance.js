// Settings › Appearance: theme, accent colour with live preview, week start.

import { h, on } from '../../core/dom.js';
import { card, button, toast, segmented, progressBar, badge, chip, statTile } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import store from '../../core/store.js';
import { WEEKDAYS_LONG } from '../../core/dates.js';

export const ACCENTS = [
  { id: 'teal', label: 'Teal', color: '#0f766e' },
  { id: 'blue', label: 'Blue', color: '#2563eb' },
  { id: 'violet', label: 'Violet', color: '#7c3aed' },
  { id: 'rose', label: 'Rose', color: '#e11d48' },
  { id: 'amber', label: 'Amber', color: '#d97706' },
  { id: 'green', label: 'Green', color: '#16a34a' },
];

const THEMES = [
  { id: 'system', label: 'System', icon: 'refresh', text: 'Match your device' },
  { id: 'light', label: 'Light', icon: 'sun', text: 'Bright and clear' },
  { id: 'dark', label: 'Dark', icon: 'moon', text: 'Easy on the eyes' },
];

function themeCards(current, onPick) {
  return h('div.settings-theme-grid', { role: 'radiogroup', 'aria-label': 'Theme' }, THEMES.map((t) => {
    const id = `settings-theme-${t.id}`;
    return h('label.settings-theme-option', { for: id },
      h('input', { type: 'radio', name: 'settings-theme', id, value: t.id, checked: t.id === current, onchange: () => onPick(t.id) }),
      h('span.settings-theme-card',
        h('span', { class: `settings-theme-thumb is-${t.id}`, 'aria-hidden': 'true' },
          h('span.thumb-bar'), h('span.thumb-line'), h('span.thumb-line.is-short'), h('span.thumb-dot')),
        h('span.settings-theme-label', icon(t.icon, { size: 16 }), h('span', t.label)),
        h('small', t.text)));
  }));
}

function accentSwatches(current, { onPreview, onPick }) {
  const group = h('div.settings-swatches', { role: 'radiogroup', 'aria-label': 'Accent colour' }, ACCENTS.map((a) => {
    const id = `settings-accent-${a.id}`;
    return h('label.settings-swatch', { for: id, title: a.label, onmouseenter: () => onPreview(a.id), onmouseleave: () => onPreview(null) },
      h('input', { type: 'radio', name: 'settings-accent', id, value: a.id, checked: a.id === current,
        onfocus: () => onPreview(a.id), onblur: () => onPreview(null), onchange: () => onPick(a.id) }),
      h('span.settings-swatch-color', { style: { background: a.color } }, icon('check', { size: 16 })),
      h('span.settings-swatch-label', a.label));
  }));
  return group;
}

function previewCard() {
  return h('div.settings-preview', { 'aria-label': 'Preview of the selected appearance' },
    h('div.settings-preview-head',
      h('span.settings-preview-icon', icon('heart', { size: 18 })),
      h('div', h('strong', 'Preview'), h('small.settings-muted', 'How buttons, charts and badges will look'))),
    h('div.grid.grid-2.settings-preview-stats',
      statTile({ label: 'Water today', value: '1,750', unit: 'ml', icon: 'droplet', hint: '88% of goal' }),
      statTile({ label: 'Habit streak', value: '12', unit: 'days', icon: 'flame', trend: 'up' })),
    progressBar(68, 100, { label: 'Example progress' }),
    h('div.cluster',
      button('Primary', { variant: 'primary', size: 'sm', icon: 'plus' }),
      button('Soft', { variant: 'soft', size: 'sm' }),
      badge('Accent', 'accent'),
      chip('Selected', { active: true }),
      chip('Option')));
}

/** Render the Appearance tab. Returns a cleanup function. */
export function renderAppearance(container) {
  const root = document.documentElement;
  const settings = store.getSettings();

  const restoreAccent = () => {
    const accent = store.getSettings().accent;
    root.dataset.accent = ACCENTS.some((a) => a.id === accent) ? accent : 'teal';
  };
  const previewAccent = (id) => {
    if (id) root.dataset.accent = id;
    else restoreAccent();
  };
  const pickAccent = (id) => {
    store.updateSettings({ accent: id });
    toast(`Accent set to ${ACCENTS.find((a) => a.id === id).label.toLowerCase()}.`, { tone: 'success', duration: 1800 });
  };

  const themeGroup = themeCards(settings.theme, (theme) => store.updateSettings({ theme }));
  const swatches = accentSwatches(settings.accent, { onPreview: previewAccent, onPick: pickAccent });

  const weekGroup = segmented(
    [{ value: 1, label: WEEKDAYS_LONG[1] }, { value: 0, label: WEEKDAYS_LONG[0] }, { value: 6, label: WEEKDAYS_LONG[6] }],
    settings.weekStart,
    (v) => {
      store.updateSettings({ weekStart: Number(v) });
      toast(`Weeks now start on ${WEEKDAYS_LONG[Number(v)]}.`, { tone: 'success', duration: 1800 });
    },
    { name: 'settings-weekstart' });

  const resetDashboard = button('Reset dashboard layout', {
    variant: 'ghost', icon: 'refresh', size: 'sm',
    onClick: () => {
      store.updateSettings({ dashboardWidgets: null });
      toast('Dashboard widgets restored to the default set.', { tone: 'success' });
    },
  });

  const wrap = h('div.settings-section.settings-appearance',
    h('div.grid.grid-2.settings-grid',
      card({ title: 'Theme', icon: 'sun', subtitle: 'Light, dark, or follow your device' },
        themeGroup,
        h('div.divider'),
        h('div.field',
          h('span.field-label', 'Accent colour'),
          swatches,
          h('small.field-hint', 'Hover or focus a colour to preview it; select it to keep it.'))),
      card({ title: 'Live preview', icon: 'eye' }, previewCard())),
    card({ title: 'Calendar & layout', icon: 'calendar' },
      h('div.field',
        h('span.field-label', 'First day of the week'),
        weekGroup,
        h('small.field-hint', 'Used for weekly totals, charts and habit schedules.')),
      h('div.divider'),
      h('div.between.settings-row-wrap',
        h('div', h('strong', 'Dashboard widgets'), h('p.settings-muted', 'Bring back any widgets you have hidden or reordered.')),
        resetDashboard)),
  );
  container.appendChild(wrap);

  const syncFromSettings = (s) => {
    const themeInput = themeGroup.querySelector(`input[value="${s.theme}"]`);
    if (themeInput && !themeInput.checked) themeInput.checked = true;
    const accentInput = swatches.querySelector(`input[value="${s.accent}"]`);
    if (accentInput && !accentInput.checked) accentInput.checked = true;
    const weekInput = weekGroup.querySelector(`input[value="${s.weekStart}"]`);
    if (weekInput && !weekInput.checked) weekInput.checked = true;
  };

  const unsubscribe = store.subscribe((change) => {
    if (change.type === 'settings') syncFromSettings(change.settings);
    if (change.type === 'reset') syncFromSettings(store.getSettings());
  });
  const offLeave = on(window, 'blur', restoreAccent);
  return () => {
    unsubscribe();
    offLeave();
    restoreAccent();
  };
}

// Settings › About: privacy statement, keyboard shortcuts and version.

import { h } from '../../core/dom.js';
import { card, button } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { shortcutsList, showShortcutsHelp } from '../../services/shortcuts.js';

export const APP_VERSION = '1.0.0';

const PRIVACY_POINTS = [
  { icon: 'lock', title: 'Your data stays on this device', text: 'Everything you record is saved in your browser\'s local storage. There is no account and no server.' },
  { icon: 'eye', title: 'No tracking or analytics', text: 'Wellness uses no cookies, analytics, advertising or third-party scripts, and never makes network requests.' },
  { icon: 'download', title: 'You are in control', text: 'Export a full backup or CSV files whenever you like, and erase everything from the Data tab in one step.' },
  { icon: 'alert', title: 'Keep backups', text: 'Clearing your browser data or using private browsing removes your entries. Regular backups keep them safe.' },
];

const FEATURES = [
  'Habits & goals', 'Mood & journal', 'Mindfulness & focus timer', 'Sleep, water & nutrition',
  'Workouts & body measurements', 'Medication schedules', 'Insights & achievements',
];

/** Render the About tab. Returns a cleanup function. */
export function renderAbout(container) {
  const wrap = h('div.settings-section.settings-about',
    h('div.settings-about-hero',
      h('span.settings-about-logo', icon('heart', { size: 28 })),
      h('div',
        h('h3.settings-about-title', 'Wellness'),
        h('p.settings-muted', `Version ${APP_VERSION} · A private, offline-first personal wellness tracker`))),
    h('div.grid.grid-2.settings-grid',
      card({ title: 'Privacy', icon: 'lock', subtitle: 'Built to keep your information yours' },
        h('ul.settings-privacy', PRIVACY_POINTS.map((p) => h('li',
          h('span.settings-privacy-icon', icon(p.icon, { size: 18 })),
          h('div', h('strong', p.title), h('p.settings-muted', p.text)))))),
      card({ title: 'Keyboard shortcuts', icon: 'zap', actions: button('Open', { variant: 'ghost', size: 'sm', onClick: () => showShortcutsHelp() }) },
        h('p.settings-muted', 'Press ? anywhere to bring this list up.'),
        shortcutsList())),
    card({ title: 'About this app', icon: 'info' },
      h('p', 'Wellness brings everyday wellbeing tracking together in one calm place. It is a static web app made of plain HTML, CSS and JavaScript, so it works offline once loaded and needs nothing installed.'),
      h('div.cluster.settings-feature-list', FEATURES.map((f) => h('span.badge.badge-neutral', f))),
      h('div.divider'),
      h('p.field-hint', 'Wellness is not a medical device and does not give medical advice. Talk to a qualified professional about health decisions.')),
  );
  container.appendChild(wrap);
  return () => {};
}

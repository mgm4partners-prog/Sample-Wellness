// Settings page: profile, appearance, units, goals, reminders, data and about.

import { h, mount } from '../core/dom.js';
import { pageHeader, tabs } from '../core/ui.js';
import { renderProfile } from './settings/profile.js';
import { renderAppearance } from './settings/appearance.js';
import { renderUnits } from './settings/units.js';
import { renderGoals } from './settings/goals.js';
import { renderReminders } from './settings/reminders.js';
import { renderData } from './settings/data.js';
import { renderAbout } from './settings/about.js';

const SECTIONS = [
  { id: 'profile', label: 'Profile', icon: 'user', render: renderProfile },
  { id: 'appearance', label: 'Appearance', icon: 'sun', render: renderAppearance },
  { id: 'units', label: 'Units', icon: 'ruler', render: renderUnits },
  { id: 'goals', label: 'Goals', icon: 'target', render: renderGoals },
  { id: 'reminders', label: 'Reminders', icon: 'bell', render: renderReminders },
  { id: 'data', label: 'Data', icon: 'download', render: renderData },
  { id: 'about', label: 'About', icon: 'info', render: renderAbout },
];

const findSection = (id) => SECTIONS.find((s) => s.id === id) || SECTIONS[0];

export default {
  id: 'settings',
  path: '/settings',
  title: 'Settings',
  icon: 'settings',
  section: 'System',
  order: 90,
  nav: true,
  render(root, ctx) {
    let active = findSection(ctx.query.tab).id;
    let sectionCleanup = null;
    const panel = h('div.settings-panel', { role: 'tabpanel', tabindex: '-1' });

    const showSection = (id) => {
      if (typeof sectionCleanup === 'function') {
        try { sectionCleanup(); } catch (e) { console.error(e); }
      }
      sectionCleanup = null;
      active = findSection(id).id;
      mount(panel);
      panel.setAttribute('aria-label', findSection(active).label);
      sectionCleanup = findSection(active).render(panel, ctx);
    };

    const selectTab = (id) => {
      showSection(id);
      history.replaceState(null, '', `#/settings?tab=${encodeURIComponent(id)}`);
    };

    const tabBar = tabs(SECTIONS.map(({ id, label, icon }) => ({ id, label, icon })), active, selectTab);
    tabBar.classList.add('settings-tabs');
    tabBar.setAttribute('aria-label', 'Settings sections');
    tabBar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      const buttons = Array.from(tabBar.querySelectorAll('.tab'));
      const idx = buttons.indexOf(document.activeElement);
      if (idx === -1) return;
      e.preventDefault();
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % buttons.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + buttons.length) % buttons.length;
      else if (e.key === 'Home') next = 0;
      else next = buttons.length - 1;
      buttons[next].focus();
      buttons[next].click();
    });

    root.append(
      pageHeader('Settings', 'Preferences, goals and your data. Everything is stored on this device only.'),
      tabBar,
      panel,
    );
    showSection(active);

    return () => {
      if (typeof sectionCleanup === 'function') sectionCleanup();
    };
  },
};

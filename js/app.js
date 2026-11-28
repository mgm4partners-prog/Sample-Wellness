// Application bootstrap: theme, navigation, router and background services.

import { h, qs, mount } from './core/dom.js';
import { icon } from './core/icons.js';
import * as router from './core/router.js';
import store from './core/store.js';
import pages, { SECTIONS } from './pages/index.js';
import { initAchievements } from './services/achievements.js';
import { initReminders } from './services/reminders.js';
import { initOnboarding } from './services/onboarding.js';

const ACCENTS = ['teal', 'blue', 'violet', 'rose', 'amber', 'green'];

function applyTheme() {
  const { theme, accent } = store.getSettings();
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  root.dataset.accent = ACCENTS.includes(accent) ? accent : 'teal';
  const btn = qs('#theme-toggle');
  if (btn) {
    const dark = isDark();
    mount(btn, icon(dark ? 'sun' : 'moon', { size: 18 }), h('span', dark ? 'Light mode' : 'Dark mode'));
  }
}

function isDark() {
  const t = store.getSettings().theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function buildNav() {
  const nav = qs('#nav');
  nav.innerHTML = '';
  for (const section of SECTIONS) {
    const items = pages.filter((p) => p.nav !== false && p.section === section).sort((a, b) => a.order - b.order);
    if (!items.length) continue;
    nav.appendChild(h('div.nav-section',
      h('div.nav-section-title', section),
      items.map((p) => h('a.nav-link', { href: '#' + p.path, dataset: { path: p.path } }, icon(p.icon, { size: 18 }), h('span', p.title)))));
  }
}

function highlightNav() {
  const path = router.currentPath();
  document.querySelectorAll('.nav-link').forEach((a) => {
    const p = a.dataset.path;
    const active = p === '/' ? path === '/' : path === p || path.startsWith(p + '/');
    a.classList.toggle('is-active', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

function setupSidebar() {
  const sidebar = qs('#sidebar');
  const scrim = qs('#sidebar-scrim');
  const btn = qs('#menu-btn');
  btn.appendChild(icon('menu', { size: 20 }));
  const setOpen = (open) => {
    sidebar.classList.toggle('is-open', open);
    scrim.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.addEventListener('click', () => setOpen(!sidebar.classList.contains('is-open')));
  scrim.addEventListener('click', () => setOpen(false));
  qs('#nav').addEventListener('click', (e) => { if (e.target.closest('.nav-link')) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
}

function setupTheme() {
  qs('#theme-toggle').addEventListener('click', () => {
    store.updateSettings({ theme: isDark() ? 'light' : 'dark' });
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  store.subscribe((c) => {
    if (c.type === 'settings') applyTheme();
    if (c.type === 'reset') { applyTheme(); router.refresh(); }
  });
  applyTheme();
}

function boot() {
  pages.forEach(router.register);
  buildNav();
  setupSidebar();
  setupTheme();
  router.onRoute('afterRender', () => {
    highlightNav();
    qs('#view').focus({ preventScroll: true });
  });
  router.start({ view: qs('#view'), actions: qs('#topbar-actions'), title: qs('#page-title'), fallback: '/' });
  try { initAchievements(); } catch (e) { console.error('Achievements failed to start', e); }
  try { initReminders(); } catch (e) { console.error('Reminders failed to start', e); }
  try { initOnboarding(); } catch (e) { console.error('Onboarding failed to start', e); }
}

boot();

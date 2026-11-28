// Today page: a customisable overview of every tracker for one day,
// with quick actions for the things people log most often.

import { h, mount, on } from '../core/dom.js';
import { subscribe, getSettings } from '../core/store.js';
import { today, greeting, formatDay, fromKey, addDays, WEEKDAYS_LONG, MONTHS_LONG } from '../core/dates.js';
import { icon } from '../core/icons.js';
import { button, dateStepper, emptyState, modal } from '../core/ui.js';
import { displayToMl, isImperial } from '../core/units.js';
import { buildDataset, habitSummary, hasAnyData, TRACKERS, trackerCount } from './insights/metrics.js';
import { resolveWidgetOrder, renderWidget } from './dashboard/widgets.js';
import { logWater, openMoodCheckin, openCustomizeWidgets } from './dashboard/actions.js';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const SHORTCUTS = [
  { keys: ['←', '→'], label: 'Previous / next day' },
  { keys: ['T'], label: 'Jump to today' },
  { keys: ['W'], label: 'Log a glass of water' },
  { keys: ['M'], label: 'Mood check-in' },
  { keys: ['C'], label: 'Customize widgets' },
  { keys: ['?'], label: 'Show this help' },
];

function initialDay(query) {
  const q = query && query.date;
  if (q && DAY_RE.test(q) && !isNaN(fromKey(q)) && q <= today()) return q;
  return today();
}

function longDate(day) {
  const d = fromKey(day);
  return `${WEEKDAYS_LONG[d.getDay()]}, ${MONTHS_LONG[d.getMonth()]} ${d.getDate()}`;
}

function waterStepMl() {
  return Math.round(isImperial() ? displayToMl(8) : 250);
}

/* ---------------------------------------------------------------- Header */

function headline(settings, day, ds) {
  const name = (settings.name || '').trim();
  const isToday = day === today();
  const title = isToday ? `${greeting()}${name ? `, ${name}` : ''}` : longDate(day);
  const { done, total } = habitSummary(ds, day);
  const logged = TRACKERS.filter((t) => trackerCount(ds, t, day) > 0).length;
  const parts = [];
  if (isToday) parts.push(longDate(day));
  if (total) parts.push(`${done} of ${total} habits done`);
  parts.push(logged ? `${logged} tracker${logged === 1 ? '' : 's'} logged` : 'nothing logged yet');
  return { title, subtitle: parts.join(' · ') };
}

function renderHeader(state) {
  const { settings, day, ds } = state;
  const { title, subtitle } = headline(settings, day, ds);
  return h('div.page-header.dash-header',
    h('div.page-header-text',
      h('h2.page-title', title),
      h('p.page-subtitle', subtitle)),
    h('div.page-header-actions', dateStepper(day, state.setDay)));
}

function renderQuickBar(state) {
  const { day } = state;
  const step = waterStepMl();
  const label = isImperial() ? '+8 oz water' : '+250 ml water';
  return h('nav.dash-quickbar', { 'aria-label': 'Quick actions' },
    button(label, { variant: 'soft', icon: 'droplet', onClick: () => logWater(day, step), attrs: { 'aria-keyshortcuts': 'W' } }),
    button('Mood check-in', { variant: 'soft', icon: 'smile', onClick: () => openMoodCheckin(day), attrs: { 'aria-keyshortcuts': 'M' } }),
    h('a.btn.btn-soft', { href: '#/journal' }, icon('book', { size: 18 }), h('span', 'Journal')),
    h('a.btn.btn-soft', { href: '#/workouts' }, icon('dumbbell', { size: 18 }), h('span', 'Workout')),
    h('a.btn.btn-soft', { href: '#/nutrition' }, icon('utensils', { size: 18 }), h('span', 'Meal')),
    h('a.btn.btn-soft', { href: '#/mindfulness' }, icon('leaf', { size: 18 }), h('span', 'Breathe')));
}

function pastDayBanner(state) {
  if (state.day === today()) return null;
  return h('div.callout.dash-past-banner', { role: 'status' },
    icon('calendar', { size: 18 }),
    h('span', `You are viewing ${formatDay(state.day)}. Quick actions log to this day.`),
    button('Back to today', { variant: 'ghost', size: 'sm', onClick: () => state.setDay(today()) }));
}

/* ---------------------------------------------------------------- Welcome (no data yet) */

const STARTERS = [
  { href: '#/habits', icon: 'habits', title: 'Build a habit', text: 'Pick one small daily action.' },
  { href: '#/mood', icon: 'smile', title: 'Check in', text: 'Notice how you feel today.' },
  { href: '#/water', icon: 'droplet', title: 'Drink water', text: 'Log your first glass.' },
  { href: '#/sleep', icon: 'moon', title: 'Log sleep', text: 'Record last night\'s rest.' },
  { href: '#/workouts', icon: 'dumbbell', title: 'Move', text: 'Track a walk or workout.' },
  { href: '#/settings', icon: 'settings', title: 'Set goals', text: 'Tune targets to suit you.' },
];

function welcomeCard(settings) {
  return h('section.card.is-accent.dash-welcome', { 'aria-labelledby': 'dash-welcome-title' },
    h('div.card-body',
      h('h3#dash-welcome-title', `Welcome${settings.name ? `, ${settings.name}` : ''}! Let's set up your day.`),
      h('p.dash-muted', 'Everything you log stays on this device. Start with any tracker below; this page fills in as you go.'),
      h('div.dash-starters', STARTERS.map((s) => h('a.dash-starter', { href: s.href },
        h('span.dash-starter-icon', icon(s.icon, { size: 20 })),
        h('strong', s.title),
        h('small', s.text))))));
}

/* ---------------------------------------------------------------- Widgets */

function renderWidgets(state) {
  const order = resolveWidgetOrder(state.settings);
  if (!order.length) {
    return h('div.card', emptyState({
      icon: 'grid', title: 'All widgets are hidden', text: 'Choose which cards to show on your Today page.',
      action: button('Customize', { variant: 'primary', icon: 'settings', onClick: () => openCustomizeWidgets(state.settings) }),
    }));
  }
  const ctx = {
    ds: state.ds,
    day: state.day,
    settings: state.settings,
    isToday: state.day === today(),
    setDay: state.setDay,
    state: state.widgetState,
    refresh: state.render,
  };
  return h('div.dash-grid', order.map((id) => renderWidget(id, ctx)));
}

/* ---------------------------------------------------------------- Shortcuts */

function openShortcutHelp() {
  modal({
    title: 'Keyboard shortcuts',
    size: 'sm',
    body: h('dl.dash-shortcuts', SHORTCUTS.map((s) => [
      h('dt', s.keys.map((k) => h('kbd', k))),
      h('dd', s.label),
    ])),
  });
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return el.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function bindShortcuts(state) {
  return on(document, 'keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e.target) || document.body.classList.contains('has-modal')) return;
    const key = e.key;
    if (key === 'ArrowLeft') state.setDay(addDays(state.day, -1));
    else if (key === 'ArrowRight') { if (state.day < today()) state.setDay(addDays(state.day, 1)); }
    else if (key === 't' || key === 'T') state.setDay(today());
    else if (key === 'w' || key === 'W') logWater(state.day, waterStepMl());
    else if (key === 'm' || key === 'M') openMoodCheckin(state.day);
    else if (key === 'c' || key === 'C') openCustomizeWidgets(state.settings);
    else if (key === '?') openShortcutHelp();
    else return;
    e.preventDefault();
  });
}

/* ---------------------------------------------------------------- Focus preservation */

/** Remember which control had focus so keyboard users keep their place after a re-render. */
function captureFocus(root) {
  const el = document.activeElement;
  if (!el || !root.contains(el)) return null;
  const label = el.getAttribute('aria-label');
  const widget = el.closest('.dash-widget');
  return { label, text: el.textContent, widget: widget && widget.className };
}

function restoreFocus(root, saved) {
  if (!saved) return;
  const candidates = Array.from(root.querySelectorAll('button, a[href]'));
  const match = (saved.label && candidates.find((c) => c.getAttribute('aria-label') === saved.label))
    || candidates.find((c) => c.textContent === saved.text && c.closest('.dash-widget')?.className === saved.widget);
  if (match) match.focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- Page */

export default {
  id: 'dashboard',
  path: '/',
  title: 'Today',
  icon: 'dashboard',
  section: 'Overview',
  order: 1,
  nav: true,
  render(root, ctx) {
    const state = {
      day: initialDay(ctx.query),
      settings: getSettings(),
      ds: null,
      widgetState: { quoteOffset: 0 },
      setDay: null,
      render: null,
    };
    let frame = 0;
    let lastToday = today();

    state.render = () => {
      const saved = captureFocus(root);
      state.settings = getSettings();
      state.ds = buildDataset();
      mount(root,
        renderHeader(state),
        pastDayBanner(state),
        renderQuickBar(state),
        !hasAnyData(state.ds) && welcomeCard(state.settings),
        renderWidgets(state),
        h('p.dash-footnote', h('button.dash-link-btn', { type: 'button', onclick: openShortcutHelp }, icon('help', { size: 14 }), 'Keyboard shortcuts')));
      restoreFocus(root, saved);
    };

    state.setDay = (key) => {
      if (!key || !DAY_RE.test(key)) return;
      const next = key > today() ? today() : key;
      if (next === state.day) return;
      state.day = next;
      state.widgetState.quoteOffset = 0;
      state.render();
    };

    const scheduleRender = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(state.render);
    };

    ctx.setActions(
      button('Customize', { variant: 'ghost', size: 'sm', icon: 'grid', onClick: () => openCustomizeWidgets(getSettings()), attrs: { 'aria-keyshortcuts': 'C' } }),
    );

    state.render();

    const unsubscribe = subscribe((change) => {
      if (change.type === 'error') return;
      scheduleRender();
    });
    const offKeys = bindShortcuts(state);
    // Roll forward at midnight when the page is left open on "today".
    const timer = setInterval(() => {
      const t = today();
      if (t !== lastToday) {
        const wasToday = state.day === lastToday;
        lastToday = t;
        if (wasToday) state.day = t;
        state.render();
      }
    }, 60000);

    return () => {
      unsubscribe();
      offKeys();
      clearInterval(timer);
      cancelAnimationFrame(frame);
    };
  },
};

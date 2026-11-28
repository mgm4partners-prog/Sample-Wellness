// Habits page: daily check-ins, weekly grid, management, archive and per-habit detail.

import { h, mount, on } from '../core/dom.js';
import store from '../core/store.js';
import { button, tabs, chip, searchBox } from '../core/ui.js';
import { today, addDays, startOfWeek } from '../core/dates.js';
import { HABIT_CATEGORIES, activeHabits, archivedHabits, buildLogIndex, dayProgress, toggleDay } from './habits/model.js';
import { openHabitForm } from './habits/form.js';
import { openTemplateGallery } from './habits/templates.js';
import { renderToday } from './habits/today.js';
import { renderWeek } from './habits/week.js';
import { renderManage, renderArchived } from './habits/manage.js';
import { renderHabitDetail } from './habits/detail.js';
import { celebrate, preserveFocus, isTyping } from './habits/shared.js';

const TABS = [
  { id: 'today', label: 'Today', icon: 'check' },
  { id: 'week', label: 'Week', icon: 'calendar' },
  { id: 'manage', label: 'All habits', icon: 'list' },
  { id: 'archived', label: 'Archived', icon: 'download' },
];

const CATEGORY_KEY = 'wellness.habits.category';
const TAB_KEY = 'wellness.habits.tab';

function readPref(key, fallback) {
  try { return sessionStorage.getItem(key) || fallback; } catch { return fallback; }
}

function writePref(key, value) {
  try { sessionStorage.setItem(key, value); } catch { /* storage unavailable: preference is not kept */ }
}

function weekStartSetting() {
  return Number(store.setting('weekStart')) === 0 ? 0 : 1;
}

export default {
  id: 'habits',
  path: '/habits',
  title: 'Habits',
  icon: 'habits',
  section: 'Build',
  order: 10,
  nav: true,
  render(root, ctx) {
    if (ctx.query.id) return renderHabitDetail(root, ctx, ctx.query.id);

    const validTab = (t) => TABS.some((x) => x.id === t);
    const state = {
      tab: validTab(ctx.query.tab) ? ctx.query.tab : readPref(TAB_KEY, 'today'),
      category: readPref(CATEGORY_KEY, 'all'),
      query: '',
      date: today(),
      weekStart: startOfWeek(today(), weekStartSetting()),
      shortcutOrder: [],
    };
    if (!validTab(state.tab)) state.tab = 'today';

    const openDetail = (habit) => ctx.navigate(`/habits?id=${encodeURIComponent(habit.id)}`);
    const createButton = () => button('New habit', { variant: 'primary', icon: 'plus', onClick: () => openHabitForm() });

    ctx.setActions(
      button('Ideas', { variant: 'ghost', icon: 'sparkles', onClick: () => openTemplateGallery(), attrs: { 'aria-label': 'Browse habit ideas' } }),
      createButton(),
    );

    const subtitleEl = h('p.page-subtitle');
    const filtersEl = h('div.habits-filters');
    const bodyEl = h('div.habits-body', { role: 'tabpanel' });

    function filtered(list) {
      const q = state.query.toLowerCase();
      return list.filter((hb) => (state.category === 'all' || hb.category === state.category)
        && (!q || hb.name.toLowerCase().includes(q)));
    }

    function renderSubtitle() {
      const habits = activeHabits();
      if (!habits.length) {
        subtitleEl.textContent = 'Small actions, repeated daily. Start with one habit.';
        return;
      }
      const p = dayProgress(habits, today(), buildLogIndex());
      subtitleEl.textContent = p.scheduled
        ? `${p.done} of ${p.scheduled} done today · ${habits.length} active habit${habits.length === 1 ? '' : 's'}`
        : `Nothing scheduled today · ${habits.length} active habit${habits.length === 1 ? '' : 's'}`;
    }

    function renderFilters() {
      if (state.tab === 'archived') { mount(filtersEl); return; }
      const habits = activeHabits();
      const used = new Set(habits.map((hb) => hb.category));
      if (state.category !== 'all' && !used.has(state.category)) state.category = 'all';
      const cats = HABIT_CATEGORIES.filter((c) => used.has(c.value));
      const count = (cat) => habits.filter((hb) => hb.category === cat).length;
      mount(filtersEl,
        cats.length > 1 && h('div.pill-row', { role: 'group', 'aria-label': 'Filter by category' },
          chip(`All ${habits.length}`, { active: state.category === 'all', onClick: () => setCategory('all') }),
          cats.map((c) => chip(`${c.label} ${count(c.value)}`, { active: state.category === c.value, onClick: () => setCategory(c.value) }))),
        state.tab === 'manage' && habits.length > 5 && searchBox((v) => { state.query = v; renderBody(); }, { placeholder: 'Search habits…', value: state.query }));
    }

    function renderBody() {
      preserveFocus(bodyEl, () => {
        const active = activeHabits();
        const list = filtered(active);
        state.shortcutOrder = [];
        if (state.tab === 'today') {
          state.shortcutOrder = renderToday(bodyEl, {
            habits: list,
            date: state.date,
            onDateChange: (d) => { state.date = d > today() ? today() : d; renderBody(); },
            onOpen: openDetail,
            onCreate: createButton(),
          });
        } else if (state.tab === 'week') {
          renderWeek(bodyEl, {
            habits: list,
            weekStart: state.weekStart,
            onWeekChange: (ws) => { state.weekStart = ws || startOfWeek(today(), weekStartSetting()); renderBody(); },
            onOpen: openDetail,
            onCreate: createButton(),
          });
        } else if (state.tab === 'manage') {
          renderManage(bodyEl, { habits: list, allActive: active, onOpen: openDetail, onCreate: createButton() });
        } else {
          renderArchived(bodyEl, { habits: archivedHabits(), onOpen: openDetail });
        }
      });
    }

    function setCategory(cat) {
      state.category = cat;
      writePref(CATEGORY_KEY, cat);
      renderFilters();
      renderBody();
    }

    function setTab(id) {
      state.tab = id;
      writePref(TAB_KEY, id);
      renderFilters();
      renderBody();
    }

    function renderAll() {
      renderSubtitle();
      renderFilters();
      renderBody();
    }

    function onKey(e) {
      if (e.defaultPrevented || isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.body.classList.contains('has-modal')) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        openHabitForm();
        return;
      }
      if (state.tab !== 'today') return;
      if (/^[1-9]$/.test(e.key)) {
        const habit = state.shortcutOrder[Number(e.key) - 1];
        if (!habit) return;
        e.preventDefault();
        if (habit.kind === 'count') {
          bodyEl.querySelector(`[data-focus="plus-${CSS.escape(habit.id)}"]`)?.click();
        } else {
          celebrate(habit, toggleDay(habit, state.date), state.date);
        }
      } else if (e.key === 'ArrowLeft') {
        state.date = addDays(state.date, -1);
        renderBody();
      } else if (e.key === 'ArrowRight' && state.date < today()) {
        state.date = addDays(state.date, 1);
        renderBody();
      }
    }

    mount(root,
      h('div.page-header',
        h('div.page-header-text', h('h2.page-title', 'Habits'), subtitleEl)),
      tabs(TABS, state.tab, setTab),
      filtersEl,
      bodyEl);
    renderAll();

    const unsubscribe = store.subscribe((change) => {
      if (change.type === 'reset' || change.type === 'settings' || change.collection === 'habits' || change.collection === 'habitLogs') {
        renderAll();
      }
    });
    const offKey = on(document, 'keydown', onKey);
    const offMidnight = scheduleMidnightRefresh(() => {
      if (state.date === addDays(today(), -1)) state.date = today();
      renderAll();
    });

    return () => {
      unsubscribe();
      offKey();
      offMidnight();
    };
  },
};

/** Re-render when the day rolls over so "today" stays correct for long-open tabs. */
function scheduleMidnightRefresh(fn) {
  let timer;
  const arm = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    timer = setTimeout(() => { fn(); arm(); }, next - now);
  };
  arm();
  return () => clearTimeout(timer);
}

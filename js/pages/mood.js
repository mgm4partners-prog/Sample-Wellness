// Mood page: multiple daily check-ins, timeline, history, calendar and insights.

import { h, mount, on, debounce } from '../core/dom.js';
import { pageHeader, tabs, card, button, segmented, statTile } from '../core/ui.js';
import store from '../core/store.js';
import { today, addDays, lastNDays, startOfMonth, relativeDay, formatDay, WEEKDAYS_SHORT, weekday } from '../core/dates.js';
import { round, streaks } from '../core/stats.js';
import { moodLevel } from '../data/emotions.js';
import { createCheckinForm } from './mood/checkin.js';
import { timeline, historyView, moodFace } from './mood/entries.js';
import { calendarView } from './mood/calendar.js';
import { insightsView } from './mood/insights.js';
import { RANGE_PRESETS, allMoods, moodsOn, moodsInRange, resolveRange, avgOf, loggedDays } from './mood/model.js';

const TABS = [
  { id: 'today', label: 'Today', icon: 'smile' },
  { id: 'history', label: 'History', icon: 'list' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'insights', label: 'Insights', icon: 'chart' },
];

const isTyping = (el) => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

function createState(query) {
  return {
    tab: TABS.some((t) => t.id === query.tab) ? query.tab : 'today',
    range: { preset: '30', from: addDays(today(), -29), to: today() },
    history: { query: '', levels: new Set(), limitDays: 14 },
    calendar: { month: startOfMonth(today()), selected: today() },
    insights: { metric: 'score' },
    editing: null,
    returnTab: null,
    newDate: today(),
  };
}

/* ------------------------------------------------------------------ Today tab */

function todaySummary(entries) {
  const avg = avgOf(entries, 'score');
  const lv = moodLevel(avg);
  const energy = avgOf(entries, 'energy');
  const stress = avgOf(entries, 'stress');
  return h('div.mood-today-summary',
    moodFace(avg, { size: 'xl' }),
    h('div.mood-today-text',
      h('strong', lv ? `${lv.label} overall` : 'No check-ins yet'),
      h('span.mood-muted', entries.length
        ? `${entries.length} check-in${entries.length === 1 ? '' : 's'} · average ${round(avg, 1)}`
        : 'How is today going so far?'),
      (energy != null || stress != null) && h('span.mood-muted',
        [energy != null && `Energy ${round(energy, 1)}`, stress != null && `Stress ${round(stress, 1)}`].filter(Boolean).join(' · '))));
}

function weekStrip(onPick) {
  const days = lastNDays(7);
  const entries = allMoods().filter((m) => m.date >= days[0]);
  return h('div.mood-week', { role: 'list', 'aria-label': 'Last 7 days' }, days.map((d) => {
    const list = entries.filter((e) => e.date === d);
    const avg = avgOf(list, 'score');
    const lv = moodLevel(avg);
    return h('button', {
      type: 'button', role: 'listitem', class: ['mood-week-day', d === today() && 'is-today', lv && 'has-mood'],
      style: lv ? { '--level-color': lv.color } : null,
      'aria-label': `${formatDay(d)}: ${lv ? `${lv.label}, ${list.length} check-ins` : 'no check-ins'}`,
      onclick: () => onPick(d),
    },
    h('span.mood-week-wd', WEEKDAYS_SHORT[weekday(d)]),
    h('span.mood-week-emoji', { 'aria-hidden': 'true' }, lv ? lv.emoji : '·'),
    h('span.mood-week-num', String(Number(d.slice(8)))));
  }));
}

function streakTiles() {
  const days = loggedDays(allMoods());
  const { current, longest } = streaks(days);
  const last30 = moodsInRange({ from: addDays(today(), -29), to: today() });
  return h('div.grid.grid-3.keep-2.mood-today-tiles',
    statTile({ label: 'Streak', value: current, unit: current === 1 ? 'day' : 'days', icon: 'flame', hint: `Longest: ${longest}` }),
    statTile({ label: '30-day average', value: last30.length ? round(avgOf(last30, 'score'), 1) : '—', icon: 'smile', hint: `${last30.length} check-ins` }),
    statTile({ label: 'Total check-ins', value: allMoods().length, icon: 'checkCircle', hint: days.length ? `Since ${formatDay(days[0])}` : 'Start today' }));
}

/* ------------------------------------------------------------------ Range toolbar */

function rangeToolbar(state, onChange) {
  const keys = resolveRange(state.range);
  const custom = state.range.preset === 'custom';
  return h('div.mood-range',
    h('div.mood-range-presets', segmented(RANGE_PRESETS, state.range.preset, (preset) => onChange({ preset }), { name: 'mood-range' })),
    custom && h('div.mood-range-custom',
      h('label', h('span', 'From'), h('input.input', { type: 'date', value: keys.from, max: today(), onchange: (e) => e.target.value && onChange({ from: e.target.value }) })),
      h('label', h('span', 'To'), h('input.input', { type: 'date', value: keys.to, max: today(), onchange: (e) => e.target.value && onChange({ to: e.target.value }) }))),
    h('span.mood-range-label.mood-muted', `${formatDay(keys.from)} – ${formatDay(keys.to)}`));
}

/* ------------------------------------------------------------------ Page */

export default {
  id: 'mood',
  path: '/mood',
  title: 'Mood',
  icon: 'smile',
  section: 'Mind',
  order: 20,
  nav: true,
  render(root, ctx) {
    const state = createState(ctx.query || {});
    const header = h('div');
    const tabBar = h('div');
    const content = h('div.mood-content');
    let formApi = null;

    root.append(header, tabBar, content);

    function ensureForm() {
      if (formApi) return formApi;
      formApi = createCheckinForm({
        entry: state.editing,
        date: state.newDate,
        onSaved: (record) => {
          const back = state.returnTab;
          state.editing = null;
          state.returnTab = null;
          state.newDate = today();
          formApi = null;
          if (back) {
            if (back === 'calendar') state.calendar = { month: startOfMonth(record.date), selected: record.date };
            setTab(back);
          } else renderContent();
        },
        onCancel: () => {
          const back = state.returnTab;
          state.editing = null;
          state.returnTab = null;
          formApi = null;
          if (back) setTab(back); else renderContent();
        },
      });
      return formApi;
    }

    function startEdit(entry) {
      state.returnTab = state.tab === 'today' ? null : state.tab;
      state.editing = entry;
      formApi = null;
      setTab('today');
      focusForm();
    }

    function startNew(dateKey = today(), { returnTo = null } = {}) {
      state.editing = null;
      state.newDate = dateKey;
      state.returnTab = returnTo;
      formApi = null;
      setTab('today');
      focusForm();
    }

    function focusForm() {
      requestAnimationFrame(() => {
        const formCard = content.querySelector('.mood-form-card');
        if (formCard) formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        formApi && formApi.focus();
      });
    }

    function renderHeader() {
      const entries = moodsOn(today());
      const avg = avgOf(entries, 'score');
      const subtitle = entries.length
        ? `${entries.length} check-in${entries.length === 1 ? '' : 's'} today · ${moodLevel(avg).emoji} ${round(avg, 1)} average`
        : 'Track how you feel through the day and discover what shapes it.';
      mount(header, pageHeader('Mood', subtitle));
    }

    function renderTabs() {
      mount(tabBar, tabs(TABS, state.tab, setTab));
    }

    function setTab(id) {
      state.tab = id;
      renderTabs();
      renderContent();
    }

    function renderToday() {
      const form = ensureForm();
      const entries = moodsOn(today());
      const isEdit = !!state.editing;
      const formTitle = isEdit ? 'Edit check-in' : state.newDate !== today() ? `Check in for ${relativeDay(state.newDate).toLowerCase()}` : 'New check-in';
      return h('div.mood-today',
        h('div.mood-today-main',
          card({ title: formTitle, subtitle: isEdit ? formatDay(state.editing.date) : 'Shortcut: press 1–5 to pick a mood', icon: isEdit ? 'edit' : 'plus', className: 'mood-form-card' }, form.el)),
        h('div.mood-today-side',
          card({ title: 'Today', icon: 'sun' }, todaySummary(entries), timeline(entries, { onEdit: startEdit, onAdd: () => startNew() })),
          card({ title: 'This week', subtitle: 'Tap a day to open it in the calendar', icon: 'calendar' }, weekStrip((d) => {
            state.calendar = { month: startOfMonth(d), selected: d };
            setTab('calendar');
          })),
          streakTiles()));
    }

    function renderHistory(opts = {}) {
      const keys = resolveRange(state.range);
      const view = h('div.mood-history-wrap',
        rangeToolbar(state, updateRange),
        historyView(moodsInRange(keys), {
          state: state.history,
          onState: (patch, o = {}) => { Object.assign(state.history, patch); renderContent(o); },
          onEdit: startEdit,
        }));
      if (opts.keepFocus) {
        requestAnimationFrame(() => {
          const input = content.querySelector('.mood-history-toolbar input[type="search"]');
          if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
        });
      }
      return view;
    }

    function renderCalendar(opts = {}) {
      const view = calendarView({
        state: state.calendar,
        weekStart: store.setting('weekStart') ?? 1,
        onState: (patch, o = {}) => { Object.assign(state.calendar, patch); renderContent(o); },
        onEdit: startEdit,
        onAddFor: (day) => startNew(day, { returnTo: 'calendar' }),
      });
      if (opts.focusCell) {
        requestAnimationFrame(() => {
          const cell = content.querySelector(`.mood-cal-cell[data-key="${state.calendar.selected}"]`);
          cell && cell.focus();
        });
      }
      return view;
    }

    function renderInsights() {
      const keys = resolveRange(state.range);
      return h('div.mood-insights-wrap',
        rangeToolbar(state, updateRange),
        insightsView({
          entries: moodsInRange(keys),
          rangeKeys: keys,
          weekStart: store.setting('weekStart') ?? 1,
          state: state.insights,
          onState: (patch) => { Object.assign(state.insights, patch); renderContent(); },
        }));
    }

    function updateRange(patch) {
      const current = resolveRange(state.range);
      state.range = { ...state.range, from: current.from, to: current.to, ...patch };
      state.history.limitDays = 14;
      renderContent();
    }

    function renderContent(opts = {}) {
      const renderers = { today: renderToday, history: renderHistory, calendar: renderCalendar, insights: renderInsights };
      mount(content, renderers[state.tab](opts));
    }

    function renderAll() {
      renderHeader();
      renderTabs();
      renderContent();
    }

    const debouncedRefresh = debounce(() => {
      renderHeader();
      renderContent();
    }, 30);

    const unsubscribe = store.subscribe((change) => {
      if (change.type === 'reset' || change.type === 'settings' || change.collection === 'moods') {
        if (change.type === 'reset') { state.editing = null; formApi = null; }
        debouncedRefresh();
      }
    });

    const offKeys = on(document, 'keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(document.activeElement) || document.body.classList.contains('has-modal')) return;
      if (/^[1-5]$/.test(e.key)) {
        e.preventDefault();
        if (state.tab !== 'today') setTab('today');
        ensureForm().setScore(Number(e.key));
        focusForm();
      } else if (e.key === 'n') {
        e.preventDefault();
        startNew();
      }
    });

    ctx.setActions(button('Check in', { variant: 'primary', icon: 'plus', onClick: () => startNew() }));
    renderAll();

    return () => {
      unsubscribe();
      offKeys();
    };
  },
};

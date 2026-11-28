// Sleep page: log nights, see last-night summary, debt, consistency, trends and tag insights.

import { h, mount } from '../core/dom.js';
import { subscribe, getSettings, updateSettings } from '../core/store.js';
import { toTime, formatDuration } from '../core/dates.js';
import { pageHeader, tabs, button, formModal, field, input, toast } from '../core/ui.js';
import { allNights, recentNights } from './sleep/model.js';
import { openSleepForm, deleteNight } from './sleep/form.js';
import { calculatorCard } from './sleep/calculator.js';
import {
  lastNightCard, statsRow, debtCard, tipsCard, rangeControl, durationChartCard, timesChartCard,
  qualityChartCard, weekdayCard, tagImpactCard, patternsCard, consistencyCard, historyCard,
} from './sleep/views.js';

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'moon' },
  { id: 'trends', label: 'Trends', icon: 'chart' },
  { id: 'insights', label: 'Insights', icon: 'sparkles' },
  { id: 'history', label: 'History', icon: 'list' },
];

function openGoalForm() {
  const current = Number(getSettings().sleepGoalHours) || 8;
  formModal({
    title: 'Sleep goal',
    size: 'sm',
    fields: [field('Hours per night', input('hours', { type: 'number', value: current, min: 4, max: 12, step: 0.25, required: true }), { hint: 'Most adults do well with 7 to 9 hours.' })],
    onSubmit: ({ hours }) => {
      if (hours == null || hours < 4 || hours > 12) return 'Choose a goal between 4 and 12 hours.';
      updateSettings({ sleepGoalHours: hours });
      toast(`Sleep goal set to ${formatDuration(hours * 60)}`, { tone: 'success' });
      return true;
    },
  });
}

function renderOverview(nights, state) {
  return [
    statsRow(nights),
    h('div.grid.grid-3.sleep-overview',
      h('div.span-2.stack', lastNightCard(nights[0], { onLog: () => openSleepForm(), onEdit: openSleepForm }), debtCard(nights)),
      h('div.stack', calculatorCard(state), tipsCard(nights))),
  ];
}

function renderTrends(nights, state, rerender) {
  const inRange = recentNights(state.range, undefined, nights);
  return [
    h('div.between.sleep-toolbar',
      h('p.sleep-muted', `${inRange.length} night${inRange.length === 1 ? '' : 's'} logged in the last ${state.range} days`),
      rangeControl(state.range, (v) => { state.range = v; rerender(); })),
    h('div.stack',
      durationChartCard(nights, state.range),
      h('div.grid.grid-2', timesChartCard(nights, state.range), weekdayCard(recentNights(Math.max(state.range, 28), undefined, nights))),
      qualityChartCard(nights, state.range)),
  ];
}

function renderInsights(nights) {
  return h('div.grid.grid-2.sleep-insights',
    h('div.span-2', tagImpactCard(nights)),
    patternsCard(nights),
    consistencyCard(nights));
}

function renderHistory(nights, state, rerender) {
  return historyCard(nights, state.filters, {
    onFilter: (patch) => {
      const keepLimit = 'limit' in patch;
      state.filters = { ...state.filters, ...patch, limit: keepLimit ? patch.limit : 30 };
      rerender();
      if ('query' in patch) {
        const box = document.querySelector('.view-sleep .sleep-history-controls input[type="search"]');
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      }
    },
    onEdit: openSleepForm,
    onDelete: deleteNight,
    onLog: () => openSleepForm(),
  });
}

export default {
  id: 'sleep',
  path: '/sleep',
  title: 'Sleep',
  icon: 'moon',
  section: 'Body',
  order: 30,
  nav: true,
  render(root, ctx) {
    const state = {
      tab: TABS.some((t) => t.id === ctx.query?.tab) ? ctx.query.tab : 'overview',
      range: 14,
      filters: { tag: null, minQuality: 0, query: '', limit: 30 },
      calcMode: 'wake',
      calcWake: '07:00',
      calcBed: toTime(),
      calcBedTouched: false,
      calcLatency: null,
    };

    ctx.setActions(
      button('Goal', { variant: 'ghost', icon: 'target', size: 'sm', onClick: openGoalForm, attrs: { 'aria-label': 'Change sleep goal' } }),
      button('Log sleep', { variant: 'primary', icon: 'plus', size: 'sm', onClick: () => openSleepForm() }),
    );

    const subtitle = h('p.page-subtitle');
    const content = h('div.sleep-content', { role: 'tabpanel' });

    const updateSubtitle = () => {
      const goal = Number(getSettings().sleepGoalHours) || 8;
      subtitle.textContent = `Goal: ${formatDuration(goal * 60)} per night · times are filed under the day you wake up`;
    };

    const draw = () => {
      const nights = allNights();
      updateSubtitle();
      if (state.tab === 'overview') mount(content, renderOverview(nights, state));
      else if (state.tab === 'trends') mount(content, renderTrends(nights, state, draw));
      else if (state.tab === 'insights') mount(content, renderInsights(nights));
      else mount(content, renderHistory(nights, state, draw));
    };

    const header = pageHeader('Sleep');
    header.querySelector('.page-header-text').appendChild(subtitle);

    mount(root,
      header,
      tabs(TABS, state.tab, (id) => { state.tab = id; draw(); }),
      content);
    draw();

    const unsubscribe = subscribe((change) => {
      if (change.type === 'settings' || change.type === 'reset' || change.collection === 'sleep') draw();
    });
    return unsubscribe;
  },
};

// Body page: measurements with unit conversion, trends, BMI, waist-to-hip ratio and blood pressure.

import { h, mount } from '../core/dom.js';
import { subscribe, getSettings } from '../core/store.js';
import { pageHeader, button } from '../core/ui.js';
import { fmtLength, fmtWeight } from '../core/units.js';
import { allEntries, METRIC_MAP } from './body/model.js';
import { openEntryForm, deleteEntry, openProfileForm } from './body/form.js';
import { latestGrid, weightCard, bmiCard, waistHipCard, bpCard, activityCard, metricChartCard, historyCard } from './body/views.js';

function profileText() {
  const { heightCm, weightGoalKg } = getSettings();
  const parts = [];
  parts.push(heightCm ? `Height ${fmtLength(heightCm)}` : 'Height not set');
  if (weightGoalKg) parts.push(`goal ${fmtWeight(weightGoalKg)}`);
  return parts.join(' · ');
}

export default {
  id: 'body',
  path: '/body',
  title: 'Body',
  icon: 'scale',
  section: 'Body',
  order: 34,
  nav: true,
  render(root, ctx) {
    const state = {
      weightRange: 90,
      metric: METRIC_MAP[ctx.query?.metric] ? ctx.query.metric : 'weightKg',
      metricRange: 90,
      historyFilter: 'all',
      historyLimit: 20,
    };

    const logWith = (focus) => openEntryForm(null, { focus: typeof focus === 'string' ? focus : null });

    ctx.setActions(
      button('Profile', { variant: 'ghost', icon: 'user', size: 'sm', onClick: openProfileForm, attrs: { 'aria-label': 'Edit height and weight goal' } }),
      button('Log', { variant: 'primary', icon: 'plus', size: 'sm', onClick: () => logWith(), attrs: { 'aria-label': 'Log measurements' } }),
    );

    const header = pageHeader('Body');
    const subtitle = h('p.page-subtitle');
    header.querySelector('.page-header-text').appendChild(subtitle);

    const latestSlot = h('div.body-slot');
    const mainGrid = h('div.grid.grid-3.body-main');
    const explorerSlot = h('div.body-slot');
    const historySlot = h('div.body-slot');

    const handlers = {
      onLog: logWith,
      onProfile: openProfileForm,
      onSelect: (key) => {
        state.metric = key;
        drawExplorer();
        explorerSlot.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      onRange: (v) => { state.weightRange = v; drawMain(); },
    };

    function drawLatest(entries) {
      mount(latestSlot, latestGrid(entries, handlers));
    }

    function drawMain(entries = allEntries()) {
      const side = [bmiCard(entries, handlers), waistHipCard(entries, handlers)];
      mount(mainGrid,
        h('div.span-2.stack', weightCard(entries, state, handlers), bpCard(entries, handlers)),
        h('div.stack', side, activityCard(entries)));
    }

    function drawExplorer(entries = allEntries()) {
      mount(explorerSlot, metricChartCard(entries, state, {
        onMetric: (key) => { state.metric = key; drawExplorer(); },
        onRange: (v) => { state.metricRange = v; drawExplorer(); },
      }));
    }

    function drawHistory(entries = allEntries()) {
      mount(historySlot, historyCard(entries, state, {
        onEdit: (e) => openEntryForm(e),
        onDelete: deleteEntry,
        onFilter: (value) => { state.historyFilter = value; state.historyLimit = 20; drawHistory(); },
        onMore: () => { state.historyLimit += 20; drawHistory(); },
        onLog: logWith,
      }));
    }

    function drawAll() {
      const entries = allEntries();
      subtitle.textContent = profileText();
      drawLatest(entries);
      drawMain(entries);
      drawExplorer(entries);
      drawHistory(entries);
    }

    mount(root, header, latestSlot, mainGrid, explorerSlot, historySlot);
    drawAll();

    return subscribe((change) => {
      if (change.type === 'settings' || change.type === 'reset' || change.collection === 'body') drawAll();
    });
  },
};

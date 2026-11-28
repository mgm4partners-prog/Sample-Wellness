// Water page: progress ring, quick add, today's log, goal tools and intake charts.

import { h, mount } from '../core/dom.js';
import { subscribe } from '../core/store.js';
import { today } from '../core/dates.js';
import { pageHeader, button } from '../core/ui.js';
import { fmtVolume } from '../core/units.js';
import { goalMl } from './water/model.js';
import { quickAdd, deleteEntry, openEntryForm, openGoalForm, applySuggestedGoal } from './water/forms.js';
import { progressCard, logCard, goalCard, streakTiles, historyChartCard, hourlyCard, breakdownCard } from './water/views.js';

const DRINK_KEY = 'wellness.water.lastDrink';

function loadDrink() {
  try { return localStorage.getItem(DRINK_KEY) || 'water'; } catch { return 'water'; }
}

function saveDrink(value) {
  try { localStorage.setItem(DRINK_KEY, value); } catch { /* storage unavailable: keep in memory only */ }
}

export default {
  id: 'water',
  path: '/water',
  title: 'Water',
  icon: 'droplet',
  section: 'Body',
  order: 31,
  nav: true,
  render(root, ctx) {
    const state = {
      date: /^\d{4}-\d{2}-\d{2}$/.test(ctx.query?.date || '') && ctx.query.date <= today() ? ctx.query.date : today(),
      drink: loadDrink(),
      range: 7,
    };

    ctx.setActions(
      button('Goal', { variant: 'ghost', icon: 'target', size: 'sm', onClick: openGoalForm, attrs: { 'aria-label': 'Change daily water goal' } }),
      button('Add drink', { variant: 'primary', icon: 'plus', size: 'sm', onClick: () => openEntryForm(null, { date: state.date, drink: state.drink }) }),
    );

    const header = pageHeader('Water', '');
    const subtitle = header.querySelector('.page-subtitle') || header.querySelector('.page-header-text').appendChild(h('p.page-subtitle'));
    const top = h('div.grid.grid-3.water-top');
    const stats = h('div.water-stats-wrap');
    const charts = h('div.grid.grid-2.water-charts');

    const handlers = {
      onDate: (key) => { state.date = key; drawTop(); },
      onQuickAdd: (ml) => quickAdd(ml, state.drink, state.date),
      onCustom: () => openEntryForm(null, { date: state.date, drink: state.drink }),
      onDrink: (value) => { state.drink = value; saveDrink(value); drawTop(); },
      onEdit: (entry) => openEntryForm(entry),
      onDelete: deleteEntry,
      onChangeGoal: openGoalForm,
      onApplySuggestion: applySuggestedGoal,
    };

    function drawTop() {
      subtitle.textContent = `Daily goal ${fmtVolume(goalMl())} · tap a button to log a drink`;
      mount(top,
        h('div.span-2', progressCard(state, handlers)),
        h('div.stack', logCard(state, handlers), goalCard(handlers)));
    }

    function drawStats() {
      mount(stats, streakTiles());
    }

    function drawCharts() {
      mount(charts,
        h('div.span-2', historyChartCard(state, (v) => { state.range = v; drawCharts(); })),
        hourlyCard(),
        breakdownCard());
    }

    const drawAll = () => { drawTop(); drawStats(); drawCharts(); };

    mount(root, header, top, stats, charts);
    drawAll();

    return subscribe((change) => {
      if (change.type === 'settings' || change.type === 'reset' || change.collection === 'water' || change.collection === 'body') drawAll();
    });
  },
};

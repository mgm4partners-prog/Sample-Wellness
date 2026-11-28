// Nutrition page: food diary, daily goals, trends and the food database.

import { h, mount, on } from '../core/dom.js';
import { store } from '../core/store.js';
import { pageHeader, tabs, button, iconButton, dateStepper, moreMenu } from '../core/ui.js';
import { today, isFuture, formatDay, addDays, toTime } from '../core/dates.js';
import { formatNumber } from '../core/stats.js';
import { guessMealType } from './nutrition/constants.js';
import { dayTotals, goalsFromSettings } from './nutrition/calc.js';
import { mealsOn, previousLoggedDate } from './nutrition/meals-data.js';
import { openFoodPicker } from './nutrition/picker.js';
import { openQuickAdd } from './nutrition/item-forms.js';
import { openCopyDay } from './nutrition/copy.js';
import { openGoalsEditor } from './nutrition/goals.js';
import { openCustomFoodForm, renderFoodsTab } from './nutrition/custom-foods.js';
import { renderDaySummary } from './nutrition/summary.js';
import { renderDiary } from './nutrition/diary.js';
import { renderInsights } from './nutrition/insights.js';

const TABS = [
  { id: 'diary', label: 'Diary', icon: 'book' },
  { id: 'trends', label: 'Trends', icon: 'chart' },
  { id: 'foods', label: 'Foods', icon: 'utensils' },
];

const WATCHED = new Set(['meals', 'customFoods', 'body']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function initialDate(query) {
  const q = query && query.date;
  return q && DATE_RE.test(q) && !isFuture(q) ? q : today();
}

function initialTab(query) {
  const q = query && query.tab;
  return TABS.some((t) => t.id === q) ? q : 'diary';
}

/** Toolbar above the diary: date stepper and day-level actions. */
function diaryToolbar(state, { onDate, onCopyDay }) {
  const prevLogged = previousLoggedDate(state.date);
  return h('div.nutri-toolbar',
    dateStepper(state.date, onDate),
    h('div.nutri-toolbar-actions',
      button('Quick add', { variant: 'ghost', size: 'sm', icon: 'zap', onClick: () => openQuickAdd({ date: state.date, mealType: guessMealType(toTime()) }) }),
      button('Copy day', { variant: 'ghost', size: 'sm', icon: 'copy', onClick: onCopyDay }),
      prevLogged && prevLogged !== state.date && moreMenu([
        { label: `Go to last logged day (${formatDay(prevLogged)})`, icon: 'calendar', onClick: () => onDate(prevLogged) },
        { label: 'Create custom food', icon: 'star', onClick: () => openCustomFoodForm() },
      ], 'More diary actions')));
}

function remainingSubtitle(totals, goals) {
  if (!goals.kcal) return 'Track meals, macros and fiber';
  const left = goals.kcal - Math.round(totals.kcal);
  return left >= 0
    ? `${formatNumber(left)} kcal left of ${formatNumber(goals.kcal)}`
    : `${formatNumber(-left)} kcal over your ${formatNumber(goals.kcal)} kcal goal`;
}

export default {
  id: 'nutrition',
  path: '/nutrition',
  title: 'Nutrition',
  icon: 'apple',
  section: 'Body',
  order: 32,
  nav: true,
  render(root, ctx) {
    const state = {
      date: initialDate(ctx.query),
      tab: initialTab(ctx.query),
      foods: { refCategory: '', refQuery: '', refSort: 'name', refLimit: 40, myQuery: '' },
      insights: { range: '7', topMetric: 'count' },
    };

    const header = h('div.nutri-header');
    const tabBar = tabs(TABS, state.tab, (id) => { state.tab = id; renderContent(); });
    const content = h('div.nutri-content');
    root.append(header, tabBar, content);

    const addFood = (mealType) => openFoodPicker({
      date: state.date,
      mealType: mealType || (state.date === today() ? guessMealType(toTime()) : 'snack'),
    });

    const setDate = (key) => {
      if (!key || isFuture(key)) return;
      state.date = key;
      renderContent();
    };

    ctx.setActions(
      button('Add food', { variant: 'primary', icon: 'plus', onClick: () => addFood() }),
      iconButton('target', 'Nutrition goals', openGoalsEditor));

    function renderHeader(totals, goals) {
      mount(header, pageHeader('Nutrition', state.tab === 'diary' ? remainingSubtitle(totals, goals) : 'Track meals, macros and fiber'));
    }

    function renderDiaryTab(goals) {
      const totals = dayTotals(mealsOn(state.date));
      renderHeader(totals, goals);
      mount(content,
        diaryToolbar(state, { onDate: setDate, onCopyDay: () => openCopyDay({ date: state.date }) }),
        h('div.nutri-diary-layout',
          renderDaySummary(totals, goals, { isPast: state.date < today(), onEditGoals: openGoalsEditor }),
          renderDiary(state.date, { dayKcal: totals.kcal, onAddFood: addFood })));
    }

    function renderTrendsTab(goals) {
      renderHeader(null, goals);
      renderInsights(content, {
        state: state.insights,
        endDate: state.date,
        goals,
        onPickDay: (key) => {
          state.date = key;
          state.tab = 'diary';
          tabBar.querySelector('[data-id="diary"]').click();
        },
      });
    }

    function renderFoodsTabContent(goals) {
      renderHeader(null, goals);
      renderFoodsTab(content, state.foods, {
        onAddToDiary: (food) => openFoodPicker({ date: state.date, mealType: state.date === today() ? guessMealType(toTime()) : 'snack', food }),
      });
    }

    function renderContent() {
      const goals = goalsFromSettings(store.getSettings());
      root.dataset.tab = state.tab;
      if (state.tab === 'trends') renderTrendsTab(goals);
      else if (state.tab === 'foods') renderFoodsTabContent(goals);
      else renderDiaryTab(goals);
    }

    let frame = 0;
    const scheduleRender = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(renderContent);
    };

    const unsubscribe = store.subscribe((change) => {
      if (change.type === 'settings' || change.type === 'reset' || WATCHED.has(change.collection)) scheduleRender();
    });

    const offKeys = on(document, 'keydown', (e) => {
      if (state.tab !== 'diary' || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.body.classList.contains('has-modal')) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      if (e.key === '[') setDate(addDays(state.date, -1));
      else if (e.key === ']') setDate(addDays(state.date, 1));
      else if (e.key === 'a') { e.preventDefault(); addFood(); }
    });

    renderContent();

    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      offKeys();
    };
  },
};


// Trends: calories vs goal, average macros, top foods, fiber and logging consistency.

import { h, mount } from '../../core/dom.js';
import { card, statTile, segmented, emptyState, grid } from '../../core/ui.js';
import { barChart, donut, hbars, heatmap } from '../../core/charts.js';
import { addDays, formatDay, fromKey, WEEKDAYS_SHORT, MONTHS_SHORT } from '../../core/dates.js';
import { formatNumber, round, percent, sum } from '../../core/stats.js';
import { MACROS, MEAL_TYPES, FIBER_COLOR, KCAL_COLOR } from './constants.js';
import { averageTotals, macroCalories, sumItems } from './calc.js';
import { dailyTotalsRange, itemRefs } from './meals-data.js';
import { topFoods } from './food-index.js';
import { goalRow, splitBar } from './widgets.js';

const RANGES = [
  { value: '7', label: '7 days' },
  { value: '14', label: '14 days' },
  { value: '30', label: '30 days' },
];

const TOP_METRICS = [
  { value: 'count', label: 'Most logged' },
  { value: 'kcal', label: 'Calories' },
  { value: 'protein', label: 'Protein' },
  { value: 'fiber', label: 'Fiber' },
];

function dayLabel(key, n) {
  const d = fromKey(key);
  return n <= 7 ? WEEKDAYS_SHORT[d.getDay()] : `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

/** Days whose calories land within ±10% of the goal. */
function onTargetDays(days, goal) {
  if (!goal) return 0;
  return days.filter((d) => d.totals.kcal > 0 && Math.abs(d.totals.kcal - goal) <= goal * 0.1).length;
}

function statsRow(days, avg, loggedCount, goals) {
  const onTarget = onTargetDays(days, goals.kcal);
  const fiberDays = days.filter((d) => d.totals.kcal > 0 && d.totals.fiber >= goals.fiber).length;
  const tiles = grid(4,
    statTile({
      label: 'Avg calories', icon: 'flame', value: loggedCount ? formatNumber(Math.round(avg.kcal)) : '—', unit: 'kcal',
      hint: goals.kcal ? `Goal ${formatNumber(goals.kcal)} kcal` : null,
    }),
    statTile({
      label: 'Avg protein', icon: 'dumbbell', value: loggedCount ? formatNumber(Math.round(avg.protein)) : '—', unit: 'g',
      hint: goals.protein ? `${percent(avg.protein, goals.protein)}% of goal` : null,
      tone: loggedCount && avg.protein >= goals.protein * 0.9 ? 'success' : null,
    }),
    statTile({
      label: 'On-target days', icon: 'target', value: `${onTarget}/${loggedCount}`,
      hint: 'Within 10% of calorie goal', tone: loggedCount && onTarget / loggedCount >= 0.6 ? 'success' : null,
    }),
    statTile({
      label: 'Days logged', icon: 'calendar', value: `${loggedCount}/${days.length}`,
      hint: `${fiberDays} met fiber target`,
    }));
  tiles.classList.add('keep-2');
  return tiles;
}

function caloriesCard(days, goals) {
  const n = days.length;
  const labels = days.map((d) => dayLabel(d.date, n));
  const over = days.filter((d) => goals.kcal && d.totals.kcal > goals.kcal * 1.1).length;
  const total = sum(days.map((d) => d.totals.kcal));
  return card({
    title: 'Calories',
    subtitle: `${formatDay(days[0].date, { weekday: false })} – ${formatDay(days[n - 1].date, { weekday: false })}`,
    icon: 'chart',
    className: 'nutri-cal-chart span-2',
  },
  barChart({
    labels,
    series: [{ name: 'Calories', values: days.map((d) => Math.round(d.totals.kcal) || 0), color: KCAL_COLOR }],
    goal: goals.kcal || null,
    height: 220,
    highlightLast: true,
    format: (v) => formatNumber(Math.round(v)),
  }),
  h('div.nutri-chart-foot',
    h('span', h('span.nutri-goal-dash'), `Goal ${formatNumber(goals.kcal)} kcal`),
    h('span', `Total ${formatNumber(Math.round(total))} kcal`),
    over ? h('span.nutri-warn-text', `${over} ${over === 1 ? 'day' : 'days'} more than 10% over`) : null));
}

function macroAverageCard(avg, loggedCount, goals) {
  const cals = macroCalories(avg);
  const total = MACROS.reduce((a, m) => a + cals[m.key], 0);
  return card({ title: 'Average macros', subtitle: loggedCount ? `Across ${loggedCount} logged ${loggedCount === 1 ? 'day' : 'days'}` : null, icon: 'activity', className: 'nutri-avg-macros' },
    loggedCount && total
      ? [
        donut({
          items: MACROS.map((m) => ({ label: m.label, value: Math.round(cals[m.key]), color: m.color })),
          size: 120,
          stroke: 16,
          centerLabel: formatNumber(Math.round(avg.kcal)),
          centerSub: 'avg kcal',
        }),
        h('div.nutri-goal-rows', MACROS.map((m) => goalRow(`${m.label} (avg)`, avg[m.key], goals[m.key], { color: m.color, reach: m.key === 'protein' }))),
      ]
      : h('p.nutri-muted', 'Log food to see average macros.'));
}

function topFoodsCard(meals, state) {
  const body = h('div.nutri-top-foods');
  const draw = () => {
    const items = topFoods(meals, state.topMetric, 8);
    const unit = state.topMetric === 'count' ? '×' : state.topMetric === 'kcal' ? ' kcal' : ' g';
    mount(body, items.length
      ? hbars({
        items: items.map((it, i) => ({ label: it.label, value: it.value, color: `var(--series-${(i % 6) + 1})` })),
        format: (v) => `${formatNumber(v)}${unit}`,
      })
      : h('p.nutri-muted', 'No foods logged in this period.'));
  };
  draw();
  return card({ title: 'Top foods', icon: 'star', className: 'nutri-top' },
    segmented(TOP_METRICS, state.topMetric, (v) => { state.topMetric = v; draw(); }, { name: 'nutri-top-metric' }),
    body);
}

function fiberCard(days, goals, meals) {
  const n = days.length;
  const logged = days.filter((d) => d.totals.kcal > 0);
  const avgFiber = logged.length ? sum(logged.map((d) => d.totals.fiber)) / logged.length : 0;
  const met = logged.filter((d) => d.totals.fiber >= goals.fiber).length;
  const sources = topFoods(meals, 'fiber', 4);
  return card({ title: 'Fiber', subtitle: `Target about ${goals.fiber} g/day (14 g per 1,000 kcal)`, icon: 'leaf', className: 'nutri-fiber span-2' },
    barChart({
      labels: days.map((d) => dayLabel(d.date, n)),
      series: [{ name: 'Fiber', values: days.map((d) => round(d.totals.fiber, 1) || 0), color: FIBER_COLOR }],
      goal: goals.fiber,
      height: 160,
      format: (v) => `${round(v, 0)}`,
    }),
    h('div.nutri-fiber-facts',
      h('div', h('strong', `${round(avgFiber, 1)} g`), h('small', 'daily average')),
      h('div', h('strong', `${met}/${logged.length}`), h('small', 'days at target')),
      h('div.nutri-fiber-sources',
        h('small', 'Best sources'),
        sources.length ? h('span', sources.map((s) => `${s.label} (${s.value} g)`).join(', ')) : h('span.nutri-muted', '—'))),
    logged.length && avgFiber < goals.fiber * 0.7
      ? h('div.callout.is-warning', h('span', 'Fiber is running low. Legumes, whole grains, berries, vegetables, chia and flaxseed are easy ways to add more.'))
      : null);
}

function mealShareCard(meals) {
  const totals = MEAL_TYPES.map((t) => ({
    type: t,
    kcal: sumItems(itemRefs(meals.filter((m) => m.mealType === t.id)).map((r) => r.item)).kcal,
  }));
  const total = sum(totals.map((t) => t.kcal));
  return card({ title: 'Calories by meal', icon: 'utensils', className: 'nutri-meal-share' },
    total
      ? donut({
        items: totals.map((t, i) => ({ label: t.type.label, value: Math.round(t.kcal), color: `var(--series-${i + 1})` })),
        size: 120,
        stroke: 16,
        centerLabel: `${formatNumber(Math.round(total))}`,
        centerSub: 'kcal total',
      })
      : h('p.nutri-muted', 'No meals in this period.'));
}

function weekdayCard(endDate, goals) {
  const days = dailyTotalsRange(addDays(endDate, -55), endDate);
  const buckets = WEEKDAYS_SHORT.map(() => []);
  for (const d of days) if (d.totals.kcal > 0) buckets[fromKey(d.date).getDay()].push(d.totals.kcal);
  const order = [1, 2, 3, 4, 5, 6, 0];
  const values = order.map((i) => (buckets[i].length ? Math.round(sum(buckets[i]) / buckets[i].length) : 0));
  if (!values.some(Boolean)) return null;
  return card({ title: 'Weekday pattern', subtitle: 'Average calories, last 8 weeks', icon: 'calendar', className: 'nutri-weekday' },
    barChart({
      labels: order.map((i) => WEEKDAYS_SHORT[i]),
      series: [{ name: 'Avg kcal', values, color: 'var(--series-5)' }],
      goal: goals.kcal || null,
      height: 160,
      format: (v) => formatNumber(Math.round(v)),
    }));
}

function consistencyCard(endDate, goals, onPickDay) {
  const days = dailyTotalsRange(addDays(endDate, -83), endDate);
  const values = {};
  for (const d of days) {
    if (d.totals.kcal > 0) values[d.date] = goals.kcal ? Math.min(4, Math.max(1, Math.round((d.totals.kcal / goals.kcal) * 3))) : 2;
  }
  return card({ title: 'Logging history', subtitle: 'Last 12 weeks · darker = closer to or above goal', icon: 'grid', className: 'nutri-history span-2' },
    heatmap({
      days: days.map((d) => d.date),
      values,
      max: 4,
      onClick: onPickDay,
      format: (k) => {
        const d = days.find((x) => x.date === k);
        return `${formatDay(k)}: ${d && d.totals.kcal ? `${formatNumber(Math.round(d.totals.kcal))} kcal` : 'not logged'}`;
      },
    }));
}

/**
 * Render the trends tab.
 * state: { range, topMetric }, endDate: last day included, goals: from settings.
 */
export function renderInsights(container, { state, endDate, goals, onPickDay }) {
  const n = Number(state.range) || 7;
  const days = dailyTotalsRange(addDays(endDate, -(n - 1)), endDate);
  const { avg, days: loggedCount } = averageTotals(days.map((d) => d.totals));
  const meals = days.flatMap((d) => d.meals);

  const header = h('div.nutri-insights-head',
    segmented(RANGES, String(n), (v) => { state.range = v; renderInsights(container, { state, endDate, goals, onPickDay }); }, { name: 'nutri-range' }),
    h('span.nutri-muted', `Ending ${formatDay(endDate)}`));

  if (!loggedCount) {
    mount(container, header,
      emptyState({ icon: 'chart', title: 'No food logged in this period', text: 'Log meals in the diary to see calorie trends, macro averages and your top foods.' }),
      consistencyCard(endDate, goals, onPickDay));
    return;
  }

  mount(container,
    header,
    statsRow(days, avg, loggedCount, goals),
    grid(3,
      caloriesCard(days, goals),
      macroAverageCard(avg, loggedCount, goals),
      fiberCard(days, goals, meals),
      topFoodsCard(meals, state),
      mealShareCard(meals),
      weekdayCard(endDate, goals),
      h('div.nutri-split-card.card', h('div.card-body',
        h('h4.nutri-subtitle', 'Average split vs goal'),
        h('small.nutri-muted', 'Eaten'),
        splitBar(avg),
        h('small.nutri-muted', 'Goal'),
        splitBar({ protein: goals.protein, carbs: goals.carbs, fat: goals.fat }))),
      consistencyCard(endDate, goals, onPickDay)));
}

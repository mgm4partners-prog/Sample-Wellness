// Stats tab: weekly minutes, type breakdown, muscle volume, heatmap, streaks.

import { h, mount } from '../../core/dom.js';
import { card, statTile, segmented, emptyState, grid } from '../../core/ui.js';
import { list, getSettings } from '../../core/store.js';
import { addDays, today, range, startOfWeek, formatDay, formatDuration, WEEKDAYS_SHORT } from '../../core/dates.js';
import { formatNumber, mean } from '../../core/stats.js';
import { barChart, donut, hbars, heatmap } from '../../core/charts.js';
import { fmtDistance } from '../../core/units.js';
import { STATS_RANGES } from './constants.js';
import {
  weekBuckets, weekStreaks, typeBreakdown, muscleBreakdown, minutesByDay, weekdayCounts,
  totalsFor, allExerciseRecords, formatWeight, formatVolume,
} from './calc.js';

const HEATMAP_WEEKS = 26;

function summaryTiles(buckets, streaks, goal) {
  const items = buckets.flatMap((b) => b.items);
  const totals = totalsFor(items);
  const weeksMet = buckets.filter((b) => b.count >= goal).length;
  return h('div.grid.grid-4.keep-2',
    statTile({ label: 'Workouts', value: totals.count, icon: 'dumbbell', hint: `${formatNumber(mean(buckets.map((b) => b.count)), 1)} per week` }),
    statTile({ label: 'Active time', value: formatDuration(totals.minutes), icon: 'clock', hint: `${formatNumber(totals.calories)} kcal burned` }),
    statTile({ label: 'Active-week streak', value: streaks.active.current, unit: streaks.active.current === 1 ? 'week' : 'weeks', icon: 'flame', tone: streaks.active.current ? 'warning' : undefined, hint: `Best ${streaks.active.longest} · goal streak ${streaks.goal.current}` }),
    statTile({ label: 'Goal weeks', value: `${weeksMet}/${buckets.length}`, icon: 'target', tone: 'success', hint: totals.distanceKm ? `${fmtDistance(Math.round(totals.distanceKm * 10) / 10)} covered` : `Goal: ${goal} per week` }));
}

function weeklyCharts(buckets, goal) {
  const labels = buckets.map((b) => formatDay(b.start, { weekday: false }));
  return grid(2,
    card({ title: 'Weekly minutes', subtitle: 'Total active time per week', icon: 'barChart' },
      barChart({ labels, series: [{ name: 'Minutes', values: buckets.map((b) => b.minutes) }], highlightLast: true, height: 200 })),
    card({ title: 'Workouts per week', subtitle: `Dashed line is your goal of ${goal}`, icon: 'target' },
      barChart({ labels, series: [{ name: 'Workouts', values: buckets.map((b) => b.count), color: 'var(--series-2)' }], goal, height: 200, format: (v) => Math.round(v) })));
}

function breakdownCards(items, viewState) {
  const types = typeBreakdown(items);
  const byMinutes = viewState.statsTypeBy !== 'count';
  const donutItems = types.map((t) => ({ label: t.label, value: byMinutes ? t.minutes : t.count, color: t.color }));
  const total = donutItems.reduce((a, b) => a + b.value, 0);
  const muscles = muscleBreakdown(items);
  const byVolume = viewState.statsMuscleBy === 'volume';
  const muscleItems = muscles
    .filter((m) => (byVolume ? m.volume > 0 : m.sets > 0))
    .slice(0, 10)
    .map((m) => ({ label: m.label, value: byVolume ? m.volume : Math.round(m.sets * 10) / 10 }));
  return grid(2,
    card({
      title: 'Workout types', icon: 'activity',
      actions: segmented([{ value: 'minutes', label: 'Time' }, { value: 'count', label: 'Count' }], byMinutes ? 'minutes' : 'count', (v) => { viewState.statsTypeBy = v; viewState.rerender(); }),
    }, types.length
      ? donut({ items: donutItems, centerLabel: byMinutes ? formatDuration(total) : String(total), centerSub: byMinutes ? 'total' : 'workouts' })
      : h('p.muted', 'No workouts in this range.')),
    card({
      title: 'Muscle groups', icon: 'dumbbell', subtitle: byVolume ? 'Weight × reps (primary muscle)' : 'Sets; secondary muscles count half',
      actions: segmented([{ value: 'sets', label: 'Sets' }, { value: 'volume', label: 'Volume' }], byVolume ? 'volume' : 'sets', (v) => { viewState.statsMuscleBy = v; viewState.rerender(); }),
    }, muscleItems.length
      ? hbars({ items: muscleItems, format: byVolume ? formatVolume : (v) => formatNumber(v, 1) })
      : h('p.muted', 'Log strength exercises to see which muscles you train.')));
}

function activityCards(all, weekStart) {
  const end = today();
  const start = startOfWeek(addDays(end, -7 * (HEATMAP_WEEKS - 1)), weekStart);
  const days = range(start, end);
  const recent = all.filter((w) => w.date >= days[0]);
  const counts = weekdayCounts(recent);
  const order = [0, 1, 2, 3, 4, 5, 6].map((i) => (i + weekStart) % 7);
  return grid(2,
    card({ title: 'Activity', subtitle: `Minutes per day, last ${HEATMAP_WEEKS} weeks`, icon: 'calendar' },
      heatmap({ days, values: minutesByDay(recent), format: (k, v) => `${formatDay(k)}: ${v ? formatDuration(v) : 'rest day'}` })),
    card({ title: 'Favourite days', subtitle: 'Workouts by weekday', icon: 'clock' },
      hbars({ items: order.map((d) => ({ label: WEEKDAYS_SHORT[d], value: counts[d] })), format: (v) => String(v) })));
}

function recordsCard(all) {
  const rows = allExerciseRecords(all)
    .filter((r) => r.records.best1RM || r.records.maxWeight)
    .sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || ''))
    .slice(0, 8);
  if (!rows.length) return null;
  return card({ title: 'Strength records', subtitle: 'Recently trained lifts', icon: 'trophy' },
    h('div.wk-records-table',
      h('div.wk-records-row.wk-records-header', h('span', 'Exercise'), h('span', 'Top set'), h('span', 'Est. 1RM'), h('span', 'Best volume')),
      rows.map((r) => h('div.wk-records-row',
        h('span.wk-records-name', r.name),
        h('span', r.records.maxWeight ? `${formatWeight(r.records.maxWeight.value)} × ${r.records.maxWeight.reps}` : '—'),
        h('span', r.records.best1RM ? formatWeight(r.records.best1RM.value) : '—'),
        h('span', r.records.maxVolume ? formatVolume(r.records.maxVolume.value) : '—')))));
}

/** viewState: { statsRange, statsTypeBy, statsMuscleBy, rerender() } */
export function renderStatsTab(container, viewState) {
  const settings = getSettings();
  const weekStart = Number(settings.weekStart ?? 1);
  const goal = Math.max(1, Number(settings.workoutGoalPerWeek) || 3);
  const all = list('workouts');
  if (!all.length) {
    mount(container, card({}, emptyState({ icon: 'chart', title: 'No stats yet', text: 'Log a few workouts and your trends will appear here.' })));
    return;
  }
  const weeks = Number(viewState.statsRange || 12);
  const buckets = weekBuckets(all, weeks, weekStart);
  const items = buckets.flatMap((b) => b.items);
  const streaks = weekStreaks(all, weekStart, goal);
  mount(container,
    h('div.wk-toolbar', segmented(STATS_RANGES, String(weeks), (v) => { viewState.statsRange = v; viewState.rerender(); })),
    summaryTiles(buckets, streaks, goal),
    weeklyCharts(buckets, goal),
    breakdownCards(items, viewState),
    activityCards(all, weekStart),
    recordsCard(all));
}

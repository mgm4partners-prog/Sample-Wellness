// Per-habit detail: streaks, completion rates, heatmap, monthly chart and log notes.

import { h, mount } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import store from '../../core/store.js';
import {
  button, card, statTile, emptyState, moreMenu, iconButton, segmented, badge, grid,
} from '../../core/ui.js';
import { heatmap, barChart, hbars } from '../../core/charts.js';
import { today, addDays, range, formatDay, formatTime, relativeDay, toKey, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../../core/dates.js';
import { formatNumber } from '../../core/stats.js';
import {
  habitLogs, habitTarget, isDone, isScheduled, streakInfo, completionRate, monthlyRates, weekdayRates,
  categoryLabel, scheduleLabel, targetLabel, totalAmount, doneDays, setArchived, toggleDay, habitStart,
} from './model.js';
import { habitBadge, countLabel, celebrate, openLogEditor } from './shared.js';
import { openHabitForm } from './form.js';
import { confirmDelete, archiveHabit } from './manage.js';

const HEATMAP_DAYS = 182;
const HISTORY_PAGE = 15;

function rateTile(label, { done, scheduled, rate }) {
  return statTile({
    label,
    value: scheduled ? Math.round(rate * 100) : '—',
    unit: scheduled ? '%' : '',
    icon: 'chart',
    hint: scheduled ? `${done} of ${scheduled} scheduled days` : 'No scheduled days yet',
    tone: scheduled && rate >= 0.8 ? 'success' : undefined,
  });
}

function heroCard(habit, ctx) {
  const t = today();
  const log = habitLogs(habit.id).find((l) => l.date === t);
  const doneToday = isDone(habit, Number(log?.count) || 0);
  const actionLabel = habit.kind === 'count' ? 'Log today' : doneToday ? 'Undo today' : 'Mark today done';
  return h('section.card.habit-hero', { style: { '--habit-color': habit.color } },
    habitBadge(habit, 64),
    h('div.habit-hero-text',
      h('div.cluster',
        h('h2.habit-hero-title', habit.name),
        habit.archived && badge('Archived', 'neutral'),
        doneToday && badge('Done today', 'success')),
      h('div.habit-row-meta',
        h('span.habit-meta-item', icon('tag', { size: 12 }), categoryLabel(habit.category)),
        h('span.habit-meta-item', icon('calendar', { size: 12 }), scheduleLabel(habit)),
        h('span.habit-meta-item', icon('target', { size: 12 }), targetLabel(habit)),
        habit.timesPerWeek && h('span.habit-meta-item', icon('star', { size: 12 }), `${habit.timesPerWeek}× per week goal`),
        habit.reminderTime && h('span.habit-meta-item', icon('bell', { size: 12 }), formatTime(habit.reminderTime))),
      habit.note && h('p.habit-hero-note', habit.note)),
    h('div.habit-hero-actions',
      !habit.archived && button(actionLabel, {
        variant: doneToday && habit.kind !== 'count' ? 'secondary' : 'primary',
        icon: 'check',
        onClick: () => (habit.kind === 'count' ? openLogEditor(habit, t) : celebrate(habit, toggleDay(habit, t), t)),
      }),
      button('Edit', { icon: 'edit', onClick: () => openHabitForm({ habit }) }),
      moreMenu([
        habit.archived
          ? { label: 'Restore', icon: 'refresh', onClick: () => setArchived(habit, false) }
          : { label: 'Archive', icon: 'download', onClick: () => archiveHabit(habit) },
        { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await confirmDelete(habit)) ctx.navigate('/habits'); } },
      ], `More actions for ${habit.name}`)));
}

function statsGrid(habit, logs) {
  const { current, longest } = streakInfo(habit, logs);
  const completions = doneDays(habit, logs).length;
  const amount = totalAmount(habit, logs);
  return h('div.grid.grid-auto.habit-detail-stats',
    statTile({ label: 'Current streak', value: current, unit: current === 1 ? 'day' : 'days', icon: 'flame', tone: current >= 7 ? 'success' : undefined, hint: 'Scheduled days in a row' }),
    statTile({ label: 'Longest streak', value: longest, unit: longest === 1 ? 'day' : 'days', icon: 'trophy', hint: current && current === longest ? 'You are at your best!' : 'Personal best' }),
    rateTile('Last 7 days', completionRate(habit, 7, logs)),
    rateTile('Last 30 days', completionRate(habit, 30, logs)),
    rateTile('Last 90 days', completionRate(habit, 90, logs)),
    statTile({
      label: habit.kind === 'count' ? 'Total logged' : 'Completions',
      value: habit.kind === 'count' ? formatNumber(amount) : completions,
      unit: habit.kind === 'count' ? habit.unit : '',
      icon: 'award',
      hint: `Since ${formatDay(habitStart(habit, logs), { weekday: false })}`,
    }));
}

function heatmapCard(habit, logs) {
  const t = today();
  const days = range(addDays(t, -(HEATMAP_DAYS - 1)), t);
  const byDate = Object.fromEntries(logs.map((l) => [l.date, Number(l.count) || 0]));
  const target = habitTarget(habit);
  const values = {};
  for (const d of days) if (byDate[d]) values[d] = Math.min(1, byDate[d] / target);
  return card({ title: 'Last 6 months', subtitle: 'Click a day to log it or add a note', icon: 'calendar', className: 'habit-heatmap-card' },
    heatmap({
      days,
      values,
      max: 1,
      title: `${habit.name} activity`,
      onClick: (k) => openLogEditor(habit, k),
      format: (k, v) => {
        const count = byDate[k] || 0;
        const sched = isScheduled(habit, k) ? '' : ' (not scheduled)';
        return `${formatDay(k)}: ${v ? countLabel(habit, count) : 'nothing logged'}${sched}`;
      },
    }));
}

function monthlyCard(habit, logs) {
  const months = monthlyRates(habit, 12, logs);
  const hasData = months.some((m) => m.scheduled > 0);
  return card({ title: 'Monthly completion', subtitle: 'Share of scheduled days completed', icon: 'barChart' },
    hasData
      ? barChart({
        labels: months.map((m) => m.label),
        series: [{ name: 'Completion', values: months.map((m) => (m.rate == null ? 0 : Math.round(m.rate * 100))), color: habit.color }],
        yMax: 100,
        goal: 80,
        highlightLast: true,
        format: (v) => `${Math.round(v)}%`,
      })
      : emptyState({ icon: 'barChart', title: 'No months to chart yet' }));
}

function weekdayCard(habit, logs) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const rates = weekdayRates(habit, logs);
  const items = order.filter((d) => rates[d].scheduled > 0).map((d) => ({
    label: WEEKDAYS_SHORT[d],
    value: Math.round((rates[d].rate || 0) * 100),
    color: habit.color,
  }));
  const ranked = rates.filter((r) => r.scheduled >= 2).sort((a, b) => b.rate - a.rate);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  return card({ title: 'By weekday', subtitle: 'Completion rate on scheduled days', icon: 'calendar' },
    items.length ? hbars({ items, max: 100, format: (v) => `${v}%` }) : emptyState({ icon: 'calendar', title: 'Not enough history yet' }),
    best && worst && best.day !== worst.day && h('p.habit-insight',
      icon('sparkles', { size: 14 }),
      `Strongest on ${WEEKDAYS_LONG[best.day]}s (${Math.round(best.rate * 100)}%). ${WEEKDAYS_LONG[worst.day]}s need the most attention (${Math.round(worst.rate * 100)}%).`));
}

function historyCard(habit, logs, state, rerender) {
  const entries = [...logs].reverse().filter((l) => (state.notesOnly ? l.note : true));
  const shown = entries.slice(0, state.limit);
  const list = shown.length
    ? h('ul.habit-history', shown.map((l) => h('li.habit-history-item',
      h('span', { class: ['habit-history-dot', isDone(habit, l.count) && 'is-done'], 'aria-hidden': 'true' }),
      h('div.habit-history-main',
        h('div.between',
          h('strong', relativeDay(l.date)),
          h('span.habit-history-count', countLabel(habit, Number(l.count) || 0))),
        l.note && h('p.habit-history-note', l.note)),
      iconButton('edit', `Edit ${formatDay(l.date)}`, () => openLogEditor(habit, l.date), { size: 16 }))))
    : emptyState({ icon: 'book', title: state.notesOnly ? 'No notes yet' : 'Nothing logged yet', text: 'Notes you add when logging appear here.' });
  return card({
    title: 'History',
    subtitle: `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`,
    icon: 'list',
    actions: segmented([{ value: 'all', label: 'All' }, { value: 'notes', label: 'Notes' }], state.notesOnly ? 'notes' : 'all',
      (v) => { state.notesOnly = v === 'notes'; state.limit = HISTORY_PAGE; rerender(); }, { name: `history-${habit.id}` }),
  },
  list,
  entries.length > shown.length && h('div.habit-history-more',
    button(`Show ${Math.min(HISTORY_PAGE, entries.length - shown.length)} more`, { variant: 'ghost', size: 'sm', onClick: () => { state.limit += HISTORY_PAGE; rerender(); } })));
}

function weeklyGoalCallout(habit, logs) {
  if (!habit.timesPerWeek) return null;
  const done = new Set(doneDays(habit, logs));
  let met = 0;
  let weeks = 0;
  for (let w = 1; w <= 8; w++) {
    const end = addDays(today(), -7 * (w - 1) - 1);
    const days = range(addDays(end, -6), end);
    if (days[0] < habitStart(habit, logs)) break;
    weeks++;
    if (days.filter((d) => done.has(d)).length >= habit.timesPerWeek) met++;
  }
  if (!weeks) return null;
  return h('div', { class: ['callout', met / weeks >= 0.75 ? 'is-success' : 'is-warning'] },
    icon('target', { size: 18 }),
    h('span', `Weekly goal of ${habit.timesPerWeek} reached in ${met} of the last ${weeks} week${weeks === 1 ? '' : 's'}.`));
}

/** Render the detail view for one habit. Returns a cleanup function. */
export function renderHabitDetail(root, ctx, habitId) {
  const state = { notesOnly: false, limit: HISTORY_PAGE };
  const back = button('All habits', { variant: 'ghost', icon: 'chevronLeft', onClick: () => ctx.navigate('/habits') });

  function render() {
    const habit = store.get('habits', habitId);
    if (!habit) {
      ctx.setTitle('Habits');
      ctx.setActions(back);
      mount(root, emptyState({
        icon: 'habits',
        title: 'Habit not found',
        text: 'It may have been deleted.',
        action: button('Back to habits', { variant: 'primary', onClick: () => ctx.navigate('/habits') }),
      }));
      return;
    }
    ctx.setTitle(habit.name);
    ctx.setActions(back);
    const logs = habitLogs(habit.id);
    mount(root,
      h('div.stack-lg.habit-detail',
        heroCard(habit, ctx),
        weeklyGoalCallout(habit, logs),
        statsGrid(habit, logs),
        heatmapCard(habit, logs),
        grid(2, monthlyCard(habit, logs), weekdayCard(habit, logs)),
        historyCard(habit, logs, state, render),
        h('p.habits-hint', `Created ${formatDay(toKey(new Date(habit.createdAt)))}. Only scheduled days count toward streaks and rates.`)));
  }

  render();
  return store.subscribe((change) => {
    if (change.type === 'reset' || change.collection === 'habits' || change.collection === 'habitLogs') render();
  });
}

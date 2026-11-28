// Printable weekly report. Rendered inside the Insights page; the print
// stylesheet hides everything except the report sheet.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, iconButton, emptyState } from '../../core/ui.js';
import { addDays, formatDay, today, weekday, WEEKDAYS_SHORT } from '../../core/dates.js';
import { formatNumber, round } from '../../core/stats.js';
import { METRIC_BY_ID, metricGoal, metricValue, entries, trackersLogged, isHabitScheduled, habitProgress } from './metrics.js';
import { summarize, changeBetween, isImprovement, goalHits, habitRates, generateInsights, weekDays } from './findings.js';

const SUMMARY_METRICS = ['habits', 'mood', 'energy', 'stress', 'sleep', 'sleepQuality', 'water', 'calories', 'protein', 'workouts', 'workoutMin', 'mindful', 'focus', 'steps', 'weight', 'meds'];
const DAILY_METRICS = ['habits', 'mood', 'sleep', 'water', 'calories', 'workoutMin', 'mindful', 'focus'];

function weekValue(ds, m, days) {
  const s = summarize(ds, m, days);
  if (!s.count) return null;
  return m.weekly === 'total' ? s.total : s.mean;
}

function changeCell(m, cur, prev) {
  const delta = changeBetween(cur, prev);
  if (delta == null) return h('td.ins-num', '—');
  const good = isImprovement(m, delta);
  const cls = good == null ? 'is-flat' : good ? 'is-good' : 'is-bad';
  const arrow = Math.abs(delta) < 0.02 ? '' : delta > 0 ? '▲ ' : '▼ ';
  return h('td', { class: ['ins-num', 'ins-change', cls] }, `${arrow}${Math.round(Math.abs(delta) * 100)}%`);
}

function summaryTable(ds, days, prevDays, settings) {
  const rows = SUMMARY_METRICS.map((id) => METRIC_BY_ID[id])
    .map((m) => ({ m, cur: weekValue(ds, m, days), prev: weekValue(ds, m, prevDays) }))
    .filter((r) => r.cur != null || r.prev != null);
  if (!rows.length) return null;
  return h('table.ins-table.ins-report-table',
    h('caption', 'This week compared with last week'),
    h('thead', h('tr',
      h('th', { scope: 'col' }, 'Area'),
      h('th.ins-num', { scope: 'col' }, 'This week'),
      h('th.ins-num', { scope: 'col' }, 'Last week'),
      h('th.ins-num', { scope: 'col' }, 'Change'),
      h('th.ins-num', { scope: 'col' }, 'Goal days'))),
    h('tbody', rows.map(({ m, cur, prev }) => {
      const hits = goalHits(ds, m, days, settings);
      const suffix = m.weekly === 'total' ? ' total' : m.id === 'weight' ? ' avg' : '/day';
      return h('tr',
        h('th', { scope: 'row' }, h('span.ins-row-label', icon(m.icon, { size: 14 }), m.label)),
        h('td.ins-num', cur == null ? '—' : h('span', m.format(cur), h('small.ins-faint', suffix))),
        h('td.ins-num', m.format(prev)),
        changeCell(m, cur, prev),
        h('td.ins-num', hits ? `${hits.hits}/${hits.logged}` : '—'));
    })));
}

function dailyTable(ds, days) {
  const metrics = DAILY_METRICS.map((id) => METRIC_BY_ID[id]);
  return h('table.ins-table.ins-report-daily',
    h('caption', 'Day by day'),
    h('thead', h('tr',
      h('th', { scope: 'col' }, 'Day'),
      metrics.map((m) => h('th.ins-num', { scope: 'col', title: m.label }, m.id === 'workoutMin' ? 'Active' : m.label === 'Habit completion' ? 'Habits' : m.label)),
      h('th.ins-num', { scope: 'col' }, 'Trackers'))),
    h('tbody', days.map((d) => h('tr', { class: d > today() ? 'is-future' : '' },
      h('th', { scope: 'row' }, `${WEEKDAYS_SHORT[weekday(d)]} ${Number(d.slice(8))}`),
      metrics.map((m) => h('td.ins-num', m.format(metricValue(ds, m, d)))),
      h('td.ins-num', d > today() ? '' : String(trackersLogged(ds, d)))))));
}

function habitsBlock(ds, days) {
  const rates = habitRates(ds, days.filter((d) => d <= today()));
  if (!rates.length) return null;
  return h('section.ins-report-section',
    h('h3', 'Habits'),
    h('ul.ins-report-habits', rates.map((r) => h('li',
      h('span.ins-report-habit-name', r.habit.name),
      h('span.ins-report-dots', days.map((d) => {
        const due = isHabitScheduled(r.habit, d) && d <= today();
        const done = due && habitProgress(ds, r.habit, d).done;
        const status = done ? 'done' : due ? 'missed' : 'not scheduled';
        return h('i', { class: done ? 'is-on' : due ? 'is-off' : '', title: `${formatDay(d)}: ${status}` });
      })),
      h('strong.ins-num', `${r.done}/${r.due}`)))));
}

function reflectionsBlock(ds, days) {
  const journal = days.flatMap((d) => entries(ds, 'journal', d));
  const gratitude = journal.flatMap((j) => j.gratitude || []).filter(Boolean);
  const titles = journal.map((j) => j.title).filter(Boolean);
  if (!gratitude.length && !titles.length) return null;
  return h('section.ins-report-section',
    h('h3', 'Reflections'),
    titles.length > 0 && h('p.ins-faint', `${journal.length} journal entr${journal.length === 1 ? 'y' : 'ies'}: ${titles.slice(0, 5).join(' · ')}${titles.length > 5 ? '…' : ''}`),
    gratitude.length > 0 && h('div',
      h('h4', 'Grateful for'),
      h('ul.ins-report-gratitude', gratitude.slice(0, 8).map((g) => h('li', g)))));
}

function highlightsBlock(ds, days, prevDays, settings) {
  const pastDays = days.filter((d) => d <= today());
  const cards = generateInsights(ds, pastDays, prevDays, settings, 'week').slice(0, 5);
  if (!cards.length) return null;
  return h('section.ins-report-section',
    h('h3', 'Highlights'),
    h('ul.ins-report-highlights', cards.map((c) => h('li', { class: `tone-${c.tone}` },
      icon(c.icon, { size: 16 }),
      h('div', h('strong', c.title), h('p', c.text))))));
}

/**
 * Render the weekly report.
 * opts = { ds, settings, weekKey, onWeekChange(key) }
 */
export function renderReport({ ds, settings, weekKey, onWeekChange }) {
  const ws = settings.weekStart ?? 1;
  const days = weekDays(weekKey, ws);
  const prevDays = weekDays(addDays(days[0], -7), ws);
  const isCurrent = days.includes(today());
  const name = (settings.name || '').trim();
  const anyData = days.some((d) => trackersLogged(ds, d) > 0);

  const toolbar = h('div.ins-report-toolbar.ins-no-print',
    h('div.ins-report-nav',
      iconButton('chevronLeft', 'Previous week', () => onWeekChange(addDays(days[0], -7))),
      h('span.ins-report-range', `${formatDay(days[0], { weekday: false })} – ${formatDay(days[6], { weekday: false })}`),
      (() => {
        const next = iconButton('chevronRight', 'Next week', () => onWeekChange(addDays(days[0], 7)));
        if (isCurrent) next.disabled = true;
        return next;
      })(),
      !isCurrent && button('This week', { variant: 'ghost', size: 'sm', onClick: () => onWeekChange(today()) })),
    button('Print report', { variant: 'primary', icon: 'download', onClick: () => window.print(), title: 'Print or save as PDF' }));

  const sheet = h('article.ins-report-sheet', { 'aria-label': 'Weekly report' },
    h('header.ins-report-head',
      h('div',
        h('p.ins-report-kicker', 'Wellness weekly report'),
        h('h2', `${formatDay(days[0])} – ${formatDay(days[6])}`),
        h('p.ins-faint', `${name ? `Prepared for ${name} · ` : ''}Generated ${formatDay(today())}${isCurrent ? ' · week in progress' : ''}`)),
      h('span.ins-report-logo', icon('heart', { size: 28 }))),
    anyData
      ? [
        highlightsBlock(ds, days, prevDays, settings),
        h('section.ins-report-section', summaryTable(ds, days, prevDays, settings)),
        h('section.ins-report-section.ins-table-scroll', dailyTable(ds, days)),
        habitsBlock(ds, days),
        reflectionsBlock(ds, days),
      ]
      : emptyState({ icon: 'calendar', title: 'No entries this week', text: 'Pick another week with the arrows above, or start logging to fill this report.' }),
    h('footer.ins-report-foot', h('small', `Goals: water ${formatNumber(round(metricGoal(METRIC_BY_ID.water, settings), 0))} ${METRIC_BY_ID.water.unit()}, sleep ${settings.sleepGoalHours}h, ${settings.calorieGoal} kcal, ${settings.workoutGoalPerWeek} workouts/week, ${settings.mindfulMinutesGoal} mindful min, ${settings.focusMinutesGoal} focus min.`)));

  return h('div.ins-report', toolbar, sheet);
}

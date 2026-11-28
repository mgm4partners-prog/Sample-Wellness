// "Week" tab: a habits x 7-day grid where every cell can be toggled.

import { h, mount } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { iconButton, button, emptyState } from '../../core/ui.js';
import { addDays, range, today, fromKey, formatDay, WEEKDAYS_SHORT, MONTHS_SHORT } from '../../core/dates.js';
import { percent } from '../../core/stats.js';
import { isScheduled, isDone, buildLogIndex, toggleDay, habitTarget } from './model.js';
import { habitBadge, celebrate, openLogEditor } from './shared.js';

function weekLabel(start) {
  const end = addDays(start, 6);
  const a = fromKey(start);
  const b = fromKey(end);
  const left = `${MONTHS_SHORT[a.getMonth()]} ${a.getDate()}`;
  const right = a.getMonth() === b.getMonth() ? `${b.getDate()}` : `${MONTHS_SHORT[b.getMonth()]} ${b.getDate()}`;
  const year = b.getFullYear() !== new Date().getFullYear() ? `, ${b.getFullYear()}` : '';
  return `${left} – ${right}${year}`;
}

function cellState(habit, date, count) {
  const scheduled = isScheduled(habit, date);
  const done = isDone(habit, count);
  return {
    scheduled,
    done,
    partial: !done && count > 0,
    future: date > today(),
  };
}

function cellButton(habit, date, count, rowIndex, colIndex) {
  const st = cellState(habit, date, count);
  const label = `${habit.name}, ${formatDay(date)}: ${st.done ? 'done' : st.partial ? `${count} of ${habitTarget(habit)}` : 'not done'}${st.scheduled ? '' : ' (not scheduled)'}`;
  return h('button', {
    type: 'button',
    class: ['habit-cell', st.done && 'is-done', st.partial && 'is-partial', !st.scheduled && 'is-off', date === today() && 'is-today'],
    disabled: st.future,
    'aria-pressed': String(st.done),
    'aria-label': label,
    title: `${label}. Shift+click to add a note or exact amount.`,
    tabindex: rowIndex === 0 && colIndex === 0 ? '0' : '-1',
    dataset: { row: String(rowIndex), col: String(colIndex), focus: `cell-${habit.id}-${date}` },
    onclick: (e) => {
      if (e.shiftKey) openLogEditor(habit, date);
      else celebrate(habit, toggleDay(habit, date), date);
    },
    oncontextmenu: (e) => { e.preventDefault(); openLogEditor(habit, date); },
  },
  st.done ? icon('check', { size: 16, strokeWidth: 3 })
    : st.partial ? h('span.habit-cell-count', count >= 1000 ? `${Math.round(count / 100) / 10}k` : String(count))
      : h('span.habit-cell-dot', { 'aria-hidden': 'true' }));
}

/** Roving-tabindex arrow-key navigation over the grid cells. */
function enableGridKeys(table) {
  table.addEventListener('focusin', (e) => {
    const cell = e.target.closest('.habit-cell');
    if (!cell) return;
    table.querySelectorAll('.habit-cell[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', '-1'));
    cell.setAttribute('tabindex', '0');
  });
  table.addEventListener('keydown', (e) => {
    const cell = e.target.closest('.habit-cell');
    if (!cell) return;
    const moves = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -7], End: [0, 7] };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    const rowCount = table.querySelectorAll('tbody tr').length;
    const r = Math.min(rowCount - 1, Math.max(0, Number(cell.dataset.row) + move[0]));
    const c = Math.min(6, Math.max(0, Number(cell.dataset.col) + move[1]));
    const next = table.querySelector(`.habit-cell[data-row="${r}"][data-col="${c}"]`);
    if (next && !next.disabled) next.focus();
  });
}

function rowSummary(habit, days, index) {
  const scheduledDays = days.filter((d) => isScheduled(habit, d) && d <= today());
  const done = days.filter((d) => isDone(habit, index.count(habit.id, d))).length;
  const goal = habit.timesPerWeek || days.filter((d) => isScheduled(habit, d)).length;
  const met = done >= goal && goal > 0;
  return h('td.habit-week-total',
    h('span', { class: ['habit-week-score', met && 'is-met'], title: `${done} done of ${goal} planned this week` },
      met && icon('check', { size: 12, strokeWidth: 3 }), `${done}/${goal}`),
    h('small', scheduledDays.length ? `${percent(Math.min(done, scheduledDays.length), scheduledDays.length)}%` : ''));
}

/** Render the week grid. */
export function renderWeek(container, { habits, weekStart, onWeekChange, onOpen, onCreate }) {
  const days = range(weekStart, addDays(weekStart, 6));
  const index = buildLogIndex();
  const isCurrentWeek = days.includes(today());

  const nav = h('div.habits-week-nav',
    iconButton('chevronLeft', 'Previous week', () => onWeekChange(addDays(weekStart, -7))),
    h('strong.habits-week-label', { 'aria-live': 'polite' }, weekLabel(weekStart)),
    (() => {
      const next = iconButton('chevronRight', 'Next week', () => onWeekChange(addDays(weekStart, 7)));
      next.disabled = isCurrentWeek;
      return next;
    })(),
    !isCurrentWeek && button('This week', { variant: 'ghost', size: 'sm', onClick: () => onWeekChange(null) }));

  if (!habits.length) {
    mount(container, nav, emptyState({ icon: 'calendar', title: 'No habits to show', text: 'Habits you add will appear here as a weekly grid.', action: onCreate }));
    return;
  }

  const head = h('thead', h('tr',
    h('th.habit-week-name', { scope: 'col' }, 'Habit'),
    days.map((d) => h('th', { scope: 'col', class: ['habit-week-day', d === today() && 'is-today'] },
      h('span', WEEKDAYS_SHORT[fromKey(d).getDay()]),
      h('small', String(fromKey(d).getDate())))),
    h('th.habit-week-total', { scope: 'col' }, 'Week')));

  const body = h('tbody', habits.map((habit, r) => h('tr', { style: { '--habit-color': habit.color } },
    h('th.habit-week-name', { scope: 'row' },
      h('button.habit-week-habit', { type: 'button', onclick: () => onOpen(habit), title: `Open ${habit.name}` },
        habitBadge(habit, 28), h('span', habit.name))),
    days.map((d, c) => h('td', cellButton(habit, d, index.count(habit.id, d), r, c))),
    rowSummary(habit, days, index))));

  const foot = h('tfoot', h('tr',
    h('th.habit-week-name', { scope: 'row' }, 'Daily'),
    days.map((d) => {
      const sched = habits.filter((hb) => isScheduled(hb, d));
      const done = sched.filter((hb) => isDone(hb, index.count(hb.id, d))).length;
      const pct = sched.length ? percent(done, sched.length) : null;
      return h('td.habit-week-daily', { style: { '--pct': `${pct ?? 0}%` }, title: pct == null ? 'Nothing scheduled' : `${done} of ${sched.length} done` },
        d > today() || pct == null ? '–' : `${pct}%`);
    }),
    h('td')));

  const table = h('table.habit-week-table', { 'aria-label': `Habits for the week of ${weekLabel(weekStart)}` }, head, body, foot);
  enableGridKeys(table);

  mount(container,
    nav,
    h('div.card.habits-week-card', h('div.habits-week-scroll', table)),
    h('p.habits-hint', 'Click a cell to toggle. ', h('kbd', 'Shift'), '+click or right-click to add a note or exact amount. Arrow keys move between cells.'));
}

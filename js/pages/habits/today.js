// "Today" tab: tap-to-complete list for one day with +/- counters.

import { h, mount } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { dateStepper, progressBar, iconButton, emptyState, badge } from '../../core/ui.js';
import { ring } from '../../core/charts.js';
import { today, formatTime, relativeDay } from '../../core/dates.js';
import {
  isScheduled, isDone, habitTarget, buildLogIndex, toggleDay, increment, streakInfo, targetLabel, scheduleLabel,
} from './model.js';
import { habitBadge, countLabel, celebrate, openLogEditor, streakPill } from './shared.js';

/** Step size for +/- buttons: 1 for small targets, larger for e.g. 8000 steps. */
export function stepFor(habit) {
  const target = habitTarget(habit);
  if (target < 50) return 1;
  return Math.max(1, 10 ** (Math.floor(Math.log10(target)) - 1));
}

function encouragement(done, scheduled) {
  if (!scheduled) return 'Nothing scheduled. Enjoy the rest day.';
  if (done === scheduled) return 'Everything done. Great consistency!';
  const left = scheduled - done;
  if (done === 0) return `${left} habit${left === 1 ? '' : 's'} to go. Start with the easiest one.`;
  if (done / scheduled >= 0.5) return `Over halfway there. ${left} left.`;
  return `${left} habit${left === 1 ? '' : 's'} left. Keep going.`;
}

function summaryCard(date, scheduledList, index, onDateChange) {
  const done = scheduledList.filter((hb) => isDone(hb, index.count(hb.id, date))).length;
  const total = scheduledList.length;
  return h('section.card.habits-summary',
    h('div.habits-summary-ring',
      ring({ value: done, max: total || 1, size: 96, stroke: 9, label: total ? `${done}/${total}` : '—', sublabel: 'done' })),
    h('div.habits-summary-text',
      h('h3', relativeDay(date)),
      h('p', encouragement(done, total)),
      dateStepper(date, onDateChange)));
}

function checkControl(habit, date, count) {
  const done = isDone(habit, count);
  return h('button', {
    type: 'button',
    class: ['habit-toggle', done && 'is-done'],
    'aria-pressed': String(done),
    'aria-label': `${done ? 'Unmark' : 'Mark'} ${habit.name} as done`,
    dataset: { focus: `toggle-${habit.id}` },
    onclick: () => celebrate(habit, toggleDay(habit, date), date),
  }, icon('check', { size: 22, strokeWidth: 3 }));
}

function countControl(habit, date, count) {
  const step = stepFor(habit);
  const done = isDone(habit, count);
  const minus = iconButton('minus', `Decrease ${habit.name} by ${step}`, () => celebrate(habit, increment(habit, date, -step), date), { className: 'habit-step' });
  minus.disabled = count <= 0;
  minus.dataset.focus = `minus-${habit.id}`;
  const plus = iconButton('plus', `Increase ${habit.name} by ${step}`, () => celebrate(habit, increment(habit, date, step), date), { className: 'habit-step' });
  plus.dataset.focus = `plus-${habit.id}`;
  return h('div', { class: ['habit-counter', done && 'is-done'] },
    minus,
    h('button.habit-count-value', {
      type: 'button',
      title: 'Set an exact amount',
      'aria-label': `${habit.name}: ${countLabel(habit, count)}. Set an exact amount`,
      dataset: { focus: `value-${habit.id}` },
      onclick: () => openLogEditor(habit, date),
    }, h('strong', count.toLocaleString()), h('small', `/ ${habitTarget(habit).toLocaleString()}`)),
    plus);
}

function habitRow(habit, date, index, { onOpen, shortcut }) {
  const count = index.count(habit.id, date);
  const log = index.get(habit.id, date);
  const done = isDone(habit, count);
  const { current } = streakInfo(habit);
  const meta = [
    streakPill(current),
    h('span', targetLabel(habit)),
    habit.reminderTime && h('span.habit-meta-item', icon('clock', { size: 12 }), formatTime(habit.reminderTime)),
    log?.note && h('span.habit-meta-item', { title: log.note }, icon('book', { size: 12 }), 'Note'),
  ];
  return h('li', { class: ['habit-row', done && 'is-done'], style: { '--habit-color': habit.color } },
    shortcut && h('kbd.habit-shortcut', { 'aria-hidden': 'true' }, shortcut),
    habitBadge(habit, 40),
    h('div.habit-row-main',
      h('button.habit-row-name', { type: 'button', onclick: () => onOpen(habit), 'aria-label': `Open ${habit.name} details` }, habit.name),
      h('div.habit-row-meta', meta),
      habit.kind === 'count' && progressBar(count, habitTarget(habit), { label: `${habit.name} progress` })),
    h('div.habit-row-controls',
      iconButton('edit', `Note for ${habit.name}`, () => openLogEditor(habit, date), { className: 'habit-note-btn', size: 16 }),
      habit.kind === 'count' ? countControl(habit, date, count) : checkControl(habit, date, count)));
}

/**
 * Render the Today tab into `container`.
 * Returns the ordered scheduled habits so keyboard shortcuts can target them.
 */
export function renderToday(container, { habits, date, onDateChange, onOpen, onCreate }) {
  const index = buildLogIndex();
  const scheduled = habits.filter((hb) => isScheduled(hb, date));
  const others = habits.filter((hb) => !isScheduled(hb, date));

  if (!habits.length) {
    mount(container, emptyState({
      icon: 'habits',
      title: 'No habits here yet',
      text: 'Create a habit or pick one from the ideas gallery to start building streaks.',
      action: onCreate,
    }));
    return [];
  }

  const shortcutFor = (i) => (i < 9 ? String(i + 1) : null);
  const ordered = scheduled;

  mount(container,
    summaryCard(date, scheduled, index, onDateChange),
    scheduled.length
      ? h('section.habits-today-section',
        h('div.between', h('h3.section-title', 'Scheduled'), badge(`${scheduled.length}`, 'neutral')),
        h('ul.habit-list', ordered.map((hb, i) => habitRow(hb, date, index, { onOpen, shortcut: shortcutFor(i) }))))
      : h('div.callout', icon('info', { size: 18 }), h('span', 'No habits are scheduled for this day. You can still log any habit below.')),
    others.length > 0 && h('details.habits-unscheduled', { open: !scheduled.length },
      h('summary', `Not scheduled ${date === today() ? 'today' : 'this day'} (${others.length})`),
      h('ul.habit-list.is-muted', others.map((hb) => {
        const rowEl = habitRow(hb, date, index, { onOpen });
        rowEl.querySelector('.habit-row-meta').appendChild(h('span.habit-meta-item', icon('calendar', { size: 12 }), scheduleLabel(hb)));
        return rowEl;
      }))),
    scheduled.length > 0 && h('p.habits-hint', h('kbd', '1'), '–', h('kbd', '9'), ' toggle a habit · ', h('kbd', '←'), h('kbd', '→'), ' change day · ', h('kbd', 'N'), ' new habit'));
  return ordered;
}

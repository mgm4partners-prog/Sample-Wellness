// Month calendar colored by daily average mood, with a day detail panel.

import { h } from '../../core/dom.js';
import { iconButton, button, emptyState } from '../../core/ui.js';
import { today, addDays, addMonths, startOfMonth, endOfMonth, startOfWeek, formatMonth, formatDay, relativeDay, range, WEEKDAYS_SHORT, isFuture } from '../../core/dates.js';
import { round } from '../../core/stats.js';
import { MOOD_LEVELS, moodLevel } from '../../data/emotions.js';
import { allMoods, dailyAverages, avgOf, oldestFirst } from './model.js';
import { entryCard, moodFace } from './entries.js';

/** Level distribution bar for a set of entries. */
function distribution(entries) {
  const total = entries.length;
  return h('div.mood-dist',
    h('div.mood-dist-bar', { role: 'img', 'aria-label': MOOD_LEVELS.map((lv) => `${lv.label}: ${entries.filter((e) => e.score === lv.score).length}`).join(', ') },
      MOOD_LEVELS.map((lv) => {
        const n = entries.filter((e) => e.score === lv.score).length;
        return n ? h('span.mood-dist-seg', { style: { width: `${(n / total) * 100}%`, background: lv.color }, title: `${lv.label}: ${n}` }) : null;
      })),
    h('ul.mood-dist-legend', MOOD_LEVELS.map((lv) => h('li', h('span.mood-dist-swatch', { style: { background: lv.color } }), `${lv.emoji} ${entries.filter((e) => e.score === lv.score).length}`))));
}

/**
 * calendarView({ state: {month, selected}, weekStart, onState, onEdit, onAddFor })
 */
export function calendarView({ state, weekStart = 1, onState, onEdit, onAddFor }) {
  const month = startOfMonth(state.month);
  const last = endOfMonth(month);
  const gridStart = startOfWeek(month, weekStart);
  const gridEnd = addDays(startOfWeek(last, weekStart), 6);
  const cells = range(gridStart, gridEnd);
  const entries = allMoods().filter((m) => m.date >= month && m.date <= last);
  const avgs = dailyAverages(entries);
  const counts = {};
  for (const e of entries) counts[e.date] = (counts[e.date] || 0) + 1;
  const selected = state.selected && state.selected >= month && state.selected <= last ? state.selected : null;

  const moveSelection = (delta) => {
    const next = addDays(selected || (today() >= month && today() <= last ? today() : month), delta);
    if (isFuture(next)) return;
    onState({ selected: next, month: startOfMonth(next) }, { focusCell: true });
  };

  const grid = h('div.mood-cal-grid', {
    role: 'grid', 'aria-label': formatMonth(month),
    onkeydown: (e) => {
      const map = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (map[e.key]) { e.preventDefault(); moveSelection(map[e.key]); }
    },
  },
  Array.from({ length: 7 }, (_, i) => h('div.mood-cal-wd', { role: 'columnheader' }, WEEKDAYS_SHORT[(weekStart + i) % 7])),
  cells.map((key) => {
    const inMonth = key >= month && key <= last;
    const avg = avgs[key];
    const lv = moodLevel(avg);
    const future = isFuture(key);
    const label = `${formatDay(key)}${avg != null ? `, average mood ${round(avg, 1)} (${lv.label}), ${counts[key]} check-ins` : ', no check-ins'}`;
    return h('button', {
      type: 'button',
      role: 'gridcell',
      class: ['mood-cal-cell', !inMonth && 'is-outside', lv && 'has-mood', key === today() && 'is-today', key === selected && 'is-selected', future && 'is-future'],
      style: lv ? { '--level-color': lv.color } : null,
      disabled: future || !inMonth,
      tabIndex: key === (selected || (today() >= month && today() <= last ? today() : month)) ? 0 : -1,
      'aria-label': label,
      'aria-selected': String(key === selected),
      dataset: { key },
      onclick: () => onState({ selected: key }, { focusCell: true }),
    },
    h('span.mood-cal-num', String(Number(key.slice(8)))),
    lv && h('span.mood-cal-emoji', { 'aria-hidden': 'true' }, lv.emoji),
    counts[key] > 1 && h('span.mood-cal-count', { 'aria-hidden': 'true' }, `×${counts[key]}`));
  }));

  const nextMonth = addMonths(month, 1);
  const nextBtn = iconButton('chevronRight', 'Next month', () => onState({ month: nextMonth, selected: null }));
  nextBtn.disabled = nextMonth > today();
  const header = h('div.mood-cal-head',
    iconButton('chevronLeft', 'Previous month', () => onState({ month: addMonths(month, -1), selected: null })),
    h('h3.mood-cal-title', formatMonth(month)),
    nextBtn,
    month !== startOfMonth(today()) && button('This month', { size: 'sm', variant: 'ghost', onClick: () => onState({ month: startOfMonth(today()), selected: today() }) }));

  const monthAvg = avgOf(entries, 'score');
  const monthSummary = h('div.mood-cal-summary',
    h('div.mood-cal-stat', h('small', 'Average'), h('strong', monthAvg == null ? '—' : `${moodLevel(monthAvg).emoji} ${round(monthAvg, 1)}`)),
    h('div.mood-cal-stat', h('small', 'Days logged'), h('strong', `${Object.keys(avgs).length}/${range(month, last < today() ? last : today()).length || 0}`)),
    h('div.mood-cal-stat', h('small', 'Check-ins'), h('strong', String(entries.length))),
    entries.length ? distribution(entries) : null);

  return h('div.mood-cal-layout',
    h('section.card.mood-cal-card', h('div.card-body', header, grid, monthSummary)),
    dayPanel(selected, { onEdit, onAddFor }));
}

function dayPanel(day, { onEdit, onAddFor }) {
  if (!day) {
    return h('section.card.mood-cal-detail', h('div.card-body',
      emptyState({ icon: 'calendar', title: 'Pick a day', text: 'Select a date to see its check-ins. Use the arrow keys to move between days.' })));
  }
  const list = allMoods().filter((m) => m.date === day).sort(oldestFirst);
  const avg = avgOf(list, 'score');
  return h('section.card.mood-cal-detail', { 'aria-live': 'polite' },
    h('header.card-header',
      h('div.card-heading', moodFace(avg, { size: 'sm' }), h('div', h('h3.card-title', relativeDay(day)), h('p.card-subtitle', formatDay(day, { year: true })))),
      h('div.card-actions', button('Add', { size: 'sm', variant: 'soft', icon: 'plus', onClick: () => onAddFor(day) }))),
    h('div.card-body', list.length
      ? h('div.mood-day-entries', list.map((e) => entryCard(e, { onEdit })))
      : h('p.mood-muted', 'No check-ins on this day.')));
}

// Log tab: workouts grouped by week with weekly totals against the goal.

import { h, mount, debounce } from '../../core/dom.js';
import { button, card, emptyState, searchBox, chip, badge, progressBar } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { list, getSettings } from '../../core/store.js';
import { startOfWeek, addDays, today, relativeDay, formatDay, formatTime, formatDuration } from '../../core/dates.js';
import { formatNumber } from '../../core/stats.js';
import { fmtDistance } from '../../core/units.js';
import { WORKOUT_TYPES, typeInfo } from './constants.js';
import { sortWorkouts, totalsFor, workoutSetCount, workoutVolume, formatVolume } from './calc.js';

const WEEKS_PAGE = 6;

function weekLabel(start, weekStart) {
  const current = startOfWeek(today(), weekStart);
  if (start === current) return 'This week';
  if (start === addDays(current, -7)) return 'Last week';
  const end = addDays(start, 6);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${formatDay(start, { weekday: false })} – ${sameMonth ? Number(end.slice(8)) : formatDay(end, { weekday: false })}`;
}

function matchesQuery(w, q) {
  if (!q) return true;
  const hay = [w.title, w.note, typeInfo(w.type).label, ...(w.exercises || []).map((ex) => ex.name)].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every((term) => hay.includes(term));
}

function workoutMeta(w) {
  const parts = [relativeDay(w.date)];
  if (w.time) parts.push(formatTime(w.time));
  parts.push(formatDuration(w.durationMin));
  if (w.calories) parts.push(`${formatNumber(w.calories)} kcal`);
  if (w.distanceKm) parts.push(fmtDistance(w.distanceKm));
  const sets = workoutSetCount(w);
  if (sets) parts.push(`${sets} sets`);
  const vol = workoutVolume(w);
  if (vol) parts.push(formatVolume(vol));
  return parts.join(' · ');
}

function workoutRow(w, onOpen) {
  const t = typeInfo(w.type);
  return h('button.wk-log-item', { type: 'button', onclick: () => onOpen(w), style: { '--wk-type-color': t.color } },
    h('span.wk-type-icon', icon(t.icon, { size: 18 })),
    h('span.wk-log-main',
      h('span.wk-log-title', w.title || t.label),
      h('span.wk-log-meta', workoutMeta(w)),
      w.exercises && w.exercises.length
        ? h('span.wk-log-exercises', w.exercises.slice(0, 4).map((ex) => ex.name).join(', ') + (w.exercises.length > 4 ? ` +${w.exercises.length - 4}` : ''))
        : null),
    w.intensity ? h('span.wk-intensity', { title: `Intensity ${w.intensity}/5`, 'aria-label': `Intensity ${w.intensity} of 5` },
      [1, 2, 3, 4, 5].map((i) => h('span', { class: ['wk-intensity-dot', i <= w.intensity && 'is-on'] }))) : null,
    icon('chevronRight', { size: 16, className: 'wk-log-chevron' }));
}

function weekGroup(week, goal, weekStart, onOpen) {
  const totals = totalsFor(week.shown);
  const count = week.all.length;
  const met = count >= goal;
  return h('section.card.wk-week',
    h('header.wk-week-head',
      h('div.wk-week-title',
        h('h3', weekLabel(week.start, weekStart)),
        badge(`${count}/${goal} workouts`, met ? 'success' : count ? 'accent' : 'neutral'),
        met ? h('span.wk-week-met', icon('checkCircle', { size: 16 }), 'Goal met') : null),
      h('div.wk-week-totals',
        h('span', icon('clock', { size: 14 }), formatDuration(totals.minutes)),
        totals.calories ? h('span', icon('flame', { size: 14 }), `${formatNumber(totals.calories)} kcal`) : null,
        totals.distanceKm ? h('span', icon('footprints', { size: 14 }), fmtDistance(Math.round(totals.distanceKm * 100) / 100)) : null)),
    progressBar(count, goal, { label: `Weekly goal progress ${count} of ${goal}`, tone: met ? 'success' : undefined }),
    week.shown.length
      ? h('div.wk-week-list', week.shown.map((w) => workoutRow(w, onOpen)))
      : h('p.wk-week-empty', week.all.length ? 'No workouts match the current filter.' : 'Nothing logged yet this week.'));
}

/**
 * Render the log tab.
 * viewState = { logType, logQuery, logWeeks }, handlers = { onOpen(workout), onNew(), onBrowseRoutines() }
 */
export function renderLogTab(container, viewState, handlers) {
  const settings = getSettings();
  const weekStart = Number(settings.weekStart ?? 1);
  const goal = Math.max(1, Number(settings.workoutGoalPerWeek) || 3);
  const all = sortWorkouts(list('workouts'));

  if (!all.length) {
    mount(container, card({},
      emptyState({
        icon: 'dumbbell',
        title: 'No workouts yet',
        text: 'Log a session you already did, start a live workout with timers, or pick a starter routine.',
        action: h('div.cluster.wk-center',
          button('Log workout', { variant: 'primary', icon: 'plus', onClick: handlers.onNew }),
          button('Browse routines', { variant: 'secondary', icon: 'copy', onClick: handlers.onBrowseRoutines })),
      })));
    return;
  }

  const listSlot = h('div.wk-week-stack');
  const typeChips = h('div.pill-row.wk-type-chips');
  const usedTypes = WORKOUT_TYPES.filter((t) => all.some((w) => w.type === t.value));

  function renderChips() {
    mount(typeChips,
      chip('All', { active: !viewState.logType, onClick: () => { viewState.logType = ''; renderChips(); renderList(); } }),
      usedTypes.map((t) => chip(t.label, {
        active: viewState.logType === t.value,
        onClick: () => { viewState.logType = viewState.logType === t.value ? '' : t.value; renderChips(); renderList(); },
      })));
  }

  function renderList() {
    const filtered = all.filter((w) => (!viewState.logType || w.type === viewState.logType) && matchesQuery(w, viewState.logQuery));
    const groups = new Map();
    const currentWeek = startOfWeek(today(), weekStart);
    groups.set(currentWeek, { start: currentWeek, all: [], shown: [] });
    for (const w of all) {
      const k = startOfWeek(w.date, weekStart);
      if (!groups.has(k)) groups.set(k, { start: k, all: [], shown: [] });
      groups.get(k).all.push(w);
    }
    for (const w of filtered) groups.get(startOfWeek(w.date, weekStart)).shown.push(w);
    const filtering = !!(viewState.logType || viewState.logQuery);
    const weeks = Array.from(groups.values())
      .filter((g) => !filtering || g.shown.length || g.start === currentWeek)
      .sort((a, b) => (a.start < b.start ? 1 : -1));
    const limit = viewState.logWeeks || WEEKS_PAGE;
    const visible = weeks.slice(0, limit);
    mount(listSlot,
      filtering && !filtered.length ? card({}, emptyState({ icon: 'search', title: 'No matching workouts', text: 'Try a different search or type filter.' })) : null,
      visible.map((wk) => weekGroup(wk, goal, weekStart, handlers.onOpen)),
      weeks.length > limit
        ? h('div.wk-center', button(`Show older weeks (${weeks.length - limit} more)`, {
          variant: 'secondary',
          icon: 'chevronDown',
          onClick: () => { viewState.logWeeks = limit + WEEKS_PAGE; renderList(); },
        }))
        : null);
  }

  const onSearch = debounce((value) => { viewState.logQuery = value; renderList(); }, 150);

  mount(container,
    h('div.wk-toolbar',
      searchBox(onSearch, { placeholder: 'Search workouts, notes or exercises', value: viewState.logQuery || '' }),
      typeChips),
    listSlot);
  renderChips();
  renderList();
}

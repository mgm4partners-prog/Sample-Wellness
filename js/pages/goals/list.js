// Goals overview: summary tiles, filters, sorting and goal cards.

import { h, mount } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import {
  statTile, segmented, chip, select, searchBox, button, progressBar, emptyState, field,
} from '../../core/ui.js';
import { sparkline } from '../../core/charts.js';
import { formatDay, today } from '../../core/dates.js';
import {
  GOAL_CATEGORIES, STATUS_OPTIONS, SORT_OPTIONS, allGoals, goalLogs, progress, paceStatus, sortGoals,
  categoryLabel, deadlineLabel, projection, toggleMilestone,
} from './model.js';
import { progressText, paceBadge, goalSwatch, openLogDialog, celebrateGoal } from './shared.js';

function summaryTiles(goals, onFilter) {
  const active = goals.filter((g) => g.status === 'active');
  const paces = active.map((g) => paceStatus(g).key);
  const onTrack = paces.filter((k) => k === 'on-track' || k === 'completed').length;
  const behind = paces.filter((k) => k === 'behind' || k === 'overdue').length;
  const year = today().slice(0, 4);
  const doneThisYear = goals.filter((g) => g.status === 'completed' && String(g.completedAt || g.updatedAt).startsWith(year)).length;
  return h('div.grid.grid-4.goals-summary',
    statTile({ label: 'Active goals', value: active.length, icon: 'target', onClick: () => onFilter('active', 'deadline') }),
    statTile({ label: 'On track', value: onTrack, icon: 'trendUp', tone: onTrack ? 'success' : undefined, hint: active.length ? `${Math.round((onTrack / active.length) * 100)}% of active` : '' }),
    statTile({ label: 'Need attention', value: behind, icon: 'alert', tone: behind ? 'warning' : undefined, hint: behind ? 'Behind or overdue' : 'All good', onClick: behind ? () => onFilter('active', 'behind') : undefined }),
    statTile({ label: `Completed in ${year}`, value: doneThisYear, icon: 'trophy', onClick: () => onFilter('completed', 'recent') }));
}

function nextMilestoneAction(goal) {
  const next = (goal.milestones || []).find((m) => !m.done);
  if (!next || goal.status !== 'active') return null;
  return h('button.goal-next-ms', {
    type: 'button',
    title: 'Mark this milestone complete',
    onclick: (e) => {
      e.stopPropagation();
      const { reached } = toggleMilestone(goal, next.id);
      if (reached) celebrateGoal(goal);
    },
  }, h('span.goal-next-ms-box', { 'aria-hidden': 'true' }, icon('check', { size: 12, strokeWidth: 3 })), h('span', `Next: ${next.title}`));
}

function goalCard(goal, onOpen) {
  const logs = goalLogs(goal.id);
  const p = progress(goal, logs);
  const pace = paceStatus(goal, logs);
  const proj = goal.status === 'active' ? projection(goal, logs) : null;
  const values = logs.map((l) => Number(l.value));
  return h('article', {
    class: ['goal-card', `is-${goal.status}`, `pace-${pace.key}`],
    style: { '--goal-color': goal.color },
  },
  h('header.goal-card-head',
    h('span.goal-card-category', goalSwatch(goal, 10), categoryLabel(goal.category)),
    paceBadge(goal, logs)),
  h('h3.goal-card-title', h('button', { type: 'button', onclick: () => onOpen(goal) }, goal.title)),
  h('div.goal-card-progress',
    h('div.between',
      h('span.goal-card-values', progressText(goal, logs)),
      h('strong.goal-card-pct', `${Math.round(p * 100)}%`)),
    progressBar(p * 100, 100, { label: `${goal.title} progress` })),
  goal.type === 'numeric' && values.length >= 2 && h('div.goal-card-spark', sparkline([Number(goal.start), ...values], { width: 120, height: 28, color: goal.color })),
  goal.type === 'milestones' && nextMilestoneAction(goal),
  h('footer.goal-card-foot',
    h('span.goal-card-meta', icon('calendar', { size: 14 }),
      goal.status === 'completed' && goal.completedAt ? `Completed ${formatDay(goal.completedAt, { weekday: false })}` : deadlineLabel(goal)),
    proj?.date && h('span.goal-card-meta', { title: 'Projected from your trend so far' }, icon('trendUp', { size: 14 }), `ETA ${formatDay(proj.date, { weekday: false })}`),
    h('span.spacer'),
    goal.type === 'numeric' && goal.status === 'active'
      && button('Log', { size: 'sm', variant: 'soft', icon: 'plus', onClick: (e) => { e.stopPropagation(); openLogDialog(goal); }, attrs: { 'aria-label': `Log progress for ${goal.title}` } })));
}

function emptyFor(state, onCreate, hasAny) {
  if (!hasAny) {
    return emptyState({
      icon: 'target',
      title: 'Set your first goal',
      text: 'Goals can be a number to reach (run 100 km, read 12 books) or a checklist of milestones.',
      action: onCreate,
    });
  }
  const which = STATUS_OPTIONS.find((s) => s.value === state.status)?.label.toLowerCase() || '';
  return emptyState({
    icon: 'filter',
    title: state.query || state.category !== 'all' ? 'No goals match these filters' : `No ${which} goals`,
    text: state.status === 'completed' ? 'Completed goals will be celebrated here.' : 'Try a different filter.',
  });
}

function visibleGoals(goals, state) {
  const q = state.query.toLowerCase();
  return sortGoals(goals.filter((g) => (state.status === 'all' || g.status === state.status)
    && (state.category === 'all' || g.category === state.category)
    && (!q || g.title.toLowerCase().includes(q) || (g.note || '').toLowerCase().includes(q))), state.sort);
}

function resultsContent(goals, state, onOpen, onCreate) {
  const visible = visibleGoals(goals, state);
  return visible.length
    ? h('div.goals-grid', visible.map((g) => goalCard(g, onOpen)))
    : emptyFor(state, onCreate, goals.length > 0);
}

/**
 * Render the overview.
 * state: { status, category, sort, query }; update(patch, opts) changes state and re-renders.
 */
export function renderGoalList(container, { state, update, onOpen, onCreate }) {
  const goals = allGoals();
  const counts = Object.fromEntries(STATUS_OPTIONS.map((s) => [s.value, s.value === 'all' ? goals.length : goals.filter((g) => g.status === s.value).length]));
  const usedCats = new Set(goals.filter((g) => state.status === 'all' || g.status === state.status).map((g) => g.category));

  const toolbar = h('div.goals-toolbar',
    segmented(STATUS_OPTIONS.map((s) => ({ value: s.value, label: `${s.label} ${counts[s.value]}` })), state.status, (v) => update({ status: v, category: 'all' }), { name: 'goal-status' }),
    h('div.goals-toolbar-right',
      searchBox((v) => update({ query: v }, { resultsOnly: true }), { placeholder: 'Search goals…', value: state.query }),
      field('Sort by', select('sort', SORT_OPTIONS, state.sort, { onChange: (e) => update({ sort: e.target.value }) }), { className: 'goals-sort' })));

  const cats = GOAL_CATEGORIES.filter((c) => usedCats.has(c.value));
  const chips = cats.length > 1 && h('div.pill-row.goals-cats', { role: 'group', 'aria-label': 'Filter by category' },
    chip('All', { active: state.category === 'all', onClick: () => update({ category: 'all' }) }),
    cats.map((c) => chip(c.label, { active: state.category === c.value, onClick: () => update({ category: c.value }) })));

  mount(container,
    goals.length > 0 && summaryTiles(goals, (status, sort) => update({ status, sort, category: 'all', query: '' })),
    goals.length > 0 && toolbar,
    chips,
    h('div.goals-results', { 'aria-live': 'polite' }, resultsContent(goals, state, onOpen, onCreate)));
}

/** Re-render only the results (used while typing in search so focus stays put). */
export function renderGoalResults(container, { state, onOpen, onCreate }) {
  const results = container.querySelector('.goals-results');
  if (!results) return false;
  mount(results, resultsContent(allGoals(), state, onOpen, onCreate));
  return true;
}

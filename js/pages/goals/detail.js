// Goal detail: progress overview, pace and projection, chart, milestones, history and notes.

import { h, mount, debounce } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import store from '../../core/store.js';
import {
  button, card, emptyState, moreMenu, iconButton, segmented, badge, confirmDialog, toast, grid,
} from '../../core/ui.js';
import { ring, lineChart } from '../../core/charts.js';
import { today, addDays, formatDay, relativeDay, MONTHS_SHORT, fromKey } from '../../core/dates.js';
import { formatNumber, round } from '../../core/stats.js';
import {
  goalLogs, progress, currentValue, remaining, paceStatus, projection, plannedValueOn, requiredWeeklyPace,
  deadlineLabel, daysLeft, categoryLabel, formatValue, milestoneStats, toggleMilestone, saveMilestones,
  setStatus, deleteGoal, duplicateGoal, removeLog, daysFromToday, isIncreasing,
} from './model.js';
import { paceBadge, openLogDialog, celebrateGoal } from './shared.js';
import { openGoalForm } from './form.js';

const CHART_RANGES = [
  { value: 'all', label: 'All' },
  { value: '90', label: '90 days' },
  { value: '30', label: '30 days' },
];

const shortDate = (key) => {
  const d = fromKey(key);
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
};

/* ------------------------------------------------------------ Actions */

async function confirmDeleteGoal(goal, ctx) {
  const ok = await confirmDialog({
    title: `Delete "${goal.title}"?`,
    message: 'The goal and its full progress history will be permanently removed.',
    confirmLabel: 'Delete goal',
    danger: true,
  });
  if (!ok) return;
  deleteGoal(goal.id);
  toast('Goal deleted');
  ctx.navigate('/goals');
}

function statusMenu(goal, ctx) {
  const items = [];
  if (goal.status === 'active') {
    items.push({ label: 'Mark completed', icon: 'trophy', onClick: () => { setStatus(goal, 'completed'); toast('Goal marked completed', { tone: 'celebrate' }); } });
    items.push({ label: 'Abandon', icon: 'x', onClick: () => { setStatus(goal, 'abandoned'); toast('Goal moved to abandoned', { action: { label: 'Undo', onClick: () => setStatus(goal, 'active') } }); } });
  } else {
    items.push({ label: 'Reactivate', icon: 'refresh', onClick: () => { setStatus(goal, 'active'); toast('Goal is active again', { tone: 'success' }); } });
  }
  items.push({ label: 'Duplicate', icon: 'copy', onClick: () => { const copy = duplicateGoal(goal); toast('Goal duplicated', { tone: 'success' }); ctx.navigate(`/goals?id=${encodeURIComponent(copy.id)}`); } });
  items.push({ label: 'Delete', icon: 'trash', danger: true, onClick: () => confirmDeleteGoal(goal, ctx) });
  return moreMenu(items, `More actions for ${goal.title}`);
}

/* ------------------------------------------------------------ Sections */

function hero(goal, logs, ctx) {
  return h('section.card.goal-hero', { style: { '--goal-color': goal.color } },
    h('div.goal-hero-text',
      h('div.cluster',
        badge(categoryLabel(goal.category), 'neutral'),
        paceBadge(goal, logs),
        goal.type === 'milestones' && badge('Checklist', 'info')),
      h('h2.goal-hero-title', goal.title),
      h('p.goal-hero-sub', icon('calendar', { size: 14 }),
        `Started ${formatDay(goal.startDate, { weekday: false })}`,
        goal.deadline && ` · ${deadlineLabel(goal)}`)),
    h('div.goal-hero-actions',
      goal.type === 'numeric' && goal.status === 'active' && button('Log progress', { variant: 'primary', icon: 'plus', onClick: () => openLogDialog(goal) }),
      button('Edit', { icon: 'edit', onClick: () => openGoalForm({ goal }) }),
      statusMenu(goal, ctx)));
}

function overviewCard(goal, logs) {
  const p = progress(goal, logs);
  const proj = goal.status === 'active' ? projection(goal, logs) : null;
  const weekly = requiredWeeklyPace(goal, logs);
  const isNumeric = goal.type === 'numeric';
  const unitLabel = isNumeric ? goal.unit : 'milestones';
  const rows = isNumeric
    ? [
      ['Start', formatValue(goal.start, goal.unit)],
      ['Current', formatValue(currentValue(goal, logs), goal.unit)],
      ['Target', formatValue(goal.target, goal.unit)],
      ['Remaining', formatValue(remaining(goal, logs), goal.unit)],
    ]
    : [
      ['Completed', `${milestoneStats(goal).done}`],
      ['Remaining', `${remaining(goal, logs)}`],
      ['Total', `${milestoneStats(goal).total}`],
    ];
  if (goal.deadline) rows.push(['Deadline', formatDay(goal.deadline)]);
  if (proj?.date) rows.push(['Projected finish', formatDay(proj.date)]);
  if (weekly) rows.push(['Needed per week', `${formatNumber(weekly, 2)} ${unitLabel}`.trim()]);

  return card({ title: 'Progress', icon: 'target', className: 'goal-overview' },
    h('div.goal-overview-body',
      h('div.goal-overview-ring',
        ring({ value: p * 100, max: 100, size: 132, stroke: 12, label: `${Math.round(p * 100)}%`, sublabel: goal.status === 'completed' ? 'complete' : 'done', color: goal.color })),
      h('dl.kv.goal-kv', rows.map(([k, val]) => [h('dt', k), h('dd', val)]))));
}

/** A plain-language explanation of the goal's pace. */
function paceCallout(goal, logs) {
  if (goal.status === 'completed') {
    return h('div.callout.is-success', icon('trophy', { size: 18 }), h('span', `Completed${goal.completedAt ? ` on ${formatDay(goal.completedAt)}` : ''}. Well done!`));
  }
  if (goal.status === 'abandoned') {
    return h('div.callout', icon('info', { size: 18 }), h('span', 'This goal is abandoned. Reactivate it from the menu if you want to pick it up again.'));
  }
  const pace = paceStatus(goal, logs);
  const proj = projection(goal, logs);
  const left = daysLeft(goal);
  const unit = goal.type === 'numeric' ? goal.unit : 'milestones';
  const weekly = requiredWeeklyPace(goal, logs);
  let text;
  let tone = '';
  if (pace.key === 'completed') {
    text = 'Target reached! Mark the goal as completed from the menu to celebrate.';
    tone = 'is-success';
  } else if (pace.key === 'overdue') {
    text = `The deadline passed ${-left} day${left === -1 ? '' : 's'} ago. Extend it or decide whether to keep going.`;
    tone = 'is-warning';
  } else if (!logs.length) {
    text = goal.type === 'numeric' ? 'Log your first measurement to see your trend and a projected finish date.' : 'Tick off your first milestone to start tracking your pace.';
  } else if (proj?.date && goal.deadline) {
    const margin = daysFromToday(goal.deadline) - daysFromToday(proj.date);
    text = margin >= 0
      ? `At your current trend you'll finish around ${formatDay(proj.date)}, ${margin} day${margin === 1 ? '' : 's'} before the deadline.`
      : `At your current trend you'll finish around ${formatDay(proj.date)}, ${-margin} day${margin === -1 ? '' : 's'} late. Aim for ${formatNumber(weekly, 2)} ${unit} per week to catch up.`;
    tone = margin >= 0 ? 'is-success' : 'is-warning';
  } else if (proj?.date) {
    text = `At your current trend you'll finish around ${formatDay(proj.date)} (${relativeDay(proj.date).toLowerCase()}).`;
  } else if (proj && !proj.date) {
    text = `Your recent entries are moving ${isIncreasing(goal) ? 'away from' : 'above'} the target, so no finish date can be projected yet.`;
    tone = 'is-warning';
  } else {
    text = 'Keep logging to build a trend.';
  }
  return h('div', { class: ['callout', tone] }, icon(tone === 'is-warning' ? 'alert' : 'trendUp', { size: 18 }), h('span', text));
}

function chartCard(goal, logs, state, rerender) {
  const from = state.range === 'all' ? null : addDays(today(), -Number(state.range));
  const shown = logs.filter((l) => !from || l.date >= from);
  const isNumeric = goal.type === 'numeric';
  const points = [];
  if (!from || goal.startDate >= from) points.push({ date: goal.startDate, value: isNumeric ? Number(goal.start) : 0 });
  shown.forEach((l) => points.push({ date: l.date, value: Number(l.value) }));
  const target = isNumeric ? Number(goal.target) : milestoneStats(goal).total;
  const series = [{ name: isNumeric ? 'Progress' : 'Milestones done', values: points.map((p) => p.value), color: goal.color }];
  if (goal.deadline) {
    series.push({ name: 'Planned pace', values: points.map((p) => round(plannedValueOn(goal, p.date), 2)), color: 'var(--text-faint)' });
  }
  const values = points.map((p) => p.value).concat(target);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * 0.08 || 1;
  return card({
    title: 'Trend',
    subtitle: `Target line at ${formatValue(target, isNumeric ? goal.unit : '')}`,
    icon: 'chart',
    actions: segmented(CHART_RANGES, state.range, (v) => { state.range = v; rerender(); }, { name: `goal-range-${goal.id}` }),
  },
  points.length >= 2
    ? lineChart({
      labels: points.map((p) => shortDate(p.date)),
      series,
      goal: target,
      height: 220,
      yMin: isNumeric ? (lo >= 0 ? Math.max(0, Math.floor(lo - pad)) : Math.floor(lo - pad)) : 0,
      yMax: isNumeric ? Math.ceil(hi + pad) : Math.max(1, target),
      format: (v) => (v == null ? '—' : formatNumber(v, 1)),
    })
    : emptyState({ icon: 'chart', title: 'Not enough data yet', text: isNumeric ? 'Log progress at least once to draw your trend.' : 'Complete a milestone to start the chart.' }));
}

function milestonesCard(goal) {
  const items = goal.milestones || [];
  const { done, total } = milestoneStats(goal);
  const active = goal.status === 'active';

  const move = (id, delta) => {
    const list = [...items];
    const i = list.findIndex((m) => m.id === id);
    const j = i + delta;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    saveMilestones(goal, list);
  };
  const removeOne = (m) => {
    if (items.length <= 1) { toast('A checklist goal needs at least one milestone.', { tone: 'error' }); return; }
    saveMilestones(goal, items.filter((x) => x.id !== m.id));
    toast(`Removed "${m.title}"`, { action: { label: 'Undo', onClick: () => saveMilestones(goal, items) } });
  };

  const addInput = h('input.input', { type: 'text', placeholder: 'Add a milestone…', maxlength: 120, 'aria-label': 'New milestone' });
  const addForm = h('form.goal-ms-add', {
    onsubmit: (e) => {
      e.preventDefault();
      const title = addInput.value.trim();
      if (!title) return;
      saveMilestones(goal, [...items, { id: store.uid('m'), title, done: false, doneAt: null }]);
    },
  }, addInput, button('Add', { type: 'submit', variant: 'soft', icon: 'plus', size: 'sm' }));

  return card({ title: 'Milestones', subtitle: `${done} of ${total} complete`, icon: 'list', className: 'goal-ms-card' },
    h('ol.goal-ms-list', items.map((m) => h('li', { class: ['goal-ms-item', m.done && 'is-done'] },
      h('label.goal-ms-check',
        h('input', {
          type: 'checkbox',
          checked: !!m.done,
          disabled: !active,
          dataset: { focus: `ms-${m.id}` },
          onchange: () => { const { reached } = toggleMilestone(goal, m.id); if (reached) celebrateGoal(goal); },
        }),
        h('span.goal-ms-box', { 'aria-hidden': 'true' }, icon('check', { size: 14, strokeWidth: 3 })),
        h('span.goal-ms-title', m.title)),
      m.done && m.doneAt && h('small.goal-ms-date', formatDay(m.doneAt, { weekday: false })),
      h('div.goal-ms-actions',
        iconButton('arrowUp', `Move "${m.title}" up`, () => move(m.id, -1), { size: 14 }),
        iconButton('arrowDown', `Move "${m.title}" down`, () => move(m.id, 1), { size: 14 }),
        iconButton('trash', `Remove "${m.title}"`, () => removeOne(m), { size: 14, className: 'is-danger' }))))),
    active && addForm);
}

function historyCard(goal, logs, state, rerender) {
  const entries = [...logs].reverse();
  const shown = entries.slice(0, state.historyLimit);
  const isNumeric = goal.type === 'numeric';
  const prevValue = (log) => {
    const idx = logs.indexOf(log);
    return idx > 0 ? Number(logs[idx - 1].value) : (isNumeric ? Number(goal.start) : 0);
  };
  const deleteEntry = async (log) => {
    const ok = await confirmDialog({ title: 'Delete this entry?', message: `${formatValue(log.value, goal.unit)} on ${formatDay(log.date)}`, confirmLabel: 'Delete', danger: true });
    if (ok) removeLog(log);
  };
  return card({ title: 'History', subtitle: `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`, icon: 'clock' },
    shown.length
      ? h('ul.goal-history', shown.map((log) => {
        const delta = Number(log.value) - prevValue(log);
        const good = isIncreasing(goal) ? delta > 0 : delta < 0;
        return h('li.goal-history-item',
          h('div.goal-history-main',
            h('div.goal-history-line',
              h('strong', isNumeric ? formatValue(log.value, goal.unit) : `${log.value} done`),
              delta !== 0 && h('span', { class: ['goal-delta', good ? 'is-good' : 'is-bad'] },
                icon(delta > 0 ? 'arrowUp' : 'arrowDown', { size: 12 }), formatNumber(Math.abs(delta), 2)),
              h('small', relativeDay(log.date))),
            log.note && h('p.goal-history-note', log.note)),
          isNumeric && h('div.goal-history-actions',
            iconButton('edit', `Edit entry from ${formatDay(log.date)}`, () => openLogDialog(goal, log), { size: 14 }),
            iconButton('trash', `Delete entry from ${formatDay(log.date)}`, () => deleteEntry(log), { size: 14, className: 'is-danger' })));
      }))
      : emptyState({ icon: 'clock', title: 'No entries yet', text: isNumeric ? 'Use "Log progress" to record where you are.' : 'Checking off milestones records history here.' }),
    entries.length > shown.length && h('div.goal-history-more',
      button('Show more', { variant: 'ghost', size: 'sm', onClick: () => { state.historyLimit += 20; rerender(); } })));
}

function notesCard(goal) {
  const status = h('small.goal-notes-status', { 'aria-live': 'polite' });
  const save = debounce((value) => {
    store.update('goals', goal.id, { note: value.trim() });
    status.textContent = 'Saved';
  }, 600);
  const area = h('textarea.input.goal-notes', {
    rows: 4,
    maxlength: 1000,
    placeholder: 'Why this goal matters, your plan, or the reward waiting at the finish line…',
    'aria-label': 'Goal notes',
    dataset: { focus: 'notes' },
    oninput: (e) => { status.textContent = 'Saving…'; save(e.target.value); },
  });
  area.value = goal.note || '';
  return card({ title: 'Notes', icon: 'book', actions: status }, area);
}

/* ------------------------------------------------------------ Render */

/** Render the detail page for one goal. Returns a cleanup function. */
export function renderGoalDetail(root, ctx, goalId) {
  const state = { range: 'all', historyLimit: 20 };
  const back = button('All goals', { variant: 'ghost', icon: 'chevronLeft', onClick: () => ctx.navigate('/goals') });

  function render() {
    const goal = store.get('goals', goalId);
    ctx.setActions(back);
    if (!goal) {
      ctx.setTitle('Goals');
      mount(root, emptyState({
        icon: 'target',
        title: 'Goal not found',
        text: 'It may have been deleted.',
        action: button('Back to goals', { variant: 'primary', onClick: () => ctx.navigate('/goals') }),
      }));
      return;
    }
    ctx.setTitle(goal.title);
    const logs = goalLogs(goal.id);
    const active = document.activeElement;
    const focusKey = active && root.contains(active) ? active.dataset.focus : null;
    mount(root,
      h('div.stack-lg.goal-detail', { class: `is-${goal.status}` },
        hero(goal, logs, ctx),
        paceCallout(goal, logs),
        grid(2, overviewCard(goal, logs), chartCard(goal, logs, state, render)),
        goal.type === 'milestones' && milestonesCard(goal),
        grid(2, historyCard(goal, logs, state, render), notesCard(goal))));
    if (focusKey) root.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }

  render();
  return store.subscribe((change) => {
    if (change.type === 'reset' || change.collection === 'goalLogs') { render(); return; }
    if (change.collection !== 'goals') return;
    // Notes autosave updates the goal; skip re-rendering so typing isn't interrupted.
    if (change.type === 'update' && document.activeElement?.classList.contains('goal-notes')) return;
    render();
  });
}

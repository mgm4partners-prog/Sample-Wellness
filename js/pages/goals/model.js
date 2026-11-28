// Goal domain logic: progress, pace, projections, logging and status changes.

import store from '../../core/store.js';
import { today, addDays, diffDays, toKey, formatDay } from '../../core/dates.js';
import { clamp, formatNumber, round } from '../../core/stats.js';
import { PALETTE } from '../../core/ui.js';

export const GOAL_CATEGORIES = [
  { value: 'fitness', label: 'Fitness' },
  { value: 'health', label: 'Health' },
  { value: 'weight', label: 'Weight' },
  { value: 'nutrition', label: 'Nutrition' },
  { value: 'mind', label: 'Mind' },
  { value: 'sleep', label: 'Sleep' },
  { value: 'learning', label: 'Learning' },
  { value: 'career', label: 'Career' },
  { value: 'finance', label: 'Finance' },
  { value: 'personal', label: 'Personal' },
];

export const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'abandoned', label: 'Abandoned' },
  { value: 'all', label: 'All' },
];

export const SORT_OPTIONS = [
  { value: 'deadline', label: 'Deadline' },
  { value: 'progress', label: 'Progress' },
  { value: 'behind', label: 'Needs attention' },
  { value: 'recent', label: 'Recently updated' },
  { value: 'created', label: 'Newest' },
  { value: 'title', label: 'Title A–Z' },
];

export const DEFAULT_GOAL_COLOR = PALETTE[1];
const ON_TRACK_TOLERANCE = 0.05;

/* ------------------------------------------------------------ Lookups */

export function categoryLabel(value) {
  return GOAL_CATEGORIES.find((c) => c.value === value)?.label || 'Personal';
}

export function allGoals() {
  return store.list('goals');
}

/** Logs for a goal, oldest first (by day, then creation time). */
export function goalLogs(goalId) {
  return store.list('goalLogs', (l) => l.goalId === goalId)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
}

export function isIncreasing(goal) {
  return Number(goal.target) >= Number(goal.start);
}

export function formatValue(value, unit) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  const n = formatNumber(value, 2);
  return unit ? `${n} ${unit}` : n;
}

/* ------------------------------------------------------------ Progress */

/** Latest measured value of a numeric goal. */
export function currentValue(goal, logs = goalLogs(goal.id)) {
  if (goal.type === 'milestones') return milestoneStats(goal).done;
  if (logs.length) return Number(logs[logs.length - 1].value);
  return Number(goal.current ?? goal.start) || 0;
}

export function milestoneStats(goal) {
  const items = goal.milestones || [];
  const done = items.filter((m) => m.done).length;
  return { done, total: items.length };
}

/** Progress fraction 0..1. */
export function progress(goal, logs = goalLogs(goal.id)) {
  if (goal.type === 'milestones') {
    const { done, total } = milestoneStats(goal);
    return total ? done / total : 0;
  }
  const start = Number(goal.start) || 0;
  const target = Number(goal.target) || 0;
  if (target === start) return 1;
  return clamp((currentValue(goal, logs) - start) / (target - start), 0, 1);
}

export function remaining(goal, logs = goalLogs(goal.id)) {
  if (goal.type === 'milestones') {
    const { done, total } = milestoneStats(goal);
    return total - done;
  }
  const left = Number(goal.target) - currentValue(goal, logs);
  return isIncreasing(goal) ? Math.max(0, left) : Math.max(0, -left);
}

export function daysLeft(goal) {
  return goal.deadline ? diffDays(today(), goal.deadline) : null;
}

/** Share of the planned time that has elapsed (0..1), or null without a deadline. */
export function elapsedFraction(goal) {
  if (!goal.deadline || !goal.startDate) return null;
  const total = diffDays(goal.startDate, goal.deadline);
  if (total <= 0) return 1;
  return clamp(diffDays(goal.startDate, today()) / total, 0, 1);
}

/** Planned value on a given day if progress were linear from start to deadline. */
export function plannedValueOn(goal, dateKey) {
  if (!goal.deadline || !goal.startDate) return null;
  const total = diffDays(goal.startDate, goal.deadline);
  const f = total > 0 ? clamp(diffDays(goal.startDate, dateKey) / total, 0, 1) : 1;
  if (goal.type === 'milestones') return round(f * (goal.milestones || []).length, 2);
  return Number(goal.start) + (Number(goal.target) - Number(goal.start)) * f;
}

/**
 * Least-squares trend of value over days, using the starting point plus every log.
 * Returns { slopePerDay, date } where date is the projected completion day, or null.
 */
export function projection(goal, logs = goalLogs(goal.id)) {
  if (goal.status === 'completed' || progress(goal, logs) >= 1) return null;
  const origin = goal.startDate || (logs[0] && logs[0].date) || today();
  const points = goal.type === 'milestones'
    ? milestoneTimeline(goal).map((p) => [diffDays(origin, p.date), p.value])
    : logs.map((l) => [diffDays(origin, l.date), Number(l.value)]);
  if (goal.type !== 'milestones') points.unshift([0, Number(goal.start) || 0]);
  else points.unshift([0, 0]);
  if (points.length < 2) return null;
  const n = points.length;
  const mx = points.reduce((a, p) => a + p[0], 0) / n;
  const my = points.reduce((a, p) => a + p[1], 0) / n;
  let num = 0;
  let den = 0;
  for (const [x, y] of points) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  if (!den) return null;
  const slopePerDay = num / den;
  const target = goal.type === 'milestones' ? (goal.milestones || []).length : Number(goal.target);
  const current = currentValue(goal, logs);
  const gap = target - current;
  if (!slopePerDay || Math.sign(slopePerDay) !== Math.sign(gap)) return { slopePerDay, date: null };
  const days = Math.ceil(gap / slopePerDay);
  if (days > 3650) return { slopePerDay, date: null };
  return { slopePerDay, date: addDays(today(), Math.max(0, days)) };
}

/** Milestone completion over time, derived from milestone goal logs. */
export function milestoneTimeline(goal) {
  return goalLogs(goal.id).map((l) => ({ date: l.date, value: Number(l.value) || 0 }));
}

/**
 * Pace status for a goal.
 * Returns { key, label, tone } where key is one of
 * completed | abandoned | overdue | on-track | behind | no-deadline | not-started.
 */
export function paceStatus(goal, logs = goalLogs(goal.id)) {
  if (goal.status === 'completed') return { key: 'completed', label: 'Completed', tone: 'success' };
  if (goal.status === 'abandoned') return { key: 'abandoned', label: 'Abandoned', tone: 'neutral' };
  const p = progress(goal, logs);
  if (p >= 1) return { key: 'completed', label: 'Target reached', tone: 'success' };
  if (!goal.deadline) return { key: 'no-deadline', label: 'No deadline', tone: 'neutral' };
  const left = daysLeft(goal);
  if (left < 0) return { key: 'overdue', label: 'Overdue', tone: 'danger' };
  if (goal.startDate && goal.startDate > today()) return { key: 'not-started', label: 'Starts soon', tone: 'info' };
  const expected = elapsedFraction(goal) ?? 0;
  const proj = projection(goal, logs);
  const projectedInTime = proj?.date && proj.date <= goal.deadline;
  if (p + ON_TRACK_TOLERANCE >= expected || projectedInTime) return { key: 'on-track', label: 'On track', tone: 'success' };
  return { key: 'behind', label: 'Behind', tone: 'warning' };
}

export function deadlineLabel(goal) {
  if (!goal.deadline) return 'No deadline';
  const left = daysLeft(goal);
  if (goal.status !== 'active') return `Deadline ${formatDay(goal.deadline, { weekday: false })}`;
  if (left === 0) return 'Due today';
  if (left === 1) return 'Due tomorrow';
  if (left < 0) return `${-left} day${left === -1 ? '' : 's'} overdue`;
  if (left < 60) return `${left} days left`;
  const weeks = Math.round(left / 7);
  return left < 365 ? `${weeks} weeks left` : `${round(left / 365, 1)} years left`;
}

/** Amount needed per week to hit the deadline. */
export function requiredWeeklyPace(goal, logs = goalLogs(goal.id)) {
  const left = daysLeft(goal);
  if (left == null || left <= 0 || goal.status !== 'active') return null;
  const rem = remaining(goal, logs);
  if (!rem) return null;
  return (rem / left) * 7;
}

/* ------------------------------------------------------------ Sorting & filtering */

export function sortGoals(goals, key) {
  const withData = goals.map((g) => {
    const logs = goalLogs(g.id);
    return { g, p: progress(g, logs), pace: paceStatus(g, logs) };
  });
  const paceRank = { overdue: 0, behind: 1, 'not-started': 2, 'no-deadline': 3, 'on-track': 4, completed: 5, abandoned: 6 };
  const cmp = {
    deadline: (a, b) => (a.g.deadline || '9999').localeCompare(b.g.deadline || '9999'),
    progress: (a, b) => b.p - a.p,
    behind: (a, b) => paceRank[a.pace.key] - paceRank[b.pace.key] || a.p - b.p,
    recent: (a, b) => String(b.g.updatedAt).localeCompare(String(a.g.updatedAt)),
    created: (a, b) => String(b.g.createdAt).localeCompare(String(a.g.createdAt)),
    title: (a, b) => a.g.title.localeCompare(b.g.title),
  }[key] || (() => 0);
  return withData.sort((a, b) => cmp(a, b) || a.g.title.localeCompare(b.g.title)).map((x) => x.g);
}

/* ------------------------------------------------------------ Mutations */

/**
 * Record a measured value for a numeric goal.
 * Returns { log, reached } where reached is true when this log hit the target.
 */
export function logValue(goal, { value, date = today(), note = '' }) {
  const before = progress(goal);
  const log = store.add('goalLogs', { goalId: goal.id, date, value: Number(value), note: String(note || '').trim() });
  const latest = currentValue(goal);
  const updated = store.update('goals', goal.id, { current: latest });
  return { log, reached: before < 1 && progress(updated) >= 1 };
}

export function updateLog(log, patch) {
  const next = store.update('goalLogs', log.id, patch);
  syncCurrent(log.goalId);
  return next;
}

export function removeLog(log) {
  store.remove('goalLogs', log.id);
  syncCurrent(log.goalId);
}

function syncCurrent(goalId) {
  const goal = store.get('goals', goalId);
  if (!goal || goal.type === 'milestones') return;
  const logs = goalLogs(goalId);
  const current = logs.length ? Number(logs[logs.length - 1].value) : Number(goal.start) || 0;
  if (current !== goal.current) store.update('goals', goalId, { current });
}

/** Toggle a milestone and record the new count in goal history. Returns { reached }. */
export function toggleMilestone(goal, milestoneId) {
  const before = progress(goal);
  const milestones = (goal.milestones || []).map((m) => (m.id === milestoneId ? { ...m, done: !m.done, doneAt: !m.done ? today() : null } : m));
  const updated = store.update('goals', goal.id, { milestones, current: milestones.filter((m) => m.done).length });
  const changed = milestones.find((m) => m.id === milestoneId);
  store.add('goalLogs', {
    goalId: goal.id,
    date: today(),
    value: updated.current,
    note: `${changed.done ? 'Completed' : 'Reopened'}: ${changed.title}`,
  });
  return { reached: before < 1 && progress(updated) >= 1 };
}

export function saveMilestones(goal, milestones) {
  return store.update('goals', goal.id, { milestones, current: milestones.filter((m) => m.done).length });
}

export function setStatus(goal, status) {
  const patch = { status };
  if (status === 'completed') patch.completedAt = today();
  if (status === 'active') patch.completedAt = null;
  return store.update('goals', goal.id, patch);
}

export function deleteGoal(goalId) {
  store.removeWhere('goalLogs', (l) => l.goalId === goalId);
  store.remove('goals', goalId);
}

export function duplicateGoal(goal) {
  const { id, createdAt, updatedAt, completedAt, ...rest } = goal;
  return store.add('goals', {
    ...rest,
    title: `${goal.title} (copy)`.slice(0, 80),
    status: 'active',
    startDate: today(),
    current: goal.type === 'milestones' ? 0 : goal.start,
    milestones: (goal.milestones || []).map((m) => ({ ...m, id: store.uid('m'), done: false, doneAt: null })),
  });
}

/* ------------------------------------------------------------ Validation */

/** Validate raw form values; returns an error string or null. */
export function validateGoal(values) {
  const title = String(values.title || '').trim();
  if (!title) return 'Give your goal a title.';
  if (title.length > 80) return 'Keep the title under 80 characters.';
  if (values.type === 'numeric') {
    if (values.start == null || values.target == null || Number.isNaN(values.start) || Number.isNaN(values.target)) {
      return 'Enter both a starting value and a target.';
    }
    if (Number(values.start) === Number(values.target)) return 'Target must differ from the starting value.';
  } else {
    const titles = (values.milestones || []).filter((m) => m.title.trim());
    if (!titles.length) return 'Add at least one milestone.';
    if (titles.length > 50) return 'Use 50 milestones or fewer.';
  }
  if (!values.startDate) return 'Pick a start date.';
  if (values.deadline && values.deadline <= values.startDate) return 'The deadline must be after the start date.';
  return null;
}

/** Turn validated form values into a goal record. */
export function normalizeGoal(values, existing = null) {
  const type = values.type === 'milestones' ? 'milestones' : 'numeric';
  const milestones = type === 'milestones'
    ? (values.milestones || []).filter((m) => m.title.trim()).map((m) => ({ id: m.id || store.uid('m'), title: m.title.trim(), done: !!m.done, doneAt: m.doneAt || null }))
    : [];
  const record = {
    title: String(values.title).trim(),
    category: GOAL_CATEGORIES.some((c) => c.value === values.category) ? values.category : 'personal',
    type,
    unit: type === 'numeric' ? String(values.unit || '').trim() : '',
    start: type === 'numeric' ? Number(values.start) : 0,
    target: type === 'numeric' ? Number(values.target) : milestones.length,
    startDate: values.startDate || toKey(new Date()),
    deadline: values.deadline || '',
    milestones,
    note: String(values.note || '').trim(),
    color: values.color || DEFAULT_GOAL_COLOR,
  };
  if (type === 'milestones') record.current = milestones.filter((m) => m.done).length;
  else if (!existing) record.current = record.start;
  return record;
}

export function createGoal(values) {
  return store.add('goals', { ...normalizeGoal(values), status: 'active' });
}

export function updateGoal(goal, values) {
  const updated = store.update('goals', goal.id, normalizeGoal(values, goal));
  syncCurrent(goal.id);
  return updated;
}

/** Days between today and a date, for describing projections. */
export function daysFromToday(dateKey) {
  return diffDays(today(), dateKey);
}

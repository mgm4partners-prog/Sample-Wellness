// Shared goal UI: progress text, badges, log dialog and celebration.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { formModal, field, input, textarea, row, toast, badge, PALETTE } from '../../core/ui.js';
import { today, formatDay } from '../../core/dates.js';
import {
  currentValue, formatValue, milestoneStats, logValue, updateLog, setStatus, paceStatus, isIncreasing,
} from './model.js';
import store from '../../core/store.js';

/** "42 / 100 km" or "3 / 5 milestones". */
export function progressText(goal, logs) {
  if (goal.type === 'milestones') {
    const { done, total } = milestoneStats(goal);
    return `${done} / ${total} milestone${total === 1 ? '' : 's'}`;
  }
  return `${formatValue(currentValue(goal, logs))} / ${formatValue(goal.target, goal.unit)}`;
}

export function paceBadge(goal, logs) {
  const pace = paceStatus(goal, logs);
  return badge(pace.label, pace.tone);
}

export function goalSwatch(goal, size = 12) {
  return h('span.goal-swatch', { style: { '--goal-color': goal.color, width: `${size}px`, height: `${size}px` }, 'aria-hidden': 'true' });
}

/**
 * Mark a goal complete when its target was reached and celebrate.
 * The toast offers an undo that keeps the goal active.
 */
export function celebrateGoal(goal) {
  const fresh = store.get('goals', goal.id);
  if (!fresh || fresh.status !== 'active') return;
  setStatus(fresh, 'completed');
  toast(`Goal achieved: ${fresh.title}! Time to celebrate.`, {
    tone: 'celebrate',
    duration: 6000,
    action: { label: 'Keep active', onClick: () => setStatus(store.get('goals', goal.id), 'active') },
  });
  confettiBurst(fresh.color);
}

/** Short decorative confetti animation (hidden when reduced motion is preferred). */
export function confettiBurst(color) {
  const colors = [color || 'var(--accent)', ...PALETTE.slice(1, 6)];
  const layer = h('div.goal-confetti', { 'aria-hidden': 'true' },
    Array.from({ length: 36 }, (_, i) => h('span', {
      style: {
        '--x': `${Math.round(Math.random() * 100)}vw`,
        '--drift': `${Math.round((Math.random() - 0.5) * 160)}px`,
        '--delay': `${Math.round(Math.random() * 300)}ms`,
        '--spin': `${Math.round(Math.random() * 720 - 360)}deg`,
        background: colors[i % colors.length],
      },
    })));
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 2600);
}

/** Dialog to record (or edit) a measured value for a numeric goal. */
export function openLogDialog(goal, existing = null) {
  const current = currentValue(goal);
  const direction = isIncreasing(goal) ? 'up to' : 'down to';
  formModal({
    title: existing ? 'Edit entry' : `Log progress · ${goal.title}`,
    size: 'sm',
    submitLabel: existing ? 'Save' : 'Log',
    fields: [
      h('p.goal-log-context', icon('target', { size: 16 }),
        `Currently ${formatValue(current, goal.unit)}, heading ${direction} ${formatValue(goal.target, goal.unit)}.`),
      row(
        field(`Value${goal.unit ? ` (${goal.unit})` : ''}`, input('value', { type: 'number', step: 'any', required: true, value: existing ? existing.value : '', autofocus: true, placeholder: String(current) })),
        field('Date', input('date', { type: 'date', value: existing?.date || today(), max: today(), required: true })),
      ),
      field('Note', textarea('note', { value: existing?.note || '', rows: 2, maxlength: 300, placeholder: 'Optional' })),
    ],
    onSubmit: (values) => {
      if (values.value == null || Number.isNaN(values.value)) return 'Enter a value.';
      if (!values.date) return 'Pick a date.';
      if (values.date > today()) return 'You can’t log progress in the future.';
      if (goal.startDate && values.date < goal.startDate) return `The goal started on ${formatDay(goal.startDate)}.`;
      if (existing) {
        updateLog(existing, { value: Number(values.value), date: values.date, note: (values.note || '').trim() });
        toast('Entry updated', { tone: 'success' });
        return true;
      }
      const { reached } = logValue(goal, values);
      if (reached) celebrateGoal(goal);
      else toast(`Logged ${formatValue(values.value, goal.unit)}`, { tone: 'success' });
      return true;
    },
  });
}

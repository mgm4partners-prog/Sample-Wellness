// Small building blocks shared by the habit views.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { toast, formModal, field, textarea, input, checkbox } from '../../core/ui.js';
import { formatDay, relativeDay, today } from '../../core/dates.js';
import {
  habitTarget, isDone, setCount, findLog, streakInfo, activeHabits,
  dayProgress, buildLogIndex, targetLabel,
} from './model.js';

/** Colored round badge with the habit's icon. */
export function habitBadge(habit, size = 40) {
  return h('span.habit-badge', {
    style: { '--habit-color': habit.color, width: `${size}px`, height: `${size}px` },
    'aria-hidden': 'true',
  }, icon(habit.icon || 'check', { size: Math.round(size * 0.5) }));
}

/** Format a habit's count with its unit, e.g. "3 / 8 glasses". */
export function countLabel(habit, count) {
  if (habit.kind !== 'count') return isDone(habit, count) ? 'Done' : 'Not done';
  return `${(count || 0).toLocaleString()} / ${habitTarget(habit).toLocaleString()}${habit.unit ? ` ${habit.unit}` : ''}`;
}

/**
 * Show celebration feedback after a habit changed.
 * `result` is what model.setCount returned; `undo` restores the previous count.
 */
export function celebrate(habit, result, date) {
  if (result.wasDone || !result.isDone) return;
  const { current } = streakInfo(habit);
  const streakText = current > 1 ? ` ${current} in a row!` : '';
  const when = date === today() ? '' : ` for ${relativeDay(date).toLowerCase()}`;
  toast(`${habit.name} complete${when}.${streakText}`, {
    tone: 'celebrate',
    duration: 3500,
    action: { label: 'Undo', onClick: () => setCount(habit, date, result.prevCount) },
  });
  const progress = dayProgress(activeHabits(), date, buildLogIndex());
  if (progress.scheduled > 1 && progress.done === progress.scheduled) {
    setTimeout(() => toast(`All ${progress.scheduled} habits done${when || ' today'}. Brilliant work!`, { tone: 'celebrate', duration: 4500 }), 400);
  }
}

/**
 * Re-render a container while keeping keyboard focus on the element with the
 * same data-focus key, so tapping buttons doesn't throw focus to the top.
 */
export function preserveFocus(container, renderFn) {
  const active = document.activeElement;
  const key = active && container.contains(active) ? active.dataset.focus : null;
  renderFn();
  if (key) {
    const next = container.querySelector(`[data-focus="${CSS.escape(key)}"]`);
    if (next) next.focus({ preventScroll: true });
  }
}

/** Modal to set the count and note for one habit on one day. */
export function openLogEditor(habit, date) {
  const log = findLog(habit.id, date);
  const count = Number(log?.count) || 0;
  const amountField = habit.kind === 'count'
    ? field(`Amount${habit.unit ? ` (${habit.unit})` : ''}`, input('count', { type: 'number', min: 0, max: 100000, step: 1, value: count }),
      { hint: `Target: ${targetLabel(habit)}` })
    : checkbox('completed', 'Completed', isDone(habit, count));
  formModal({
    title: `${habit.name} · ${formatDay(date)}`,
    size: 'sm',
    submitLabel: 'Save',
    fields: [
      amountField,
      field('Note', textarea('note', { value: log?.note || '', rows: 3, maxlength: 500, placeholder: 'How did it go?' })),
    ],
    onSubmit: (values) => {
      const nextCount = habit.kind === 'count' ? Number(values.count) || 0 : values.completed ? 1 : 0;
      if (nextCount < 0) return 'Amount cannot be negative.';
      const result = setCount(habit, date, nextCount, values.note || '');
      celebrate(habit, result, date);
      return true;
    },
  });
}

/** A compact streak indicator. */
export function streakPill(current) {
  return h('span', { class: ['habit-streak', current > 0 && 'is-active'], title: `${current} day streak` },
    icon('flame', { size: 14 }), h('span', String(current)));
}

/** Is the user typing into a field (so shortcuts should be ignored)? */
export function isTyping(event) {
  const t = event.target;
  return t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

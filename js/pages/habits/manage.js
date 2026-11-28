// "All habits" tab (edit, reorder, archive, delete) and "Archived" tab (restore).

import { h, mount } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { iconButton, moreMenu, emptyState, confirmDialog, toast, badge } from '../../core/ui.js';
import { formatDay, toKey } from '../../core/dates.js';
import {
  categoryLabel, scheduleLabel, targetLabel, streakInfo, completionRate, habitLogs, doneDays,
  reorder, setArchived, deleteHabit, createHabit,
} from './model.js';
import { habitBadge, streakPill } from './shared.js';
import { openHabitForm } from './form.js';

/** Put a re-ordered subset back into the full ordering, keeping hidden habits in place. */
function applyVisibleOrder(all, visibleIds) {
  const visible = new Set(visibleIds);
  let j = 0;
  reorder(all.map((x) => (visible.has(x.id) ? visibleIds[j++] : x.id)));
}

function moveVisible(all, visible, id, delta) {
  const ids = visible.map((x) => x.id);
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return;
  ids.splice(to, 0, ids.splice(from, 1)[0]);
  applyVisibleOrder(all, ids);
}

export async function confirmDelete(habit) {
  const logs = habitLogs(habit.id).length;
  const ok = await confirmDialog({
    title: `Delete "${habit.name}"?`,
    message: logs
      ? `This permanently removes the habit and its ${logs} logged day${logs === 1 ? '' : 's'}. Archive it instead to keep the history.`
      : 'This permanently removes the habit.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return false;
  deleteHabit(habit.id);
  toast(`"${habit.name}" deleted`, { tone: 'info' });
  return true;
}

export function archiveHabit(habit) {
  setArchived(habit, true);
  toast(`"${habit.name}" archived`, {
    action: { label: 'Undo', onClick: () => setArchived(habit, false) },
  });
}

function duplicateHabit(habit) {
  const copy = createHabit({ ...habit, name: `${habit.name} (copy)`.slice(0, 60) });
  toast(`Created "${copy.name}"`, { tone: 'success' });
}

function manageRow(habit, i, visible, all, onOpen) {
  const logs = habitLogs(habit.id);
  const { current } = streakInfo(habit, logs);
  const month = completionRate(habit, 30, logs);
  const up = iconButton('arrowUp', `Move ${habit.name} up`, () => moveVisible(all, visible, habit.id, -1), { size: 16 });
  const down = iconButton('arrowDown', `Move ${habit.name} down`, () => moveVisible(all, visible, habit.id, 1), { size: 16 });
  up.disabled = i === 0;
  down.disabled = i === visible.length - 1;
  up.dataset.focus = `up-${habit.id}`;
  down.dataset.focus = `down-${habit.id}`;

  return h('li.habit-manage-row', {
    draggable: 'true',
    tabindex: '0',
    'aria-label': `${habit.name}. Alt plus arrow keys to reorder, Enter to open.`,
    style: { '--habit-color': habit.color },
    dataset: { id: habit.id, focus: `row-${habit.id}` },
    onkeydown: (e) => {
      if (e.target !== e.currentTarget) return;
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        moveVisible(all, visible, habit.id, e.key === 'ArrowUp' ? -1 : 1);
      } else if (e.key === 'Enter') {
        onOpen(habit);
      }
    },
  },
  h('span.habit-drag', { 'aria-hidden': 'true', title: 'Drag to reorder' }, icon('menu', { size: 16 })),
  habitBadge(habit, 36),
  h('div.habit-manage-main',
    h('button.habit-row-name', { type: 'button', onclick: () => onOpen(habit) }, habit.name),
    h('div.habit-row-meta',
      streakPill(current),
      h('span', categoryLabel(habit.category)),
      h('span', scheduleLabel(habit)),
      h('span', targetLabel(habit)),
      h('span', { title: `${month.done} of ${month.scheduled} scheduled days in the last 30 days` }, `${Math.round(month.rate * 100)}% · 30d`))),
  h('div.habit-manage-actions',
    up, down,
    iconButton('edit', `Edit ${habit.name}`, () => openHabitForm({ habit }), { size: 16 }),
    moreMenu([
      { label: 'View details', icon: 'chart', onClick: () => onOpen(habit) },
      { label: 'Duplicate', icon: 'copy', onClick: () => duplicateHabit(habit) },
      { label: 'Archive', icon: 'download', onClick: () => archiveHabit(habit) },
      { label: 'Delete', icon: 'trash', danger: true, onClick: () => confirmDelete(habit) },
    ], `More actions for ${habit.name}`)));
}

/** Native drag and drop between rows of the list. */
function enableDrag(listEl, all, visible) {
  let dragId = null;
  listEl.addEventListener('dragstart', (e) => {
    const row = e.target.closest('.habit-manage-row');
    if (!row) return;
    dragId = row.dataset.id;
    row.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  listEl.addEventListener('dragover', (e) => {
    const row = e.target.closest('.habit-manage-row');
    if (!row || !dragId) return;
    e.preventDefault();
    listEl.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
    if (row.dataset.id !== dragId) row.classList.add('is-drop-target');
  });
  listEl.addEventListener('dragend', () => {
    dragId = null;
    listEl.querySelectorAll('.is-dragging, .is-drop-target').forEach((el) => el.classList.remove('is-dragging', 'is-drop-target'));
  });
  listEl.addEventListener('drop', (e) => {
    e.preventDefault();
    const row = e.target.closest('.habit-manage-row');
    if (!row || !dragId || row.dataset.id === dragId) return;
    const ids = visible.map((x) => x.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(row.dataset.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    applyVisibleOrder(all, ids);
  });
}

/** Render the list of active habits for management. */
export function renderManage(container, { habits, allActive, onOpen, onCreate }) {
  if (!habits.length) {
    mount(container, emptyState({ icon: 'list', title: 'No active habits', text: 'Create a habit to manage it here.', action: onCreate }));
    return;
  }
  const listEl = h('ul.habit-manage-list', habits.map((hb, i) => manageRow(hb, i, habits, allActive, onOpen)));
  enableDrag(listEl, allActive, habits);
  mount(container,
    h('div.between.habits-manage-head',
      h('h3.section-title', `${habits.length} active habit${habits.length === 1 ? '' : 's'}`),
      h('small.text-muted', 'Drag, use the arrows, or Alt + ↑/↓ to reorder')),
    h('div.card', listEl));
}

/** Render archived habits with restore and delete. */
export function renderArchived(container, { habits, onOpen }) {
  if (!habits.length) {
    mount(container, emptyState({ icon: 'download', title: 'Nothing archived', text: 'Archive habits you want to pause. Their history is kept and you can restore them anytime.' }));
    return;
  }
  mount(container,
    h('h3.section-title', `${habits.length} archived habit${habits.length === 1 ? '' : 's'}`),
    h('div.card', h('ul.habit-manage-list', habits.map((habit) => {
      const logs = habitLogs(habit.id);
      const { longest } = streakInfo(habit, logs);
      const completions = doneDays(habit, logs).length;
      return h('li.habit-manage-row.is-archived', { style: { '--habit-color': habit.color } },
        habitBadge(habit, 36),
        h('div.habit-manage-main',
          h('button.habit-row-name', { type: 'button', onclick: () => onOpen(habit) }, habit.name),
          h('div.habit-row-meta',
            badge('Archived', 'neutral'),
            h('span', `Since ${formatDay(toKey(new Date(habit.updatedAt)), { weekday: false })}`),
            h('span', `${completions} completion${completions === 1 ? '' : 's'}`),
            h('span', `Best streak ${longest}`))),
        h('div.habit-manage-actions',
          iconButton('refresh', `Restore ${habit.name}`, () => {
            setArchived(habit, false);
            toast(`"${habit.name}" restored`, { tone: 'success' });
          }, { size: 16 }),
          iconButton('trash', `Delete ${habit.name}`, () => confirmDelete(habit), { size: 16, className: 'is-danger' })));
    }))));
}

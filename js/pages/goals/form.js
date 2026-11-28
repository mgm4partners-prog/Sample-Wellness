// Create / edit goal dialog with numeric and milestone variants.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import store from '../../core/store.js';
import {
  formModal, field, input, select, textarea, segmented, colorPicker, row, toast, iconButton, button,
} from '../../core/ui.js';
import { today, addMonths } from '../../core/dates.js';
import { GOAL_CATEGORIES, DEFAULT_GOAL_COLOR, validateGoal, createGoal, updateGoal } from './model.js';

const TYPE_OPTIONS = [
  { value: 'numeric', label: 'Reach a number' },
  { value: 'milestones', label: 'Checklist' },
];

const UNIT_SUGGESTIONS = ['kg', 'lb', 'km', 'mi', 'min', 'hours', 'steps', 'books', 'pages', 'sessions', 'days', '%'];

/* ------------------------------------------------------------ Milestone editor */

function milestoneRow(m, list) {
  const titleInput = h('input.input', {
    type: 'text',
    value: m.title || '',
    placeholder: 'Describe a milestone',
    maxlength: 120,
    'aria-label': 'Milestone',
    onkeydown: (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const next = addMilestone(list, {}, rowEl);
        next.querySelector('input[type="text"]').focus();
      } else if (e.key === 'Backspace' && !titleInput.value && list.children.length > 1) {
        e.preventDefault();
        const prev = rowEl.previousElementSibling || rowEl.nextElementSibling;
        rowEl.remove();
        prev?.querySelector('input[type="text"]').focus();
      }
    },
  });
  const rowEl = h('li.goal-ms-edit', { dataset: { id: m.id || '', done: m.done ? '1' : '', doneAt: m.doneAt || '' } },
    h('span', { class: ['goal-ms-edit-state', m.done && 'is-done'], title: m.done ? 'Completed' : 'Open', 'aria-hidden': 'true' }, icon(m.done ? 'checkCircle' : 'target', { size: 16 })),
    titleInput,
    iconButton('arrowUp', 'Move up', () => { if (rowEl.previousElementSibling) list.insertBefore(rowEl, rowEl.previousElementSibling); }, { size: 14 }),
    iconButton('arrowDown', 'Move down', () => { if (rowEl.nextElementSibling) list.insertBefore(rowEl.nextElementSibling, rowEl); }, { size: 14 }),
    iconButton('x', 'Remove milestone', () => { if (list.children.length > 1) rowEl.remove(); else titleInput.value = ''; }, { size: 14 }));
  return rowEl;
}

function addMilestone(list, m = {}, after = null) {
  const rowEl = milestoneRow(m, list);
  if (after && after.nextSibling) list.insertBefore(rowEl, after.nextSibling);
  else list.appendChild(rowEl);
  return rowEl;
}

function milestoneEditor(milestones) {
  const list = h('ol.goal-ms-editor');
  (milestones.length ? milestones : [{}, {}, {}]).forEach((m) => addMilestone(list, m));
  const wrap = h('div.goal-ms-editor-wrap',
    list,
    button('Add milestone', { variant: 'ghost', size: 'sm', icon: 'plus', onClick: () => addMilestone(list).querySelector('input').focus() }),
    h('small.field-hint', 'Press Enter to add another. Completed milestones keep their state.'));
  wrap.read = () => Array.from(list.children).map((li) => ({
    id: li.dataset.id || null,
    title: li.querySelector('input[type="text"]').value,
    done: li.dataset.done === '1',
    doneAt: li.dataset.doneAt || null,
  }));
  return wrap;
}

/* ------------------------------------------------------------ Dialog */

function setSectionEnabled(section, enabled) {
  section.hidden = !enabled;
  section.querySelectorAll('input, select, textarea').forEach((el) => { el.disabled = !enabled; });
}

/** Open the goal editor. Pass `goal` to edit; `onSaved(goal)` fires after saving. */
export function openGoalForm({ goal = null, onSaved } = {}) {
  const v = {
    title: goal?.title || '',
    category: goal?.category || 'fitness',
    type: goal?.type || 'numeric',
    unit: goal?.unit || '',
    start: goal?.start ?? '',
    target: goal?.target ?? '',
    startDate: goal?.startDate || today(),
    deadline: goal?.deadline ?? addMonths(today(), 3),
    note: goal?.note || '',
    color: goal?.color || DEFAULT_GOAL_COLOR,
    milestones: goal?.milestones || [],
  };
  const hasLogs = goal ? store.list('goalLogs', (l) => l.goalId === goal.id).length > 0 : false;

  const unitList = `goal-units-${Math.random().toString(36).slice(2, 6)}`;
  const numericSection = h('div.goal-form-section',
    row(
      field('Starting value', input('start', { type: 'number', step: 'any', value: v.start, required: true, placeholder: 'e.g. 0' })),
      field('Target', input('target', { type: 'number', step: 'any', value: v.target, required: true, placeholder: 'e.g. 100' })),
      field('Unit', input('unit', { value: v.unit, list: unitList, maxlength: 16, placeholder: 'e.g. km' })),
    ),
    h('datalist', { id: unitList }, UNIT_SUGGESTIONS.map((u) => h('option', { value: u }))),
    h('small.field-hint', 'Targets can go down too, e.g. start 80 and target 72 for a lower weight.'));
  const editor = milestoneEditor(v.milestones);
  const milestoneSection = h('div.goal-form-section', field('Milestones', editor));

  const typeControl = segmented(TYPE_OPTIONS, v.type, (t) => {
    setSectionEnabled(numericSection, t === 'numeric');
    setSectionEnabled(milestoneSection, t === 'milestones');
  }, { name: 'type' });
  if (hasLogs) typeControl.querySelectorAll('input').forEach((el) => { el.disabled = el.value !== v.type; });

  const fields = [
    field('Title', input('title', { value: v.title, required: true, maxlength: 80, autofocus: true, placeholder: 'e.g. Run a 10K' })),
    row(
      field('Category', select('category', GOAL_CATEGORIES, v.category)),
      field('Color', colorPicker('color', v.color)),
    ),
    field('Goal type', typeControl, { hint: hasLogs ? 'Type is locked because this goal already has progress history.' : '' }),
    numericSection,
    milestoneSection,
    row(
      field('Start date', input('startDate', { type: 'date', value: v.startDate, required: true })),
      field('Deadline', input('deadline', { type: 'date', value: v.deadline }), { hint: 'Optional' }),
    ),
    field('Why it matters', textarea('note', { value: v.note, rows: 3, maxlength: 1000, placeholder: 'Your motivation, plan or reward' })),
  ];

  const m = formModal({
    title: goal ? 'Edit goal' : 'New goal',
    size: 'md',
    submitLabel: goal ? 'Save changes' : 'Create goal',
    fields,
    onSubmit: (data) => {
      const values = { ...data, type: data.type || v.type, milestones: editor.read() };
      const error = validateGoal(values);
      if (error) return error;
      const saved = goal ? updateGoal(goal, values) : createGoal(values);
      toast(goal ? 'Goal updated' : `Goal "${saved.title}" created`, { tone: 'success' });
      if (onSaved) onSaved(saved);
      return true;
    },
  });

  setSectionEnabled(numericSection, v.type === 'numeric');
  setSectionEnabled(milestoneSection, v.type === 'milestones');
  return m;
}

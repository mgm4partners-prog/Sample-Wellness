// Gallery of suggested habits that can be added in one tap or customised first.

import { h, mount } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { modal, button, chip, searchBox, toast, emptyState } from '../../core/ui.js';
import { HABIT_TEMPLATES } from '../../data/habit-templates.js';
import { HABIT_CATEGORIES, PALETTE_BY_CATEGORY, categoryLabel, activeHabits, createHabit, scheduleLabel, targetLabel } from './model.js';
import { openHabitForm } from './form.js';

function templateColor(template) {
  return PALETTE_BY_CATEGORY[template.category] || PALETTE_BY_CATEGORY.other;
}

function templateCard(template, { added, onQuickAdd, onCustomize }) {
  const color = templateColor(template);
  return h('article', { class: ['habit-template', added && 'is-added'], style: { '--habit-color': color } },
    h('div.habit-template-head',
      h('span.habit-badge', { style: { '--habit-color': color, width: '36px', height: '36px' }, 'aria-hidden': 'true' }, icon(template.icon, { size: 18 })),
      h('div.habit-template-title',
        h('strong', template.name),
        h('small', `${targetLabel(template)} · ${scheduleLabel(template)}`))),
    h('p.habit-template-desc', template.description),
    h('div.habit-template-actions',
      added
        ? h('span.habit-template-added', icon('check', { size: 14 }), 'Added')
        : button('Add', { size: 'sm', variant: 'soft', icon: 'plus', onClick: onQuickAdd, attrs: { 'aria-label': `Add ${template.name}` } }),
      button('Customize', { size: 'sm', variant: 'ghost', onClick: onCustomize, attrs: { 'aria-label': `Customize ${template.name}` } })));
}

/** Open the template gallery modal. onAdded(habit) fires after a habit is created. */
export function openTemplateGallery({ onAdded } = {}) {
  const state = { query: '', category: 'all' };
  const chipsEl = h('div.pill-row.habit-template-filters', { role: 'group', 'aria-label': 'Filter templates by category' });
  const gridEl = h('div.habit-template-grid');
  const countEl = h('p.habit-template-count', { 'aria-live': 'polite' });

  const existingNames = () => new Set(activeHabits().map((x) => x.name.trim().toLowerCase()));

  const matches = (t) => {
    if (state.category !== 'all' && t.category !== state.category) return false;
    if (!state.query) return true;
    const q = state.query.toLowerCase();
    return t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q) || categoryLabel(t.category).toLowerCase().includes(q);
  };

  function renderChips() {
    const used = new Set(HABIT_TEMPLATES.map((t) => t.category));
    const cats = [{ value: 'all', label: 'All' }, ...HABIT_CATEGORIES.filter((c) => used.has(c.value))];
    mount(chipsEl, cats.map((c) => chip(c.label, {
      active: state.category === c.value,
      onClick: () => { state.category = c.value; renderChips(); renderGrid(); },
    })));
  }

  function renderGrid() {
    const names = existingNames();
    const list = HABIT_TEMPLATES.filter(matches);
    countEl.textContent = `${list.length} suggestion${list.length === 1 ? '' : 's'}`;
    if (!list.length) {
      mount(gridEl, emptyState({ icon: 'search', title: 'No matching templates', text: 'Try another word or category, or create your own habit.' }));
      return;
    }
    mount(gridEl, list.map((t) => templateCard(t, {
      added: names.has(t.name.toLowerCase()),
      onQuickAdd: () => {
        const habit = createHabit({ ...t, color: templateColor(t), note: t.description });
        toast(`"${habit.name}" added`, { tone: 'success' });
        renderGrid();
        if (onAdded) onAdded(habit);
      },
      onCustomize: () => {
        m.close();
        openHabitForm({ preset: { ...t, color: templateColor(t) }, onSaved: onAdded });
      },
    })));
  }

  const body = h('div.habit-template-gallery',
    h('div.habit-template-toolbar',
      searchBox((v) => { state.query = v; renderGrid(); }, { placeholder: 'Search templates…' }),
      countEl),
    chipsEl,
    gridEl);

  const m = modal({
    title: 'Habit ideas',
    size: 'lg',
    body,
    actions: [
      button('Create my own', { variant: 'ghost', icon: 'edit', onClick: () => { m.close(); openHabitForm({ onSaved: onAdded }); } }),
      button('Done', { variant: 'primary', onClick: () => m.close() }),
    ],
  });
  renderChips();
  renderGrid();
  return m;
}

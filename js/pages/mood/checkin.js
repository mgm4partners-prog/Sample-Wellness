// Inline mood check-in form: score, energy, stress, emotions, factors, note, time.

import { h, mount } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, toast } from '../../core/ui.js';
import { today, relativeDay } from '../../core/dates.js';
import { MOOD_LEVELS, ENERGY_LEVELS, STRESS_LEVELS, EMOTION_WHEEL, FACTOR_GROUPS, coreOf } from '../../data/emotions.js';
import { newEntryDefaults, validateEntry, saveEntry } from './model.js';

const NOTE_MAX = 1000;

/**
 * Accessible single-choice picker with roving focus (arrow keys move and select).
 * levels: [{score, emoji|symbol, label, color?}]
 */
export function levelPicker({ levels, value, onChange, label, size = 'lg', allowClear = false }) {
  const group = h('div', { class: `mood-picker mood-picker-${size}`, role: 'radiogroup', 'aria-label': label });
  let current = value ?? null;

  const buttons = levels.map((lv) => h('button', {
    type: 'button',
    class: 'mood-picker-option',
    role: 'radio',
    dataset: { score: String(lv.score) },
    style: lv.color ? { '--level-color': lv.color } : null,
    title: lv.label,
    onclick: () => select(current === lv.score && allowClear ? null : lv.score, true),
    onkeydown: (e) => onKey(e, lv.score),
  },
  h('span.mood-picker-symbol', { 'aria-hidden': 'true' }, lv.emoji || lv.symbol),
  h('span.mood-picker-label', lv.label)));

  function sync() {
    buttons.forEach((btn, i) => {
      const active = levels[i].score === current;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-checked', String(active));
      const focusable = current == null ? i === 0 : active;
      btn.tabIndex = focusable ? 0 : -1;
    });
  }

  function select(score, notify) {
    current = score;
    sync();
    if (notify) onChange(score);
  }

  function onKey(e, score) {
    const idx = levels.findIndex((l) => l.score === score);
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = Math.min(levels.length - 1, idx + 1);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = Math.max(0, idx - 1);
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = levels.length - 1;
    if (next == null) return;
    e.preventDefault();
    select(levels[next].score, true);
    buttons[next].focus();
  }

  group.append(...buttons);
  sync();
  return { el: group, set: (score) => select(score, false), focus: () => (buttons.find((b) => b.tabIndex === 0) || buttons[0]).focus() };
}

/** Toggleable chip list bound to a Set. */
function toggleChips(values, selected, onToggle, { colorFor } = {}) {
  return h('div.mood-chips', values.map((v) => {
    const active = selected.has(v);
    return h('button', {
      type: 'button',
      class: ['chip', active && 'is-active'],
      'aria-pressed': String(active),
      style: colorFor ? { '--chip-color': colorFor(v) } : null,
      onclick: () => onToggle(v),
    }, v);
  }));
}

/**
 * Build the check-in form.
 * options: { entry?: existing record, date?: day key, onSaved(record), onCancel() }
 * Returns { el, setScore(n), focus(), isDirty() }.
 */
export function createCheckinForm({ entry = null, date = today(), onSaved, onCancel } = {}) {
  const draft = entry
    ? { ...newEntryDefaults(entry.date), ...entry, emotions: [...(entry.emotions || [])], factors: [...(entry.factors || [])] }
    : newEntryDefaults(date);
  const original = JSON.stringify(draft);
  const ui = { openCore: draft.emotions.length ? (coreOf(draft.emotions[0])?.id || EMOTION_WHEEL[0].id) : null };

  const error = h('p.form-error', { hidden: true, role: 'alert' });
  const scoreHint = h('p.mood-score-caption', { 'aria-live': 'polite' });

  const scorePicker = levelPicker({
    levels: MOOD_LEVELS, value: draft.score, label: 'Mood', size: 'lg',
    onChange: (v) => { draft.score = v; updateCaption(); hideError(); },
  });
  const energyPicker = levelPicker({
    levels: ENERGY_LEVELS, value: draft.energy, label: 'Energy', size: 'sm', allowClear: true,
    onChange: (v) => { draft.energy = v; },
  });
  const stressPicker = levelPicker({
    levels: STRESS_LEVELS, value: draft.stress, label: 'Stress', size: 'sm', allowClear: true,
    onChange: (v) => { draft.stress = v; },
  });

  const emotionsWrap = h('div.mood-emotions');
  const factorsWrap = h('div.mood-factors');
  const noteCount = h('small.mood-note-count', { 'aria-live': 'polite' });
  const note = h('textarea.input', {
    name: 'note', rows: 3, maxlength: NOTE_MAX, placeholder: 'What is on your mind? (optional)',
    'aria-label': 'Note',
    oninput: (e) => { draft.note = e.target.value; updateNoteCount(); },
  });
  note.value = draft.note || '';

  const dateInput = h('input.input', { type: 'date', value: draft.date, max: today(), 'aria-label': 'Date',
    onchange: (e) => { draft.date = e.target.value; } });
  const timeInput = h('input.input', { type: 'time', value: draft.time, 'aria-label': 'Time',
    onchange: (e) => { draft.time = e.target.value; } });

  const customEmotion = h('input.input', {
    type: 'text', maxlength: 30, placeholder: 'Add your own feeling', 'aria-label': 'Custom feeling',
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomEmotion(); } },
  });

  function updateCaption() {
    const lv = MOOD_LEVELS.find((l) => l.score === draft.score);
    scoreHint.textContent = lv ? `Feeling ${lv.label.toLowerCase()}` : 'Tap a face or press 1–5';
  }

  function updateNoteCount() {
    const len = (draft.note || '').length;
    noteCount.textContent = `${len}/${NOTE_MAX}`;
    noteCount.classList.toggle('is-near-limit', len > NOTE_MAX * 0.9);
  }

  function toggleIn(list, value) {
    const idx = list.indexOf(value);
    if (idx >= 0) list.splice(idx, 1); else list.push(value);
  }

  function addCustomEmotion() {
    const value = customEmotion.value.trim().replace(/\s+/g, ' ');
    if (!value) return;
    const label = value.charAt(0).toUpperCase() + value.slice(1);
    if (!draft.emotions.some((e) => e.toLowerCase() === label.toLowerCase())) draft.emotions.push(label);
    customEmotion.value = '';
    renderEmotions();
    customEmotion.focus();
  }

  function renderEmotions() {
    const selected = new Set(draft.emotions);
    const cores = h('div.mood-cores', { role: 'tablist', 'aria-label': 'Emotion families' }, EMOTION_WHEEL.map((core) => {
      const count = core.feelings.filter((f) => selected.has(f)).length + (selected.has(core.label) ? 1 : 0);
      const open = ui.openCore === core.id;
      return h('button', {
        type: 'button', role: 'tab', class: ['mood-core', open && 'is-open'], 'aria-selected': String(open),
        style: { '--core-color': core.color },
        onclick: () => { ui.openCore = open ? null : core.id; renderEmotions(); },
      }, h('span.mood-core-dot'), core.label, count ? h('span.mood-core-count', String(count)) : null);
    }));
    const openCore = EMOTION_WHEEL.find((c) => c.id === ui.openCore);
    const feelings = openCore && h('div.mood-feelings', { role: 'tabpanel', 'aria-label': `${openCore.label} feelings` },
      toggleChips([openCore.label, ...openCore.feelings], selected, (v) => { toggleIn(draft.emotions, v); renderEmotions(); }, { colorFor: () => openCore.color }));
    const chosen = draft.emotions.length
      ? h('div.mood-selected', h('span.mood-selected-label', 'Selected:'), draft.emotions.map((emo) => h('button', {
        type: 'button', class: 'mood-selected-chip', style: { '--chip-color': coreOf(emo)?.color || 'var(--accent)' },
        'aria-label': `Remove ${emo}`, title: `Remove ${emo}`,
        onclick: () => { toggleIn(draft.emotions, emo); renderEmotions(); },
      }, emo, icon('x', { size: 12 }))))
      : h('p.mood-muted', 'Pick a family, then the words that fit best.');
    mount(emotionsWrap, cores, feelings, chosen,
      h('div.mood-custom-row', customEmotion, button('Add', { size: 'sm', variant: 'soft', icon: 'plus', onClick: addCustomEmotion })));
  }

  function renderFactors() {
    const selected = new Set(draft.factors);
    const custom = draft.factors.filter((f) => !FACTOR_GROUPS.some((g) => g.factors.includes(f)));
    mount(factorsWrap,
      FACTOR_GROUPS.map((g) => h('div.mood-factor-group',
        h('span.mood-factor-group-label', g.label),
        toggleChips(g.factors, selected, (v) => { toggleIn(draft.factors, v); renderFactors(); }))),
      custom.length ? h('div.mood-factor-group', h('span.mood-factor-group-label', 'Other'),
        toggleChips(custom, selected, (v) => { toggleIn(draft.factors, v); renderFactors(); })) : null);
  }

  function hideError() { error.hidden = true; }

  function submit() {
    const message = validateEntry(draft);
    if (message) {
      error.textContent = message;
      error.hidden = false;
      if (!draft.score) scorePicker.focus();
      return;
    }
    const record = saveEntry(draft, entry ? entry.id : null);
    toast(entry ? 'Check-in updated' : `Check-in saved for ${relativeDay(record.date).toLowerCase()}`, { tone: 'success' });
    onSaved && onSaved(record);
  }

  function reset() {
    Object.assign(draft, newEntryDefaults(today()));
    scorePicker.set(null);
    energyPicker.set(null);
    stressPicker.set(null);
    note.value = '';
    dateInput.value = draft.date;
    timeInput.value = draft.time;
    ui.openCore = null;
    hideError();
    updateCaption();
    updateNoteCount();
    renderEmotions();
    renderFactors();
  }

  const form = h('form.mood-form', {
    'aria-label': entry ? 'Edit check-in' : 'New check-in',
    onsubmit: (e) => { e.preventDefault(); submit(); },
    onkeydown: (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key === 'Escape' && entry && onCancel) { e.preventDefault(); onCancel(); }
    },
  },
  h('div.mood-form-section.mood-form-score',
    h('div.mood-section-head', h('h4', 'How are you feeling?'), scoreHint),
    scorePicker.el),
  h('div.mood-form-grid',
    h('div.mood-form-section', h('div.mood-section-head', h('h4', 'Energy')), energyPicker.el),
    h('div.mood-form-section', h('div.mood-section-head', h('h4', 'Stress')), stressPicker.el)),
  h('details.mood-form-section.mood-disclosure', { open: draft.emotions.length > 0 || !entry },
    h('summary', h('h4', 'Emotions'), h('small.mood-muted', 'What words describe it?')),
    emotionsWrap),
  h('details.mood-form-section.mood-disclosure', { open: draft.factors.length > 0 },
    h('summary', h('h4', 'What is influencing it?'), h('small.mood-muted', 'Optional factors')),
    factorsWrap),
  h('div.mood-form-section',
    h('div.mood-section-head', h('h4', 'Note'), noteCount),
    note),
  h('div.mood-form-when',
    h('label.mood-when-field', h('span', 'Date'), dateInput),
    h('label.mood-when-field', h('span', 'Time'), timeInput)),
  error,
  h('div.mood-form-actions',
    entry ? button('Cancel', { variant: 'ghost', onClick: () => onCancel && onCancel() }) : button('Reset', { variant: 'ghost', onClick: reset }),
    h('small.mood-muted.mood-shortcut', 'Ctrl + Enter to save'),
    button(entry ? 'Save changes' : 'Save check-in', { variant: 'primary', type: 'submit', icon: 'check' })));

  updateCaption();
  updateNoteCount();
  renderEmotions();
  renderFactors();

  return {
    el: form,
    setScore: (n) => { draft.score = n; scorePicker.set(n); updateCaption(); hideError(); },
    focus: () => scorePicker.focus(),
    isDirty: () => JSON.stringify(draft) !== original,
  };
}

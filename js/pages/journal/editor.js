// Journal entry editor with autosave, tags, gratitude list, mood and prompt picker.

import { h, mount, on } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, iconButton, card, toast, confirmDialog } from '../../core/ui.js';
import { today, toTime, formatTime, formatDay } from '../../core/dates.js';
import { MOOD_LEVELS } from '../../data/emotions.js';
import { PROMPT_THEMES, randomPrompt } from '../../data/prompts.js';
import {
  blankDraft, isEmptyDraft, saveDraft, removeEntry, getEntry, tagCounts, normalizeTag,
  wordCount, readingMinutes, GRATITUDE_MAX, TITLE_MAX,
} from './model.js';
import { wrapSelection, toggleList, insertAtCursor } from './format.js';

const AUTOSAVE_MS = 800;

/* ------------------------------------------------------------------ Tag input */

/**
 * Tag editor with autocomplete from existing tags.
 * tagInput({ tags, suggestions:[{tag,count}], onChange(tags) })
 */
function tagInput({ tags, suggestions, onChange }) {
  const current = [...tags];
  let active = -1;
  let matches = [];
  const listId = `journal-tag-list-${Math.random().toString(36).slice(2, 7)}`;

  const chips = h('div.journal-tag-chips');
  const quick = h('div.journal-tag-quick');
  const list = h('ul.journal-tag-suggest', { id: listId, role: 'listbox', hidden: true });
  const inputEl = h('input.journal-tag-field', {
    type: 'text', placeholder: current.length ? 'Add tag…' : 'Add tags, e.g. work, family', maxlength: 30,
    role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': listId, 'aria-label': 'Add tag',
    oninput: () => { active = -1; renderSuggestions(); },
    onkeydown: onKey,
    onblur: () => setTimeout(() => { commit(inputEl.value); hideList(); }, 120),
    onfocus: () => renderSuggestions(),
  });

  function emit() {
    onChange([...current]);
    renderChips();
    renderQuick();
  }

  function commit(raw) {
    const added = String(raw || '').split(',').map(normalizeTag).filter((t) => t && !current.includes(t));
    inputEl.value = '';
    if (!added.length) return false;
    current.push(...added);
    emit();
    return true;
  }

  function removeTag(tag) {
    const idx = current.indexOf(tag);
    if (idx >= 0) current.splice(idx, 1);
    emit();
    inputEl.focus();
  }

  function hideList() {
    list.hidden = true;
    inputEl.setAttribute('aria-expanded', 'false');
    inputEl.removeAttribute('aria-activedescendant');
  }

  function renderSuggestions() {
    const q = normalizeTag(inputEl.value);
    matches = suggestions.filter((s) => !current.includes(s.tag) && (!q || s.tag.includes(q)))
      .sort((a, b) => (b.tag.startsWith(q) - a.tag.startsWith(q)) || b.count - a.count)
      .slice(0, 6);
    if (!matches.length || document.activeElement !== inputEl) { hideList(); return; }
    mount(list, matches.map((s, i) => h('li', {
      id: `${listId}-${i}`, role: 'option', class: ['journal-tag-option', i === active && 'is-active'], 'aria-selected': String(i === active),
      onmousedown: (e) => { e.preventDefault(); commit(s.tag); renderSuggestions(); },
    }, h('span', `#${s.tag}`), h('small', String(s.count)))));
    list.hidden = false;
    inputEl.setAttribute('aria-expanded', 'true');
    if (active >= 0) inputEl.setAttribute('aria-activedescendant', `${listId}-${active}`);
    else inputEl.removeAttribute('aria-activedescendant');
  }

  function onKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!matches.length) return;
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      active = (active + delta + matches.length) % matches.length;
      renderSuggestions();
    } else if (e.key === 'Enter' || e.key === ',' || (e.key === 'Tab' && inputEl.value.trim())) {
      const pick = active >= 0 ? matches[active]?.tag : inputEl.value;
      if (!pick || !String(pick).trim()) return;
      e.preventDefault();
      commit(pick);
      active = -1;
      renderSuggestions();
    } else if (e.key === 'Backspace' && !inputEl.value && current.length) {
      e.preventDefault();
      current.pop();
      emit();
    } else if (e.key === 'Escape' && !list.hidden) {
      e.preventDefault();
      e.stopPropagation();
      hideList();
    }
  }

  function renderChips() {
    mount(chips, current.map((t) => h('span.journal-tag-chip',
      `#${t}`,
      h('button', { type: 'button', 'aria-label': `Remove tag ${t}`, title: 'Remove', onclick: () => removeTag(t) }, icon('x', { size: 12 })))));
    inputEl.placeholder = current.length ? 'Add tag…' : 'Add tags, e.g. work, family';
  }

  function renderQuick() {
    const popular = suggestions.filter((s) => !current.includes(s.tag)).slice(0, 8);
    mount(quick, popular.length ? [h('small.journal-muted', 'Popular:'), popular.map((s) => h('button.journal-tag-quick-btn', {
      type: 'button', onclick: () => { current.push(s.tag); emit(); },
    }, `+ ${s.tag}`))] : null);
  }

  renderChips();
  renderQuick();
  return h('div.journal-tags-input', h('div.journal-tag-box', { onclick: (e) => { if (e.target === e.currentTarget) inputEl.focus(); } }, chips, h('div.journal-tag-combo', inputEl, list)), quick);
}

/* ------------------------------------------------------------------ Editor */

/**
 * createEditor({ entryId, prompt, date, onExit(entryId|null) })
 * Returns { el, dispose() } — dispose flushes the pending save and discards empty entries.
 */
export function createEditor({ entryId = null, prompt = '', date = today(), onExit }) {
  const existing = getEntry(entryId);
  const draft = existing ? { ...blankDraft(), ...existing, tags: [...(existing.tags || [])], gratitude: [...(existing.gratitude || [])] } : blankDraft(date, prompt);
  let id = existing ? existing.id : null;
  let dirty = false;
  let promptTheme = '';
  let suggestion = randomPrompt();

  const status = h('span.journal-save-status', { role: 'status', 'aria-live': 'polite' }, existing ? `Last saved ${formatTime(toTime(existing.updatedAt))}` : 'New entry');
  const counter = h('div.journal-counter', { 'aria-live': 'off' });
  const promptBox = h('div.journal-prompt-slot');
  const pickerBox = h('div.journal-picker');
  const gratitudeBox = h('div.journal-gratitude-edit');
  const moodBox = h('div.journal-mood-pick', { role: 'radiogroup', 'aria-label': 'Mood (optional)' });

  /* ----- autosave ----- */
  function setStatus(text, tone = '') {
    status.textContent = text;
    status.dataset.tone = tone;
  }

  let saveTimer = null;
  const cancelSave = () => clearTimeout(saveTimer);
  const saveLater = () => { cancelSave(); saveTimer = setTimeout(() => save(), AUTOSAVE_MS); };

  function save({ quiet = true } = {}) {
    cancelSave();
    if (!dirty && id) return;
    if (isEmptyDraft(draft) && !id) {
      setStatus('Start writing — your entry saves automatically');
      return;
    }
    const record = saveDraft(draft, id);
    const wasNew = !id;
    id = record.id;
    dirty = false;
    setStatus(`Saved ${formatTime(toTime())}`, 'saved');
    if (wasNew) history.replaceState(null, '', `#/journal?id=${encodeURIComponent(id)}&mode=edit`);
    if (!quiet) toast('Entry saved', { tone: 'success' });
  }

  function changed() {
    dirty = true;
    setStatus('Saving…', 'pending');
    saveLater();
  }

  /* ----- main fields ----- */
  const dateInput = h('input.input', { type: 'date', value: draft.date, max: today(), 'aria-label': 'Entry date',
    onchange: (e) => { if (e.target.value) { draft.date = e.target.value; changed(); } } });

  const titleInput = h('input.input.journal-title-input', {
    type: 'text', maxlength: TITLE_MAX, placeholder: 'Title (optional)', 'aria-label': 'Title',
    oninput: (e) => { draft.title = e.target.value; changed(); },
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } },
  });
  titleInput.value = draft.title;

  const body = h('textarea.input.journal-body-input', {
    rows: 14, placeholder: 'Write freely. Use **bold**, *italic* and "- " for lists.', 'aria-label': 'Entry text',
    oninput: (e) => { draft.body = e.target.value; updateCounter(); changed(); },
    onkeydown: onBodyKey,
  });
  body.value = draft.body;

  function onBodyKey(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); format('bold'); }
    else if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); format('italic'); }
    else if (e.key === 'Enter' && !mod && !e.shiftKey) continueList(e);
  }

  /** Pressing Enter on a list line starts the next bullet; on an empty bullet it ends the list. */
  function continueList(e) {
    const { selectionStart: pos, value } = body;
    const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
    const line = value.slice(lineStart, pos);
    const m = line.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
    if (!m) return;
    e.preventDefault();
    if (!m[3].trim()) {
      body.value = value.slice(0, lineStart) + value.slice(pos);
      body.setSelectionRange(lineStart, lineStart);
    } else {
      const marker = /\d/.test(m[2]) ? `${parseInt(m[2], 10) + 1}${m[2].slice(-1)}` : m[2];
      insertAtCursor(body, `\n${m[1]}${marker} `);
    }
    body.dispatchEvent(new Event('input'));
  }

  function format(kind) {
    if (kind === 'bold') wrapSelection(body, '**');
    else if (kind === 'italic') wrapSelection(body, '*');
    else if (kind === 'list') toggleList(body);
    else if (kind === 'time') insertAtCursor(body, `${formatTime(toTime())} — `);
    body.dispatchEvent(new Event('input'));
  }

  function updateCounter() {
    const words = wordCount(draft.body);
    mount(counter,
      h('span', h('strong', String(words)), ` word${words === 1 ? '' : 's'}`),
      h('span', `${draft.body.length} characters`),
      words ? h('span', `${readingMinutes(words)} min read`) : null);
  }

  const toolbar = h('div.journal-toolbar', { role: 'toolbar', 'aria-label': 'Formatting' },
    h('button.journal-tool', { type: 'button', title: 'Bold (Ctrl+B)', 'aria-label': 'Bold', onclick: () => format('bold') }, h('strong', 'B')),
    h('button.journal-tool', { type: 'button', title: 'Italic (Ctrl+I)', 'aria-label': 'Italic', onclick: () => format('italic') }, h('em', 'I')),
    h('button.journal-tool', { type: 'button', title: 'Bulleted list', 'aria-label': 'Bulleted list', onclick: () => format('list') }, icon('list', { size: 16 })),
    h('button.journal-tool', { type: 'button', title: 'Insert current time', 'aria-label': 'Insert current time', onclick: () => format('time') }, icon('clock', { size: 16 })),
    h('span.journal-toolbar-spacer'),
    counter);

  /* ----- mood ----- */
  function renderMood() {
    mount(moodBox, MOOD_LEVELS.map((lv) => h('button', {
      type: 'button', role: 'radio', class: ['journal-mood-btn', draft.mood === lv.score && 'is-selected'],
      style: { '--level-color': lv.color }, 'aria-checked': String(draft.mood === lv.score), title: lv.label, 'aria-label': lv.label,
      onclick: () => { draft.mood = draft.mood === lv.score ? null : lv.score; renderMood(); changed(); },
    }, lv.emoji)));
  }

  /* ----- prompt ----- */
  function renderPromptSlot() {
    mount(promptBox, draft.prompt ? h('blockquote.journal-prompt-active',
      icon('sparkles', { size: 16 }),
      h('span', draft.prompt),
      iconButton('x', 'Remove prompt', () => { draft.prompt = ''; renderPromptSlot(); changed(); }, { size: 16 })) : null);
  }

  function renderPicker() {
    const themeSelect = h('select.input', { 'aria-label': 'Prompt theme', onchange: (e) => { promptTheme = e.target.value; suggestion = randomPrompt(promptTheme || null); renderPicker(); } },
      h('option', { value: '' }, 'All themes'),
      PROMPT_THEMES.map((t) => h('option', { value: t.id, selected: t.id === promptTheme }, `${t.label} (${t.prompts.length})`)));
    mount(pickerBox,
      themeSelect,
      suggestion && h('p.journal-picker-text', { 'aria-live': 'polite' }, suggestion.text, h('small', suggestion.themeLabel)),
      h('div.journal-picker-actions',
        button('Shuffle', { size: 'sm', variant: 'ghost', icon: 'refresh', onClick: () => { suggestion = randomPrompt(promptTheme || null, suggestion?.text); renderPicker(); } }),
        button('Use prompt', { size: 'sm', variant: 'soft', icon: 'check', onClick: () => {
          if (!suggestion) return;
          draft.prompt = suggestion.text;
          renderPromptSlot();
          changed();
          body.focus();
        } })));
  }

  /* ----- gratitude ----- */
  function renderGratitude(focusIndex = null) {
    const items = draft.gratitude.length ? draft.gratitude : [''];
    if (!draft.gratitude.length) draft.gratitude = items;
    const inputs = items.map((value, i) => {
      const inp = h('input.input', {
        type: 'text', maxlength: 140, value, placeholder: i === 0 ? 'Something you are grateful for' : 'Another one…',
        'aria-label': `Gratitude item ${i + 1}`,
        oninput: (e) => { draft.gratitude[i] = e.target.value; changed(); },
        onkeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (draft.gratitude.length < GRATITUDE_MAX && e.target.value.trim()) { draft.gratitude.splice(i + 1, 0, ''); renderGratitude(i + 1); }
          } else if (e.key === 'Backspace' && !e.target.value && draft.gratitude.length > 1) {
            e.preventDefault();
            draft.gratitude.splice(i, 1);
            renderGratitude(Math.max(0, i - 1));
            changed();
          }
        },
      });
      return h('li.journal-gratitude-row',
        h('span.journal-gratitude-num', { 'aria-hidden': 'true' }, String(i + 1)),
        inp,
        items.length > 1 && iconButton('x', `Remove item ${i + 1}`, () => { draft.gratitude.splice(i, 1); renderGratitude(); changed(); }, { size: 16 }));
    });
    const filled = draft.gratitude.filter((g) => g.trim()).length;
    mount(gratitudeBox,
      h('ol.journal-gratitude-list', inputs),
      h('div.journal-gratitude-foot',
        h('small.journal-muted', `${filled}/${GRATITUDE_MAX}`),
        draft.gratitude.length < GRATITUDE_MAX && button('Add item', { size: 'sm', variant: 'ghost', icon: 'plus', onClick: () => { draft.gratitude.push(''); renderGratitude(draft.gratitude.length - 1); } })));
    if (focusIndex != null) gratitudeBox.querySelectorAll('input')[focusIndex]?.focus();
  }

  /* ----- actions ----- */
  function done() {
    save();
    onExit(isEmptyDraft(draft) ? null : id);
  }

  async function deleteDraft() {
    if (!id) { draft.title = ''; draft.body = ''; draft.gratitude = []; onExit(null); return; }
    const ok = await confirmDialog({ title: 'Delete this entry?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    cancelSave();
    removeEntry(id);
    id = null;
    draft.title = ''; draft.body = ''; draft.gratitude = [];
    toast('Entry deleted');
    onExit(null);
  }

  const focusToggle = button('Focus', { size: 'sm', variant: 'ghost', icon: 'eye', attrs: { 'aria-pressed': 'false' }, onClick: () => {
    const focused = el.classList.toggle('is-focus-mode');
    focusToggle.setAttribute('aria-pressed', String(focused));
    body.focus();
  } });

  const el = h('div.journal-editor', {
    onkeydown: (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); dirty = true; save({ quiet: false }); }
      else if (mod && e.key === 'Enter') { e.preventDefault(); done(); }
      else if (e.key === 'Escape' && !document.body.classList.contains('has-modal')) { e.preventDefault(); done(); }
    },
  },
  h('div.journal-editor-bar',
    button('Done', { variant: 'primary', icon: 'check', onClick: done }),
    status,
    h('span.journal-editor-bar-spacer'),
    focusToggle,
    iconButton('trash', 'Delete entry', deleteDraft, { className: 'is-danger' })),
  h('div.journal-editor-grid',
    h('div.journal-editor-main',
      h('div.journal-editor-meta',
        h('label.journal-date-field', icon('calendar', { size: 16 }), dateInput),
        moodBox),
      titleInput,
      promptBox,
      h('div.journal-body-wrap', toolbar, body),
      h('p.journal-hint.journal-muted', 'Autosaves as you type · Ctrl+S save · Ctrl+Enter or Esc to finish')),
    h('aside.journal-editor-side',
      card({ title: 'Need a prompt?', icon: 'sparkles', className: 'journal-side-card' }, pickerBox),
      card({ title: 'Tags', icon: 'tag', className: 'journal-side-card' }, tagInput({ tags: draft.tags, suggestions: tagCounts(), onChange: (tags) => { draft.tags = tags; changed(); } })),
      card({ title: 'Gratitude', subtitle: `Up to ${GRATITUDE_MAX} things`, icon: 'heart', className: 'journal-side-card' }, gratitudeBox))));

  renderMood();
  renderPromptSlot();
  renderPicker();
  renderGratitude();
  updateCounter();

  const offUnload = on(window, 'beforeunload', () => { if (dirty) save(); });
  requestAnimationFrame(() => (existing ? body : titleInput).focus());

  return {
    el,
    dispose() {
      offUnload();
      cancelSave();
      if (dirty) save();
      if (id && isEmptyDraft(draft) && getEntry(id)) {
        removeEntry(id);
        toast(`Empty entry for ${formatDay(draft.date)} discarded`);
      }
    },
  };
}

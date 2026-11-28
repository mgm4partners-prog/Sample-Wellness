// Read view for a single journal entry.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, iconButton, confirmDialog, toast, downloadFile, emptyState, badge } from '../../core/ui.js';
import { formatDay, formatTime, toTime, toKey, relativeDay } from '../../core/dates.js';
import { moodLevel } from '../../data/emotions.js';
import { formattedBody } from './format.js';
import {
  displayTitle, entryWords, readingMinutes, neighbours, togglePin, removeEntry, restoreEntry,
  entryToMarkdown, entryFilename, plainText,
} from './model.js';

function navLink(entry, direction, onOpen) {
  if (!entry) return h('span.journal-nav-placeholder');
  return h('button', {
    type: 'button', class: `journal-nav-link is-${direction}`, onclick: () => onOpen(entry.id),
    'aria-label': `${direction === 'older' ? 'Older' : 'Newer'} entry: ${displayTitle(entry)}`,
  },
  direction === 'older' && icon('chevronLeft', { size: 18 }),
  h('span.journal-nav-text', h('small', direction === 'older' ? 'Older' : 'Newer'), h('span', displayTitle(entry))),
  direction === 'newer' && icon('chevronRight', { size: 18 }));
}

async function copyText(entry) {
  try {
    await navigator.clipboard.writeText(entryToMarkdown(entry));
    toast('Copied as Markdown', { tone: 'success' });
  } catch {
    toast('Copy is not available in this browser', { tone: 'error' });
  }
}

/**
 * readerView({ entry, onEdit(id), onBack(), onTag(tag), onOpen(id) })
 * Returns { el, keydown(e) } so the page can route keyboard shortcuts.
 */
export function readerView({ entry, onEdit, onBack, onTag, onOpen }) {
  if (!entry) {
    const el = emptyState({ icon: 'book', title: 'Entry not found', text: 'It may have been deleted.', action: button('Back to journal', { variant: 'primary', onClick: onBack }) });
    return { el, keydown: () => {} };
  }

  const { newer, older } = neighbours(entry.id);
  const lv = moodLevel(entry.mood);
  const words = entryWords(entry);
  const grateful = (entry.gratitude || []).filter(Boolean);
  const hasBody = !!plainText(entry.body);

  async function remove() {
    const ok = await confirmDialog({ title: 'Delete this entry?', message: `"${displayTitle(entry)}" will be removed.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    removeEntry(entry.id);
    toast('Entry deleted', { duration: 5000, action: { label: 'Undo', onClick: () => { restoreEntry(entry); onOpen(entry.id); } } });
    onBack();
  }

  const el = h('article.journal-reader', { 'aria-labelledby': 'journal-reader-title' },
    h('div.journal-reader-bar',
      button('All entries', { variant: 'ghost', icon: 'chevronLeft', onClick: onBack }),
      h('span.journal-editor-bar-spacer'),
      iconButton('star', entry.pinned ? 'Unpin entry' : 'Pin entry', () => togglePin(entry), { className: entry.pinned ? 'is-pinned' : '' }),
      iconButton('copy', 'Copy as Markdown', () => copyText(entry)),
      iconButton('download', 'Export as Markdown', () => downloadFile(entryFilename(entry), entryToMarkdown(entry), 'text/markdown')),
      iconButton('trash', 'Delete entry', remove, { className: 'is-danger' }),
      button('Edit', { variant: 'primary', icon: 'edit', onClick: () => onEdit(entry.id) })),
    h('div.journal-paper',
      h('header.journal-reader-head',
        h('div.journal-reader-date',
          h('span.journal-reader-day', String(Number(entry.date.slice(8)))),
          h('div',
            h('strong', relativeDay(entry.date)),
            h('small', formatDay(entry.date, { year: true })))),
        lv && h('span.journal-reader-mood', { style: { '--level-color': lv.color }, title: `Mood: ${lv.label}` }, lv.emoji, h('span', lv.label)),
        entry.pinned && badge('Pinned', 'accent')),
      h('h1.journal-reader-title#journal-reader-title', displayTitle(entry)),
      entry.prompt && h('blockquote.journal-reader-prompt', icon('sparkles', { size: 16 }), h('span', entry.prompt)),
      hasBody ? formattedBody(entry.body, 'journal-prose') : h('p.journal-muted', 'No written text in this entry.'),
      grateful.length && h('section.journal-reader-gratitude',
        h('h2', icon('heart', { size: 16 }), 'Grateful for'),
        h('ul', grateful.map((g) => h('li', g)))),
      (entry.tags || []).length && h('div.journal-reader-tags', entry.tags.map((t) => h('button.journal-tag-pill', { type: 'button', onclick: () => onTag(t), title: `Show entries tagged ${t}` }, `#${t}`))),
      h('footer.journal-reader-meta',
        h('span', `${words} words · ${readingMinutes(words)} min read`),
        entry.createdAt && h('span', `Written ${formatDay(toKey(entry.createdAt))} at ${formatTime(toTime(entry.createdAt))}`),
        entry.updatedAt && entry.updatedAt !== entry.createdAt && h('span', `Edited ${formatTime(toTime(entry.updatedAt))}, ${formatDay(toKey(entry.updatedAt))}`))),
    h('nav.journal-reader-nav', { 'aria-label': 'Entry navigation' }, navLink(older, 'older', onOpen), navLink(newer, 'newer', onOpen)),
    h('p.journal-hint.journal-muted', 'Shortcuts: E edit · ← older · → newer · P pin · Esc back'));

  function keydown(e) {
    if (e.key === 'e') { e.preventDefault(); onEdit(entry.id); }
    else if (e.key === 'ArrowLeft' && older) { e.preventDefault(); onOpen(older.id); }
    else if (e.key === 'ArrowRight' && newer) { e.preventDefault(); onOpen(newer.id); }
    else if (e.key === 'p') { e.preventDefault(); togglePin(entry); }
    else if (e.key === 'Escape') { e.preventDefault(); onBack(); }
  }

  return { el, keydown };
}

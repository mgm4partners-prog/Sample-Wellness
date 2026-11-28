// Safe lightweight formatting for journal entries.
// Input is always HTML-escaped first; only a fixed set of tags is produced afterwards.

import { h, escapeHtml } from '../../core/dom.js';
import { queryWords } from './model.js';

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

/** Inline formatting on an already-escaped string: **bold** and *italic*. */
function inline(escaped) {
  return escaped
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?=\S)(.+?)(?<=\S)\*(?!\*)/g, '$1<em>$2</em>');
}

/** Split text into blocks: paragraphs and (un)ordered lists. */
function parseBlocks(text) {
  const blocks = [];
  let para = [];
  let list = null;
  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', lines: para });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (const line of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const bullet = line.match(BULLET);
    const numbered = !bullet && line.match(NUMBERED);
    if (bullet || numbered) {
      flushPara();
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
      list.items.push((bullet || numbered)[1]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return blocks;
}

/** Convert entry text into a safe HTML string. */
export function formatBody(text) {
  return parseBlocks(text).map((block) => {
    if (block.type === 'p') return `<p>${block.lines.map((l) => inline(escapeHtml(l))).join('<br>')}</p>`;
    const items = block.items.map((it) => `<li>${inline(escapeHtml(it))}</li>`).join('');
    return `<${block.type}>${items}</${block.type}>`;
  }).join('\n');
}

/** Element with formatted body content. */
export function formattedBody(text, className = 'journal-prose') {
  return h('div', { class: className, html: formatBody(text) });
}

/** Text with search terms wrapped in <mark>, built from text nodes (no HTML parsing). */
export function highlight(text, query) {
  const words = queryWords(query).map((w) => w.replace(/^#/, '')).filter(Boolean);
  const value = String(text || '');
  if (!words.length || !value) return value;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return value.split(pattern).map((part, i) => (i % 2 ? h('mark.journal-mark', part) : part));
}

/** Wrap the current textarea selection with markers (used for bold/italic). */
export function wrapSelection(textarea, marker) {
  const { selectionStart: start, selectionEnd: end, value } = textarea;
  const selected = value.slice(start, end);
  const before = value.slice(Math.max(0, start - marker.length), start);
  const after = value.slice(end, end + marker.length);
  if (before === marker && after === marker) {
    textarea.value = value.slice(0, start - marker.length) + selected + value.slice(end + marker.length);
    textarea.setSelectionRange(start - marker.length, end - marker.length);
  } else {
    const inner = selected || 'text';
    textarea.value = value.slice(0, start) + marker + inner + marker + value.slice(end);
    textarea.setSelectionRange(start + marker.length, start + marker.length + inner.length);
  }
  textarea.focus();
}

/** Toggle "- " bullets on every selected line. */
export function toggleList(textarea) {
  const { selectionStart: start, selectionEnd: end, value } = textarea;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineEndIdx = value.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  const lines = value.slice(lineStart, lineEnd).split('\n');
  const allBulleted = lines.every((l) => BULLET.test(l) || !l.trim());
  const next = lines.map((l) => (allBulleted ? l.replace(/^\s*[-*•]\s+/, '') : (l.trim() ? `- ${l}` : l))).join('\n');
  textarea.value = value.slice(0, lineStart) + next + value.slice(lineEnd);
  textarea.setSelectionRange(lineStart, lineStart + next.length);
  textarea.focus();
}

/** Insert text at the cursor. */
export function insertAtCursor(textarea, text) {
  const { selectionStart: start, selectionEnd: end, value } = textarea;
  textarea.value = value.slice(0, start) + text + value.slice(end);
  textarea.setSelectionRange(start + text.length, start + text.length);
  textarea.focus();
}

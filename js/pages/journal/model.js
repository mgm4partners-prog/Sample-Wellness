// Journal data access, search, statistics and Markdown export (no DOM).

import store from '../../core/store.js';
import { today, addDays, addMonths, formatDay, formatTime, toTime, diffDays } from '../../core/dates.js';
import { streaks, countBy, sum } from '../../core/stats.js';
import { moodLevel } from '../../data/emotions.js';

export const GRATITUDE_MAX = 5;
export const TITLE_MAX = 120;
export const TAG_MAX = 30;
export const WORDS_PER_MINUTE = 200;

/* ------------------------------------------------------------------ Text helpers */

export function wordCount(text) {
  const m = String(text || '').trim().match(/[\p{L}\p{N}'’-]+/gu);
  return m ? m.length : 0;
}

export function entryWords(entry) {
  return wordCount(entry.title) + wordCount(entry.body) + sum((entry.gratitude || []).map(wordCount));
}

export function readingMinutes(words) {
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** Normalize a tag: lowercase, trimmed, internal spaces to dashes, no leading '#'. */
export function normalizeTag(raw) {
  return String(raw || '').trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, TAG_MAX);
}

/** Strip lightweight formatting markers for plain-text previews. */
export function plainText(body) {
  return String(body || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function displayTitle(entry) {
  if (entry.title && entry.title.trim()) return entry.title.trim();
  const text = plainText(entry.body);
  if (text) return text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text;
  return `Entry for ${formatDay(entry.date)}`;
}

/** Excerpt around the first search hit (or the beginning). */
export function excerpt(entry, query = '', length = 180) {
  const text = plainText(entry.body) || (entry.gratitude || []).filter(Boolean).map((g) => `Grateful for ${g}`).join(' · ');
  if (!text) return '';
  const words = queryWords(query);
  let start = 0;
  if (words.length) {
    const lower = text.toLowerCase();
    const idx = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0), Infinity);
    if (idx !== Infinity && idx > 60) start = text.lastIndexOf(' ', idx - 40) + 1;
  }
  const slice = text.slice(start, start + length);
  return `${start > 0 ? '…' : ''}${slice}${start + length < text.length ? '…' : ''}`;
}

export function queryWords(query) {
  return String(query || '').toLowerCase().split(/\s+/).map((w) => w.trim()).filter(Boolean);
}

/** Full-text match: every query word must appear in title, body, tags, prompt or gratitude. */
export function matches(entry, query) {
  const words = queryWords(query);
  if (!words.length) return true;
  const hay = [entry.title, entry.body, entry.prompt, ...(entry.tags || []).map((t) => `#${t} ${t}`), ...(entry.gratitude || [])].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w.replace(/^#/, '')));
}

/* ------------------------------------------------------------------ Queries */

export const byNewest = (a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

export function allEntries() {
  return store.list('journal').filter((e) => e && e.date).sort(byNewest);
}

export function getEntry(id) {
  return id ? store.get('journal', id) : null;
}

/** All tags with usage counts, most used first. */
export function tagCounts(entries = allEntries()) {
  const counts = countBy(entries.filter((e) => (e.tags || []).length), (e) => e.tags);
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag, count]) => ({ tag, count }));
}

/**
 * Filter + sort entries for the list view.
 * filters: { query, tag, pinnedOnly, mood, sort: 'newest'|'oldest'|'longest' }
 */
export function filterEntries(entries, { query = '', tag = '', pinnedOnly = false, mood = null, sort = 'newest' } = {}) {
  const out = entries.filter((e) => matches(e, query)
    && (!tag || (e.tags || []).includes(tag))
    && (!pinnedOnly || e.pinned)
    && (!mood || e.mood === mood));
  if (sort === 'oldest') out.sort((a, b) => -byNewest(a, b));
  else if (sort === 'longest') out.sort((a, b) => entryWords(b) - entryWords(a));
  else out.sort(byNewest);
  return out;
}

/** Entries from the same calendar day in previous years, plus a week and a month ago. */
export function onThisDay(dayKey = today(), entries = allEntries()) {
  const md = dayKey.slice(5);
  const out = [];
  for (const e of entries) {
    if (e.date < dayKey && e.date.slice(5) === md) {
      const years = Number(dayKey.slice(0, 4)) - Number(e.date.slice(0, 4));
      out.push({ entry: e, label: years === 1 ? '1 year ago' : `${years} years ago`, order: years * 400 });
    }
  }
  const monthAgo = addMonths(dayKey, -1);
  const weekAgo = addDays(dayKey, -7);
  for (const e of entries) {
    if (e.date === monthAgo) out.push({ entry: e, label: '1 month ago', order: 31 });
    else if (e.date === weekAgo) out.push({ entry: e, label: '1 week ago', order: 7 });
  }
  return out.sort((a, b) => a.order - b.order);
}

/** Neighbouring entries in chronological order. */
export function neighbours(id, entries = allEntries()) {
  const idx = entries.findIndex((e) => e.id === id);
  if (idx < 0) return { newer: null, older: null };
  return { newer: entries[idx - 1] || null, older: entries[idx + 1] || null };
}

/* ------------------------------------------------------------------ Stats */

export function journalStats(entries = allEntries()) {
  const days = Array.from(new Set(entries.map((e) => e.date)));
  const words = entries.map(entryWords);
  const totalWords = sum(words);
  const { current, longest } = streaks(days);
  const monthKey = today().slice(0, 7);
  const thisMonth = entries.filter((e) => e.date.startsWith(monthKey)).length;
  const gratitude = sum(entries.map((e) => (e.gratitude || []).filter(Boolean).length));
  const first = days.length ? days.slice().sort()[0] : null;
  return {
    entries: entries.length,
    days: days.length,
    totalWords,
    avgWords: entries.length ? Math.round(totalWords / entries.length) : 0,
    longestEntry: words.length ? Math.max(...words) : 0,
    currentStreak: current,
    longestStreak: longest,
    thisMonth,
    gratitude,
    pinned: entries.filter((e) => e.pinned).length,
    first,
    spanDays: first ? diffDays(first, today()) + 1 : 0,
  };
}

/** Words written per day key. */
export function wordsByDay(entries = allEntries()) {
  const out = {};
  for (const e of entries) out[e.date] = (out[e.date] || 0) + entryWords(e);
  return out;
}

/** Hour-of-day buckets from createdAt timestamps. */
export function writingHours(entries = allEntries()) {
  const buckets = new Array(24).fill(0);
  for (const e of entries) {
    if (!e.createdAt) continue;
    const d = new Date(e.createdAt);
    if (!isNaN(d)) buckets[d.getHours()]++;
  }
  return buckets;
}

/* ------------------------------------------------------------------ Persistence */

export function blankDraft(dateKey = today(), prompt = '') {
  return { date: dateKey, title: '', body: '', tags: [], gratitude: [], prompt, mood: null, pinned: false };
}

export function isEmptyDraft(d) {
  return !String(d.title || '').trim() && !String(d.body || '').trim() && !(d.gratitude || []).some((g) => String(g).trim());
}

export function toRecord(d) {
  return {
    date: d.date,
    title: String(d.title || '').trim().slice(0, TITLE_MAX),
    body: String(d.body || ''),
    tags: Array.from(new Set((d.tags || []).map(normalizeTag).filter(Boolean))),
    gratitude: (d.gratitude || []).map((g) => String(g).trim()).filter(Boolean).slice(0, GRATITUDE_MAX),
    prompt: d.prompt || '',
    mood: d.mood ? Number(d.mood) : null,
    pinned: !!d.pinned,
  };
}

export function saveDraft(draft, id = null) {
  const record = toRecord(draft);
  return id && getEntry(id) ? store.update('journal', id, record) : store.add('journal', record);
}

export function togglePin(entry) {
  return store.update('journal', entry.id, { pinned: !entry.pinned });
}

export function removeEntry(id) {
  return store.remove('journal', id);
}

export function restoreEntry(entry) {
  return store.add('journal', entry);
}

/* ------------------------------------------------------------------ Export */

export function slugify(text) {
  return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'entry';
}

export function entryToMarkdown(entry, { headingLevel = 1 } = {}) {
  const hashes = '#'.repeat(headingLevel);
  const lines = [`${hashes} ${displayTitle(entry)}`, ''];
  const meta = [`*${formatDay(entry.date, { year: true })}*`];
  const lv = moodLevel(entry.mood);
  if (lv) meta.push(`Mood: ${lv.emoji} ${lv.label}`);
  if (entry.pinned) meta.push('Pinned');
  lines.push(meta.join(' · '), '');
  if ((entry.tags || []).length) lines.push(`Tags: ${entry.tags.map((t) => `#${t}`).join(' ')}`, '');
  if (entry.prompt) lines.push(`> ${entry.prompt}`, '');
  if (String(entry.body || '').trim()) lines.push(entry.body.trim(), '');
  const grateful = (entry.gratitude || []).filter(Boolean);
  if (grateful.length) {
    lines.push(`${hashes}# Grateful for`, '');
    grateful.forEach((g) => lines.push(`- ${g}`));
    lines.push('');
  }
  return lines.join('\n');
}

export function allToMarkdown(entries) {
  const sorted = entries.slice().sort((a, b) => -byNewest(a, b));
  const header = [
    '# Journal',
    '',
    `Exported ${formatDay(today(), { year: true })} at ${formatTime(toTime())} · ${sorted.length} entr${sorted.length === 1 ? 'y' : 'ies'}`,
    '',
    '---',
    '',
  ];
  return header.join('\n') + sorted.map((e) => entryToMarkdown(e, { headingLevel: 2 })).join('\n---\n\n');
}

export function entryFilename(entry) {
  return `journal-${entry.date}-${slugify(displayTitle(entry))}.md`;
}

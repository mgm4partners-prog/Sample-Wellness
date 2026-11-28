// Rendering of individual check-ins, today's timeline and the grouped history list.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { iconButton, emptyState, confirmDialog, toast, badge, button, searchBox } from '../../core/ui.js';
import { formatTime, relativeDay, formatDay } from '../../core/dates.js';
import { round } from '../../core/stats.js';
import { moodLevel, coreOf, levelLabel, ENERGY_LEVELS, STRESS_LEVELS, MOOD_LEVELS } from '../../data/emotions.js';
import { deleteEntry, restoreEntry, avgOf, newestFirst, oldestFirst, matchesQuery, dayPartOf } from './model.js';

/** Ask for confirmation, delete, and offer undo. */
export async function confirmDelete(entry) {
  const ok = await confirmDialog({
    title: 'Delete check-in?',
    message: `${formatDay(entry.date)} at ${formatTime(entry.time)} will be removed.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return false;
  deleteEntry(entry.id);
  toast('Check-in deleted', { action: { label: 'Undo', onClick: () => restoreEntry(entry) }, duration: 5000 });
  return true;
}

export function moodFace(score, { size = 'md' } = {}) {
  const lv = moodLevel(score);
  if (!lv) return h('span', { class: `mood-face mood-face-${size} is-empty`, 'aria-hidden': 'true' }, '·');
  return h('span', { class: `mood-face mood-face-${size}`, style: { '--level-color': lv.color }, role: 'img', 'aria-label': `Mood: ${lv.label}` }, lv.emoji);
}

function metric(label, score, levels) {
  if (!score) return null;
  return h('span.mood-metric', { title: `${label}: ${levelLabel(levels, score)}` },
    h('span.mood-metric-label', label),
    h('span.mood-metric-dots', { 'aria-hidden': 'true' }, [1, 2, 3, 4, 5].map((i) => h('span', { class: ['mood-dot', i <= score && 'is-on'] }))),
    h('span.visually-hidden', `${score} of 5, ${levelLabel(levels, score)}`));
}

function tagList(emotions = [], factors = []) {
  if (!emotions.length && !factors.length) return null;
  return h('div.mood-tags',
    emotions.map((e) => h('span.mood-tag.mood-tag-emotion', { style: { '--chip-color': coreOf(e)?.color || 'var(--accent)' } }, e)),
    factors.map((f) => h('span.mood-tag.mood-tag-factor', icon('tag', { size: 11 }), f)));
}

/** A single check-in card with edit/delete controls. */
export function entryCard(entry, { onEdit, showDate = false } = {}) {
  const lv = moodLevel(entry.score);
  return h('article.mood-entry', { style: { '--level-color': lv?.color }, dataset: { id: entry.id } },
    moodFace(entry.score),
    h('div.mood-entry-body',
      h('div.mood-entry-head',
        h('strong.mood-entry-title', lv ? lv.label : 'Check-in'),
        h('span.mood-entry-time', icon('clock', { size: 12 }), showDate ? `${relativeDay(entry.date)} · ${formatTime(entry.time)}` : formatTime(entry.time)),
        h('span.mood-entry-part', dayPartOf(entry.time).label)),
      h('div.mood-entry-metrics', metric('Energy', entry.energy, ENERGY_LEVELS), metric('Stress', entry.stress, STRESS_LEVELS)),
      tagList(entry.emotions, entry.factors),
      entry.note && h('p.mood-entry-note', entry.note)),
    h('div.mood-entry-actions',
      onEdit && iconButton('edit', 'Edit check-in', () => onEdit(entry)),
      iconButton('trash', 'Delete check-in', () => confirmDelete(entry), { className: 'is-danger' })));
}

/** Today's check-ins as a vertical timeline. */
export function timeline(entries, { onEdit, onAdd } = {}) {
  if (!entries.length) {
    return emptyState({
      icon: 'clock',
      title: 'No check-ins yet today',
      text: 'Log how you feel a few times a day to spot patterns between morning and evening.',
      action: onAdd && button('Check in now', { variant: 'primary', icon: 'plus', onClick: onAdd }),
    });
  }
  return h('ol.mood-timeline', entries.slice().sort(oldestFirst).map((e) => h('li.mood-timeline-item',
    h('span.mood-timeline-time', formatTime(e.time)),
    entryCard(e, { onEdit }))));
}

/** Summary line for a group of same-day entries. */
function daySummary(list) {
  const avg = avgOf(list, 'score');
  const lv = moodLevel(avg);
  return h('div.mood-day-summary',
    lv && h('span.mood-day-avg', { style: { '--level-color': lv.color } }, lv.emoji, ` ${round(avg, 1)}`),
    badge(`${list.length} check-in${list.length === 1 ? '' : 's'}`),
    h('div.mood-day-strip', { 'aria-hidden': 'true' }, list.slice().sort(oldestFirst).map((e) => h('span.mood-day-seg', { style: { background: moodLevel(e.score)?.color } }))));
}

/**
 * History list grouped by day with search and level filters.
 * state: { query, levels:Set, limitDays }, onState(patch)
 */
export function historyView(entries, { state, onState, onEdit }) {
  const filtered = entries.filter((e) => matchesQuery(e, state.query) && (!state.levels.size || state.levels.has(e.score)));
  const byDay = {};
  for (const e of filtered.sort(newestFirst)) (byDay[e.date] = byDay[e.date] || []).push(e);
  const days = Object.keys(byDay).sort().reverse();
  const shown = days.slice(0, state.limitDays);

  const toolbar = h('div.mood-history-toolbar',
    searchBox((q) => onState({ query: q, limitDays: 14 }, { keepFocus: true }), { placeholder: 'Search notes, emotions, factors…', value: state.query }),
    h('div.mood-level-filter', { role: 'group', 'aria-label': 'Filter by mood' }, MOOD_LEVELS.map((lv) => h('button', {
      type: 'button', class: ['mood-level-toggle', state.levels.has(lv.score) && 'is-active'], style: { '--level-color': lv.color },
      'aria-pressed': String(state.levels.has(lv.score)), title: `Only ${lv.label.toLowerCase()} check-ins`,
      onclick: () => {
        const next = new Set(state.levels);
        if (next.has(lv.score)) next.delete(lv.score); else next.add(lv.score);
        onState({ levels: next });
      },
    }, lv.emoji))));

  const summary = h('p.mood-history-count.mood-muted',
    `${filtered.length} check-in${filtered.length === 1 ? '' : 's'} across ${days.length} day${days.length === 1 ? '' : 's'}`,
    (state.query || state.levels.size) ? [' · ', h('button.mood-link', { type: 'button', onclick: () => onState({ query: '', levels: new Set() }) }, 'Clear filters')] : null);

  if (!filtered.length) {
    return h('div.mood-history', toolbar, summary, emptyState({
      icon: 'search',
      title: entries.length ? 'No matching check-ins' : 'No check-ins in this period',
      text: entries.length ? 'Try a different search or mood filter.' : 'Check-ins you log will be listed here, grouped by day.',
    }));
  }

  return h('div.mood-history', toolbar, summary,
    shown.map((day) => h('section.mood-day', { 'aria-label': formatDay(day) },
      h('header.mood-day-head',
        h('h4.mood-day-title', relativeDay(day), h('small', formatDay(day, { weekday: true }))),
        daySummary(byDay[day])),
      h('div.mood-day-entries', byDay[day].map((e) => entryCard(e, { onEdit }))))),
    days.length > shown.length && h('div.mood-more',
      button(`Show more days (${days.length - shown.length} left)`, { variant: 'secondary', onClick: () => onState({ limitDays: state.limitDays + 14 }) })));
}

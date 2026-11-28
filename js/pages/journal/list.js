// Journal entries list: search, tag/mood/pinned filters, grouping by month, sidebar cards.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, card, emptyState, searchBox, select, statTile, iconButton } from '../../core/ui.js';
import { today, formatDay, relativeDay, WEEKDAYS_SHORT, MONTHS_LONG, weekday } from '../../core/dates.js';
import { MOOD_LEVELS, moodLevel } from '../../data/emotions.js';
import { promptForDay } from '../../data/prompts.js';
import { highlight } from './format.js';
import {
  allEntries, filterEntries, tagCounts, displayTitle, excerpt, entryWords, onThisDay, journalStats, togglePin,
} from './model.js';

export const PAGE_SIZE = 30;

export function defaultListState() {
  return { query: '', tag: '', pinnedOnly: false, mood: null, sort: 'newest', limit: PAGE_SIZE };
}

const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'longest', label: 'Longest first' },
];

function monthLabel(key) {
  return `${MONTHS_LONG[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
}

/** One entry card with a stretched open button and a pin toggle. */
function entryCard(entry, { query, onOpen }) {
  const lv = moodLevel(entry.mood);
  const words = entryWords(entry);
  const grateful = (entry.gratitude || []).filter(Boolean).length;
  const text = excerpt(entry, query);
  return h('article', { class: ['journal-card', entry.pinned && 'is-pinned'] },
    h('div.journal-card-date', { 'aria-hidden': 'true' },
      h('span.journal-card-wd', WEEKDAYS_SHORT[weekday(entry.date)]),
      h('span.journal-card-day', String(Number(entry.date.slice(8))))),
    h('div.journal-card-main',
      h('h3.journal-card-title',
        h('button.journal-card-open', { type: 'button', onclick: () => onOpen(entry.id), 'aria-label': `${displayTitle(entry)}, ${formatDay(entry.date)}` },
          highlight(displayTitle(entry), query))),
      text && h('p.journal-card-excerpt', highlight(text, query)),
      h('div.journal-card-meta',
        h('span', relativeDay(entry.date)),
        lv && h('span.journal-card-mood', { style: { '--level-color': lv.color }, title: `Mood: ${lv.label}` }, lv.emoji),
        h('span', `${words} words`),
        grateful ? h('span.journal-card-icon', { title: `${grateful} gratitude items` }, icon('heart', { size: 12 }), String(grateful)) : null,
        entry.prompt ? h('span.journal-card-icon', { title: `Prompt: ${entry.prompt}` }, icon('sparkles', { size: 12 }), 'Prompt') : null,
        (entry.tags || []).slice(0, 4).map((t) => h('span.journal-card-tag', `#${t}`)))),
    iconButton('star', entry.pinned ? 'Unpin entry' : 'Pin entry', () => togglePin(entry), { className: `journal-pin ${entry.pinned ? 'is-pinned' : ''}`, size: 16 }));
}

function toolbar(state, onState) {
  return h('div.journal-toolbar-row',
    searchBox((q) => onState({ query: q, limit: PAGE_SIZE }, { keepFocus: true }), { placeholder: 'Search entries…  ( / )', value: state.query }),
    select('sort', SORTS, state.sort, { onChange: (e) => onState({ sort: e.target.value }), className: 'journal-sort' }),
    select('mood', [{ value: '', label: 'Any mood' }, ...MOOD_LEVELS.map((lv) => ({ value: lv.score, label: `${lv.emoji} ${lv.label}` }))], state.mood ?? '',
      { onChange: (e) => onState({ mood: e.target.value ? Number(e.target.value) : null }), className: 'journal-mood-filter' }),
    h('button', { type: 'button', class: ['chip', 'journal-pinned-toggle', state.pinnedOnly && 'is-active'], 'aria-pressed': String(state.pinnedOnly),
      onclick: () => onState({ pinnedOnly: !state.pinnedOnly }) }, icon('star', { size: 14 }), 'Pinned'));
}

function tagBar(state, onState, tags) {
  if (!tags.length) return null;
  const shown = tags.slice(0, 14);
  if (state.tag && !shown.some((t) => t.tag === state.tag)) shown.push({ tag: state.tag, count: 0 });
  return h('div.journal-tagbar', { role: 'group', 'aria-label': 'Filter by tag' },
    h('button', { type: 'button', class: ['chip', !state.tag && 'is-active'], 'aria-pressed': String(!state.tag), onclick: () => onState({ tag: '' }) }, 'All'),
    shown.map((t) => h('button', {
      type: 'button', class: ['chip', state.tag === t.tag && 'is-active'], 'aria-pressed': String(state.tag === t.tag),
      onclick: () => onState({ tag: state.tag === t.tag ? '' : t.tag, limit: PAGE_SIZE }),
    }, `#${t.tag}`, h('span.journal-chip-count', String(t.count)))));
}

function groupedList(entries, state, { onOpen, onMore }) {
  const visible = entries.slice(0, state.limit);
  const groups = [];
  for (const e of visible) {
    const key = state.sort === 'longest' ? 'longest' : e.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(e); else groups.push({ key, items: [e] });
  }
  return h('div.journal-groups',
    groups.map((g) => h('section.journal-group',
      g.key !== 'longest' && h('h2.journal-group-title', monthLabel(g.key), h('small', `${g.items.length}${visible.length < entries.length ? '+' : ''}`)),
      h('div.journal-cards', g.items.map((e) => entryCard(e, { query: state.query, onOpen }))))),
    entries.length > visible.length && h('div.journal-more',
      button(`Show more (${entries.length - visible.length} left)`, { onClick: onMore })));
}

function onThisDayCard(onOpen) {
  const items = onThisDay(today());
  return card({ title: 'On this day', subtitle: formatDay(today(), { weekday: false }), icon: 'calendar', className: 'journal-side-card' },
    items.length
      ? h('ul.journal-otd', items.map(({ entry, label }) => h('li',
        h('button.journal-otd-item', { type: 'button', onclick: () => onOpen(entry.id) },
          h('small', label),
          h('strong', displayTitle(entry)),
          excerpt(entry, '', 90) && h('span', excerpt(entry, '', 90))))))
      : h('p.journal-muted', 'Past entries from this date — a week, a month or years ago — will resurface here.'));
}

function promptCard(onNew) {
  const p = promptForDay(today());
  return card({ title: 'Prompt of the day', subtitle: p.themeLabel, icon: 'sparkles', className: 'journal-side-card journal-prompt-card' },
    h('p.journal-prompt-text', p.text),
    button('Write about this', { variant: 'soft', icon: 'edit', size: 'sm', onClick: () => onNew(p.text) }));
}

function statsCard(onStats) {
  const s = journalStats();
  return h('div.grid.grid-2.journal-mini-stats',
    statTile({ label: 'Streak', value: s.currentStreak, unit: s.currentStreak === 1 ? 'day' : 'days', icon: 'flame', hint: `Best ${s.longestStreak}`, onClick: onStats }),
    statTile({ label: 'This month', value: s.thisMonth, unit: s.thisMonth === 1 ? 'entry' : 'entries', icon: 'book', hint: `${s.totalWords.toLocaleString()} words total`, onClick: onStats }));
}

/**
 * listView({ state, onState, onOpen, onNew, onStats })
 */
export function listView({ state, onState, onOpen, onNew, onStats }) {
  const entries = allEntries();
  const filtered = filterEntries(entries, state);
  const filtering = !!(state.query || state.tag || state.pinnedOnly || state.mood);
  const pinned = !filtering && state.sort === 'newest' ? filtered.filter((e) => e.pinned) : [];
  const rest = pinned.length ? filtered.filter((e) => !e.pinned) : filtered;

  let main;
  if (!entries.length) {
    main = emptyState({
      icon: 'book', title: 'Your journal is empty',
      text: 'Capture thoughts, gratitude and lessons. Entries stay on this device.',
      action: button('Write your first entry', { variant: 'primary', icon: 'plus', onClick: () => onNew() }),
    });
  } else if (!filtered.length) {
    main = emptyState({ icon: 'search', title: 'No entries match', text: 'Try different words or clear the filters.',
      action: button('Clear filters', { onClick: () => onState(defaultListState()) }) });
  } else {
    main = h('div.journal-results',
      pinned.length && h('section.journal-group.journal-pinned-group',
        h('h2.journal-group-title', icon('star', { size: 14 }), 'Pinned', h('small', String(pinned.length))),
        h('div.journal-cards', pinned.map((e) => entryCard(e, { query: state.query, onOpen })))),
      groupedList(rest, state, { onOpen, onMore: () => onState({ limit: state.limit + PAGE_SIZE }) }));
  }

  return h('div.journal-list-layout',
    h('div.journal-list-main',
      entries.length ? toolbar(state, onState) : null,
      tagBar(state, onState, tagCounts(entries)),
      entries.length ? h('p.journal-result-count.journal-muted', { 'aria-live': 'polite' },
        filtering ? `${filtered.length} of ${entries.length} entries` : `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`,
        filtering ? [' · ', h('button.journal-link', { type: 'button', onclick: () => onState(defaultListState()) }, 'Clear filters')] : null) : null,
      main),
    h('aside.journal-list-side',
      statsCard(onStats),
      promptCard(onNew),
      onThisDayCard(onOpen)));
}

// Journal statistics: streaks, words, tags, moods, writing times and a gratitude jar.

import { h, mount } from '../../core/dom.js';
import { button, card, statTile, emptyState } from '../../core/ui.js';
import { heatmap, barChart, hbars, donut } from '../../core/charts.js';
import { today, addDays, addMonths, startOfMonth, range, formatDay, formatMonth, MONTHS_SHORT } from '../../core/dates.js';
import { MOOD_LEVELS } from '../../data/emotions.js';
import { ALL_PROMPTS, PROMPT_THEMES } from '../../data/prompts.js';
import { allEntries, journalStats, wordsByDay, writingHours, tagCounts, entryWords } from './model.js';

const HEATMAP_DAYS = 26 * 7;

function tiles(s) {
  return h('div.grid.grid-4.keep-2.journal-stat-tiles',
    statTile({ label: 'Entries', value: s.entries, icon: 'book', hint: s.first ? `Since ${formatDay(s.first, { year: true })}` : null }),
    statTile({ label: 'Words written', value: s.totalWords.toLocaleString(), icon: 'edit', hint: `${s.avgWords} per entry · longest ${s.longestEntry}` }),
    statTile({ label: 'Current streak', value: s.currentStreak, unit: s.currentStreak === 1 ? 'day' : 'days', icon: 'flame', tone: s.currentStreak ? 'warning' : null, hint: `Longest ${s.longestStreak} days` }),
    statTile({ label: 'Gratitude notes', value: s.gratitude, icon: 'heart', hint: `${s.days} days journaled` }));
}

function heatmapCard(entries, onOpenDay) {
  const days = range(addDays(today(), -(HEATMAP_DAYS - 1)), today());
  const values = wordsByDay(entries);
  const active = days.filter((d) => values[d]).length;
  return card({ title: 'Writing activity', subtitle: `${active} of the last ${HEATMAP_DAYS} days`, icon: 'calendar', className: 'span-all' },
    heatmap({
      days, values,
      title: 'Words written per day',
      format: (k, v) => `${formatDay(k, { year: true })}: ${v ? `${v} words` : 'no entry'}`,
      onClick: (k) => values[k] && onOpenDay(k),
    }));
}

function monthlyCard(entries) {
  const months = Array.from({ length: 12 }, (_, i) => startOfMonth(addMonths(today(), i - 11)));
  const words = months.map((m) => entries.filter((e) => e.date.slice(0, 7) === m.slice(0, 7)).reduce((a, e) => a + entryWords(e), 0));
  const counts = months.map((m) => entries.filter((e) => e.date.slice(0, 7) === m.slice(0, 7)).length);
  const best = words.indexOf(Math.max(...words));
  return card({ title: 'Words per month', subtitle: words[best] ? `Most words in ${formatMonth(months[best])}` : 'Last 12 months', icon: 'barChart' },
    barChart({
      labels: months.map((m) => MONTHS_SHORT[Number(m.slice(5, 7)) - 1]),
      series: [{ name: 'Words', values: words }],
      height: 180, highlightLast: true, format: (v) => Math.round(v).toLocaleString(),
    }),
    h('p.journal-muted.journal-chart-note', `${counts.reduce((a, b) => a + b, 0)} entries in the last 12 months`));
}

function tagsCard(entries) {
  const tags = tagCounts(entries).slice(0, 10);
  return card({ title: 'Top tags', icon: 'tag' },
    tags.length ? hbars({ items: tags.map((t) => ({ label: `#${t.tag}`, value: t.count })), format: (v) => `${v}×` })
      : h('p.journal-muted', 'Tag your entries to see which topics come up most.'));
}

function moodCard(entries) {
  const withMood = entries.filter((e) => e.mood);
  return card({ title: 'Moods while writing', subtitle: `${withMood.length} of ${entries.length} entries rated`, icon: 'smile' },
    withMood.length
      ? donut({
        items: MOOD_LEVELS.slice().reverse().map((lv) => ({ label: `${lv.emoji} ${lv.label}`, value: withMood.filter((e) => e.mood === lv.score).length, color: lv.color })),
        size: 140, centerLabel: String(withMood.length), centerSub: 'rated',
      })
      : h('p.journal-muted', 'Add an optional mood when writing to see the mix here.'));
}

function hoursCard(entries) {
  const hours = writingHours(entries);
  const blocks = [
    { label: 'Night', hours: [0, 1, 2, 3, 4] },
    { label: 'Morning', hours: [5, 6, 7, 8, 9, 10, 11] },
    { label: 'Afternoon', hours: [12, 13, 14, 15, 16] },
    { label: 'Evening', hours: [17, 18, 19, 20] },
    { label: 'Late', hours: [21, 22, 23] },
  ].map((b) => ({ ...b, value: b.hours.reduce((a, hr) => a + hours[hr], 0) }));
  const top = blocks.slice().sort((a, b) => b.value - a.value)[0];
  return card({ title: 'When you write', subtitle: top && top.value ? `Mostly in the ${top.label.toLowerCase()}` : 'Based on when entries were created', icon: 'clock' },
    barChart({ labels: blocks.map((b) => b.label), series: [{ name: 'Entries', values: blocks.map((b) => b.value), color: 'var(--series-5)' }], height: 160, format: (v) => Math.round(v) }));
}

function themesCard(entries) {
  const byText = new Map(ALL_PROMPTS.map((p) => [p.text, p.theme]));
  const counts = {};
  for (const e of entries) {
    const theme = e.prompt && byText.get(e.prompt);
    if (theme) counts[theme] = (counts[theme] || 0) + 1;
  }
  const items = PROMPT_THEMES.map((t) => ({ label: t.label, value: counts[t.id] || 0 })).filter((i) => i.value).sort((a, b) => b.value - a.value);
  const prompted = entries.filter((e) => e.prompt).length;
  return card({ title: 'Prompt themes', subtitle: `${prompted} prompted entr${prompted === 1 ? 'y' : 'ies'}`, icon: 'sparkles' },
    items.length ? hbars({ items, format: (v) => `${v}×` }) : h('p.journal-muted', 'Use the prompt picker in the editor to explore new themes.'));
}

function gratitudeJar(entries) {
  const notes = entries.flatMap((e) => (e.gratitude || []).filter(Boolean).map((text) => ({ text, date: e.date, id: e.id })));
  const body = h('div.journal-jar');
  const draw = () => {
    const pick = notes.slice().sort(() => Math.random() - 0.5).slice(0, 5);
    mount(body, h('ul.journal-jar-list', pick.map((n) => h('li', h('span', n.text), h('small', formatDay(n.date, { year: true }))))));
  };
  if (notes.length) draw();
  return card({
    title: 'Gratitude jar', subtitle: notes.length ? `${notes.length} things you were grateful for` : null, icon: 'gift', className: 'span-all',
    actions: notes.length > 5 ? button('Shake', { size: 'sm', variant: 'ghost', icon: 'refresh', onClick: draw }) : null,
  }, notes.length ? body : h('p.journal-muted', 'Add gratitude items to your entries and revisit them here on harder days.'));
}

/**
 * statsView({ onOpenDay(dateKey), onBack, onExport })
 */
export function statsView({ onOpenDay, onBack, onExport }) {
  const entries = allEntries();
  const head = h('div.journal-stats-bar',
    button('All entries', { variant: 'ghost', icon: 'chevronLeft', onClick: onBack }),
    h('span.journal-editor-bar-spacer'),
    entries.length ? button('Export all (.md)', { variant: 'secondary', icon: 'download', onClick: onExport }) : null);
  if (!entries.length) {
    return h('div.journal-stats', head, emptyState({ icon: 'barChart', title: 'No statistics yet', text: 'Write a few entries and your writing patterns will appear here.' }));
  }
  return h('div.journal-stats', head,
    tiles(journalStats(entries)),
    h('div.grid.grid-2.journal-stats-grid',
      heatmapCard(entries, onOpenDay),
      monthlyCard(entries),
      tagsCard(entries),
      moodCard(entries),
      hoursCard(entries),
      themesCard(entries),
      gratitudeJar(entries)));
}

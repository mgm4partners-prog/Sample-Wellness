// Mood insights: trends, time-of-day patterns, factor/emotion frequency, weekday averages.

import { h } from '../../core/dom.js';
import { card, statTile, emptyState, segmented } from '../../core/ui.js';
import { lineChart, barChart, hbars, donut } from '../../core/charts.js';
import { range, formatDay, MONTHS_SHORT, fromKey } from '../../core/dates.js';
import { round, movingAverage, correlation, trend } from '../../core/stats.js';
import { MOOD_LEVELS, moodLevel, moodColor, coreOf, EMOTION_WHEEL } from '../../data/emotions.js';
import {
  avgOf, dailySeriesFor, dayPartStats, weekdayStats, frequency, averageByTag,
  loggedDays, extremeDays, previousPeriodDelta,
} from './model.js';

const fmt1 = (v) => (v == null ? '—' : round(v, 1));

function shortLabel(key, spanDays) {
  const d = fromKey(key);
  return spanDays > 120 ? `${MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}` : `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/** Downsample long daily series into weekly means so charts stay readable. */
function bucketSeries(days, seriesList) {
  if (days.length <= 120) return { labels: days, series: seriesList };
  const size = 7;
  const labels = [];
  const out = seriesList.map(() => []);
  for (let i = 0; i < days.length; i += size) {
    labels.push(days[i]);
    seriesList.forEach((values, si) => {
      const chunk = values.slice(i, i + size).filter((v) => v != null);
      out[si].push(chunk.length ? round(chunk.reduce((a, b) => a + b, 0) / chunk.length, 2) : null);
    });
  }
  return { labels, series: out };
}

function summaryTiles(entries, rangeKeys) {
  const avg = avgOf(entries, 'score');
  const days = loggedDays(entries);
  const totalDays = range(rangeKeys.from, rangeKeys.to).length;
  const delta = previousPeriodDelta(rangeKeys);
  const { best } = extremeDays(entries);
  const lv = moodLevel(avg);
  return h('div.grid.grid-4.keep-2.mood-tiles',
    statTile({ label: 'Average mood', value: avg == null ? '—' : `${lv.emoji} ${fmt1(avg)}`, icon: 'smile',
      trend: delta == null || Math.abs(delta) < 0.05 ? null : delta > 0 ? 'up' : 'down',
      hint: delta == null ? 'No earlier data to compare' : `${delta > 0 ? '+' : ''}${delta} vs previous period` }),
    statTile({ label: 'Check-ins', value: entries.length, icon: 'checkCircle', hint: `${round(entries.length / Math.max(1, days.length), 1)} per logged day` }),
    statTile({ label: 'Days logged', value: days.length, unit: `/ ${totalDays}`, icon: 'calendar', hint: `${Math.round((days.length / Math.max(1, totalDays)) * 100)}% of days` }),
    statTile({ label: 'Best day', value: best ? moodLevel(best.avg).emoji + ' ' + fmt1(best.avg) : '—', icon: 'star', hint: best ? formatDay(best.date) : 'Log more check-ins' }));
}

function trendCard(entries, rangeKeys, metric, onMetric) {
  const days = range(rangeKeys.from, rangeKeys.to);
  const fields = metric === 'all' ? ['score', 'energy', 'stress'] : [metric];
  const names = { score: 'Mood', energy: 'Energy', stress: 'Stress' };
  const colors = { score: 'var(--accent)', energy: 'var(--series-2)', stress: 'var(--series-4)' };
  const raw = fields.map((f) => dailySeriesFor(entries, days, f));
  const avgWindow = days.length > 60 ? 14 : 7;
  const smoothed = movingAverage(raw[0], avgWindow).map((v) => (v == null ? null : round(v, 2)));
  const withAvg = metric !== 'all' ? [...raw, smoothed] : raw;
  const { labels, series } = bucketSeries(days, withAvg);
  const seriesDefs = series.map((values, i) => (i < fields.length
    ? { name: names[fields[i]], values, color: colors[fields[i]] }
    : { name: `${avgWindow}-day average`, values, color: 'var(--series-3)' }));
  const direction = trend(raw[0].filter((v) => v != null));
  const directionText = { up: 'trending up', down: 'trending down', flat: 'holding steady' }[direction];

  return card({
    title: 'Trends',
    subtitle: raw[0].some((v) => v != null) ? `${names[fields[0]]} is ${directionText} over this period` : 'Daily averages',
    icon: 'chart',
    className: 'mood-trend-card span-all',
    actions: segmented([
      { value: 'score', label: 'Mood' }, { value: 'energy', label: 'Energy' },
      { value: 'stress', label: 'Stress' }, { value: 'all', label: 'All' },
    ], metric, onMetric, { name: 'mood-trend-metric' }),
  }, lineChart({
    labels: labels.map((k) => shortLabel(k, days.length)),
    series: seriesDefs,
    yMin: 1, yMax: 5, height: 220, area: seriesDefs.length === 1,
    format: (v) => (v == null ? '—' : round(v, 1)),
  }), correlationNote(entries));
}

function correlationNote(entries) {
  const withEnergy = entries.filter((e) => e.energy);
  const withStress = entries.filter((e) => e.stress);
  const notes = [];
  const rEnergy = correlation(withEnergy.map((e) => e.score), withEnergy.map((e) => e.energy));
  const rStress = correlation(withStress.map((e) => e.score), withStress.map((e) => e.stress));
  const describe = (r) => (Math.abs(r) >= 0.6 ? 'strongly' : Math.abs(r) >= 0.3 ? 'moderately' : 'weakly');
  if (rEnergy != null) notes.push(`Mood and energy are ${describe(rEnergy)} ${rEnergy >= 0 ? 'linked' : 'opposed'} (r = ${round(rEnergy, 2)}).`);
  if (rStress != null) notes.push(`Higher stress ${rStress < 0 ? 'tends to come with lower' : 'does not lower'} mood (r = ${round(rStress, 2)}).`);
  return notes.length ? h('ul.mood-insight-notes', notes.map((n) => h('li', n))) : null;
}

function dayPartCard(entries) {
  const parts = dayPartStats(entries);
  const used = parts.filter((p) => p.count);
  const best = used.slice().sort((a, b) => b.avg - a.avg)[0];
  return card({ title: 'Time of day', subtitle: best ? `You tend to feel best in the ${best.label.toLowerCase()}` : 'Average mood by part of day', icon: 'clock' },
    h('div.mood-dayparts', parts.map((p) => {
      const lv = moodLevel(p.avg);
      return h('div', { class: ['mood-daypart', !p.count && 'is-empty'], style: lv ? { '--level-color': lv.color } : null },
        h('span.mood-daypart-emoji', { 'aria-hidden': 'true' }, lv ? lv.emoji : '·'),
        h('strong', p.count ? fmt1(p.avg) : '—'),
        h('span.mood-daypart-label', p.label),
        h('small', `${p.hint} · ${p.count}×`));
    })),
    barChart({
      labels: parts.map((p) => p.label),
      series: [{ name: 'Check-ins', values: parts.map((p) => p.count), color: 'var(--series-2)' }],
      height: 140, format: (v) => Math.round(v),
    }));
}

function weekdayCard(entries, weekStart) {
  const stats = weekdayStats(entries, weekStart);
  const used = stats.filter((s) => s.count);
  const best = used.slice().sort((a, b) => b.avg - a.avg)[0];
  const worst = used.slice().sort((a, b) => a.avg - b.avg)[0];
  return card({ title: 'Weekdays', subtitle: best && worst && best !== worst ? `Best on ${best.label}, lowest on ${worst.label}` : 'Average mood per weekday', icon: 'calendar' },
    h('div.mood-weekdays', stats.map((s) => {
      const lv = moodLevel(s.avg);
      const pct = s.avg ? ((s.avg - 1) / 4) * 100 : 0;
      return h('div.mood-weekday', { title: s.count ? `${s.label}: ${fmt1(s.avg)} from ${s.count} check-ins` : `${s.label}: no data` },
        h('div.mood-weekday-track', h('div.mood-weekday-fill', { style: { height: `${Math.max(4, pct)}%`, background: lv ? lv.color : 'var(--surface-3)' } })),
        h('span.mood-weekday-value', s.count ? fmt1(s.avg) : '—'),
        h('span.mood-weekday-label', s.label));
    })));
}

function distributionCard(entries) {
  return card({ title: 'Mood mix', subtitle: 'Share of each level', icon: 'smile' },
    donut({
      items: MOOD_LEVELS.slice().reverse().map((lv) => ({ label: `${lv.emoji} ${lv.label}`, value: entries.filter((e) => e.score === lv.score).length, color: lv.color })),
      centerLabel: String(entries.length),
      centerSub: 'check-ins',
      size: 150,
    }));
}

function frequencyCard(entries, field, title, iconName) {
  const items = frequency(entries, field, 8);
  const colorFor = field === 'emotions' ? (label) => coreOf(label)?.color : () => null;
  return card({ title, subtitle: items.length ? 'Most frequent' : null, icon: iconName },
    items.length
      ? hbars({ items: items.map((it) => ({ ...it, color: colorFor(it.label) || undefined })), format: (v) => `${v}×` })
      : h('p.mood-muted', field === 'emotions' ? 'Add emotions to your check-ins to see them here.' : 'Tag factors in your check-ins to see them here.'));
}

function factorMoodCard(entries) {
  const overall = avgOf(entries, 'score');
  const items = averageByTag(entries, 'factors', 2);
  return card({
    title: 'Mood by factor',
    subtitle: overall == null ? null : `Average when a factor is present (overall ${fmt1(overall)})`,
    icon: 'filter',
    className: 'mood-factor-mood',
  }, items.length
    ? h('div.stack-sm',
      hbars({ items: items.slice(0, 10).map((it) => ({ label: `${it.label} (${it.count})`, value: it.value, color: moodColor(it.value) })), max: 5, format: fmt1 }),
      lifts(items, overall))
    : h('p.mood-muted', 'Factors need at least two check-ins each before they show up here.'));
}

function lifts(items, overall) {
  if (overall == null || items.length < 2) return null;
  const up = items.filter((i) => i.value - overall >= 0.3).slice(0, 3);
  const down = items.filter((i) => overall - i.value >= 0.3).slice(-3).reverse();
  if (!up.length && !down.length) return null;
  return h('div.mood-lifts',
    up.length ? h('p', h('span.mood-lift-up', '▲ Lifts you: '), up.map((i) => i.label).join(', ')) : null,
    down.length ? h('p', h('span.mood-lift-down', '▼ Weighs on you: '), down.map((i) => i.label).join(', ')) : null);
}

function emotionFamilyCard(entries) {
  const counts = EMOTION_WHEEL.map((core) => ({ label: core.label, color: core.color, value: 0 }));
  for (const e of entries) {
    for (const emo of e.emotions || []) {
      const idx = EMOTION_WHEEL.findIndex((c) => c === coreOf(emo));
      if (idx >= 0) counts[idx].value++;
    }
  }
  const items = counts.filter((c) => c.value).sort((a, b) => b.value - a.value);
  return card({ title: 'Emotion families', subtitle: 'Grouped by the emotion wheel', icon: 'heart' },
    items.length ? donut({ items, size: 150, centerLabel: String(items.reduce((a, b) => a + b.value, 0)), centerSub: 'emotions' })
      : h('p.mood-muted', 'No emotions logged in this period.'));
}

/**
 * insightsView({ entries, rangeKeys, weekStart, state:{metric}, onState })
 */
export function insightsView({ entries, rangeKeys, weekStart = 1, state, onState }) {
  if (!entries.length) {
    return emptyState({ icon: 'chart', title: 'No data for this period', text: 'Insights appear once you have a few check-ins. Try a wider date range.' });
  }
  return h('div.mood-insights',
    summaryTiles(entries, rangeKeys),
    h('div.grid.grid-2.mood-insights-grid',
      trendCard(entries, rangeKeys, state.metric, (metric) => onState({ metric })),
      dayPartCard(entries),
      weekdayCard(entries, weekStart),
      distributionCard(entries),
      emotionFamilyCard(entries),
      frequencyCard(entries, 'emotions', 'Top emotions', 'sparkles'),
      frequencyCard(entries, 'factors', 'Top factors', 'tag'),
      factorMoodCard(entries)));
}

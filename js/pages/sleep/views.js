// Sleep page sections. Each function returns a DOM node built from plain data.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { getSettings } from '../../core/store.js';
import { today, addDays, lastNDays, formatDay, formatTime, formatDuration, relativeDay, timeToMinutes, WEEKDAYS_SHORT, MONTHS_SHORT, fromKey, formatMonth } from '../../core/dates.js';
import { mean, round, movingAverage, correlation, groupBy } from '../../core/stats.js';
import { card, statTile, badge, emptyState, button, iconButton, chip, searchBox, select, segmented } from '../../core/ui.js';
import { ring, barChart, lineChart, hbars } from '../../core/charts.js';
import {
  SLEEP_TAGS, tagLabel, qualityLabel, nightScore, scoreTone, sleepDebt, consistencyScore, consistencyLabel,
  averageTimes, bedtimeScale, tagImpact, weekdayAverages, personalTips, recentNights, nightsByDate, goalMinutes, asleepMinutes,
} from './model.js';

/* ---------------------------------------------------------------- helpers */

const hours = (min) => (min == null ? null : round(min / 60, 2));
const fmtHours = (v) => (v == null ? '—' : `${round(v, 1)}h`);

/** Clock label for a value in hours, wrapping past midnight. */
function clockLabel(v) {
  if (v == null) return '—';
  const mins = Math.round(v * 60);
  const m = ((mins % 1440) + 1440) % 1440;
  const hh = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Short axis label for a day key, depending on how many days are shown. */
function axisLabel(key, count) {
  const d = fromKey(key);
  if (count <= 7) return WEEKDAYS_SHORT[d.getDay()];
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

function signed(min) {
  if (min == null) return '—';
  return `${min >= 0 ? '+' : '−'}${formatDuration(Math.abs(min))}`;
}

function qualityDots(q) {
  return h('span.sleep-qdots', { 'aria-label': `Quality ${q || 0} of 5`, title: qualityLabel(q) },
    [1, 2, 3, 4, 5].map((i) => h('span', { class: ['sleep-qdot', q && i <= q && 'is-on'] })));
}

function tagPills(tags = []) {
  if (!tags.length) return null;
  return h('div.sleep-tags', tags.map((t) => h('span.sleep-tag', tagLabel(t))));
}

/* ---------------------------------------------------------------- overview */

export function lastNightCard(night, { onLog, onEdit }) {
  if (!night) {
    return card({ title: 'Last night', icon: 'moon', className: 'sleep-last' },
      emptyState({ icon: 'moon', title: 'No sleep logged yet', text: 'Log your first night to see your sleep summary, debt and trends.', action: button('Log sleep', { variant: 'primary', icon: 'plus', onClick: onLog }) }));
  }
  const goal = goalMinutes();
  const diff = night.durationMin - goal;
  const score = nightScore(night, goal);
  const isRecent = night.date >= addDays(today(), -1);
  return card({
    title: isRecent ? 'Last night' : 'Most recent night',
    subtitle: `${relativeDay(night.date)} · ${formatDay(night.date)}`,
    icon: 'moon',
    className: 'sleep-last',
    actions: iconButton('edit', 'Edit this night', () => onEdit(night)),
  },
  h('div.sleep-last-body',
    ring({ value: night.durationMin, max: goal, size: 148, stroke: 12, label: formatDuration(night.durationMin), sublabel: `of ${formatDuration(goal)} goal`, color: diff >= 0 ? 'var(--success)' : 'var(--accent)' }),
    h('div.sleep-last-details',
      h('div.sleep-last-headline',
        h('span', { class: `sleep-delta ${diff >= 0 ? 'is-good' : 'is-short'}` }, diff >= 0 ? `${signed(diff)} over goal` : `${formatDuration(-diff)} short of goal`),
        score != null && badge(`Score ${score}`, scoreTone(score))),
      h('dl.kv.sleep-kv',
        h('dt', 'Bedtime'), h('dd', formatTime(night.bedtime)),
        h('dt', 'Woke up'), h('dd', formatTime(night.wakeTime)),
        h('dt', 'Asleep (est.)'), h('dd', formatDuration(asleepMinutes(night))),
        h('dt', 'Quality'), h('dd', qualityDots(night.quality), h('span.sleep-qlabel', qualityLabel(night.quality))),
        h('dt', 'Awakenings'), h('dd', String(night.awakenings ?? 0)),
        h('dt', 'Fell asleep in'), h('dd', night.latencyMin != null ? `${night.latencyMin} min` : '—')),
      tagPills(night.tags),
      night.note && h('p.sleep-note', night.note))));
}

export function statsRow(nights) {
  const week = recentNights(7, today(), nights);
  const prevWeek = recentNights(7, addDays(today(), -7), nights);
  const avg = mean(week.map((n) => n.durationMin));
  const prevAvg = mean(prevWeek.map((n) => n.durationMin));
  const debt = sleepDebt(7, nights);
  const cons = consistencyScore(14, nights);
  const q = mean(week.map((n) => n.quality));
  const avgTrend = avg != null && prevAvg != null ? (avg > prevAvg + 5 ? 'up' : avg < prevAvg - 5 ? 'down' : null) : null;
  return h('div.grid.grid-4.keep-2.sleep-stats',
    statTile({ label: '7-day average', value: avg != null ? formatDuration(avg) : '—', icon: 'clock', trend: avgTrend,
      hint: prevAvg != null && avg != null ? `${signed(avg - prevAvg)} vs prior week` : `${week.length} of 7 nights logged` }),
    statTile({ label: 'Sleep debt (7d)', value: debt.logged ? formatDuration(debt.net) : '—', icon: 'alert', tone: debt.net > 120 ? 'warning' : debt.logged ? 'success' : undefined,
      hint: debt.logged ? `${formatDuration(debt.debt)} short · ${formatDuration(debt.surplus)} extra` : 'Log nights to track debt' }),
    statTile({ label: 'Consistency', value: cons.score ?? '—', unit: cons.score != null ? '/100' : undefined, icon: 'calendar',
      hint: cons.score != null ? `${consistencyLabel(cons.score)} · ±${cons.bedSd}m bed, ±${cons.wakeSd}m wake` : consistencyLabel(null) }),
    statTile({ label: 'Avg quality', value: q != null ? round(q, 1) : '—', unit: q != null ? '/5' : undefined, icon: 'star',
      hint: q != null ? qualityLabel(Math.round(q)) : 'Rate your nights' }));
}

export function weekStrip(nights) {
  const byDate = nightsByDate(nights);
  const goal = goalMinutes();
  return h('ol.sleep-week', { 'aria-label': 'Last 7 nights' }, lastNDays(7).map((key) => {
    const n = byDate[key];
    const pct = n ? Math.min(100, Math.round((n.durationMin / goal) * 100)) : 0;
    return h('li', { class: ['sleep-week-day', n && n.durationMin >= goal && 'is-met', !n && 'is-empty'], title: n ? `${formatDay(key)}: ${formatDuration(n.durationMin)}` : `${formatDay(key)}: not logged` },
      h('span.sleep-week-bar', h('span.sleep-week-fill', { style: { height: `${pct}%` } })),
      h('span.sleep-week-label', WEEKDAYS_SHORT[fromKey(key).getDay()].slice(0, 2)),
      h('span.sleep-week-value', n ? fmtHours(n.durationMin / 60) : '—'));
  }));
}

export function debtCard(nights) {
  const debt = sleepDebt(7, nights);
  const goal = goalMinutes();
  const byDate = nightsByDate(nights);
  const rows = lastNDays(7).map((key) => ({ key, n: byDate[key] }));
  const level = debt.net === 0 ? 'none' : debt.net < 120 ? 'low' : debt.net < 300 ? 'moderate' : 'high';
  const message = {
    none: 'You are on track with your sleep goal this week.',
    low: 'A small shortfall. An earlier night or two will even it out.',
    moderate: 'A noticeable shortfall. Consider a few earlier bedtimes this week.',
    high: 'A large shortfall. Prioritise rest; avoid trying to repay it all in one long lie-in.',
  }[level];
  return card({ title: 'Sleep debt', subtitle: `Last 7 days vs ${formatDuration(goal)} goal`, icon: 'alert', className: 'sleep-debt' },
    weekStrip(nights),
    h('div', { class: `callout sleep-debt-callout ${level === 'none' ? 'is-success' : level === 'high' ? 'is-warning' : ''}` },
      icon(level === 'none' ? 'checkCircle' : 'info', { size: 18 }),
      h('div', h('strong', debt.logged ? `${formatDuration(debt.net)} net debt` : 'No nights logged this week'), h('div', debt.logged ? message : 'Log your sleep to calculate debt.'))),
    debt.logged < 7 && debt.logged > 0 && h('p.sleep-muted', `${7 - debt.logged} night${7 - debt.logged === 1 ? '' : 's'} not logged are not counted.`),
    h('ul.sleep-debt-list', rows.filter((r) => r.n).map((r) => {
      const delta = r.n.durationMin - goal;
      return h('li', h('span', formatDay(r.key)), h('span', { class: delta >= 0 ? 'is-good' : 'is-short' }, signed(delta)));
    })));
}

export function tipsCard(nights) {
  return card({ title: 'Tips for better sleep', subtitle: 'Based on your recent nights', icon: 'sparkles', className: 'sleep-tips' },
    h('ul.sleep-tip-list', personalTips(nights).map((t) => h('li.sleep-tip',
      h('span.sleep-tip-icon', icon(t.icon, { size: 18 })),
      h('div', h('strong', t.title), h('p', t.text))))),
    h('p.sleep-disclaimer', 'General wellness information, not medical advice. Talk to a professional about persistent sleep problems.'));
}

/* ---------------------------------------------------------------- trends */

export function rangeControl(value, onChange) {
  return segmented([{ value: 7, label: '7d' }, { value: 14, label: '14d' }, { value: 30, label: '30d' }, { value: 90, label: '90d' }], value, (v) => onChange(Number(v)), { name: 'sleep-range' });
}

export function durationChartCard(nights, days) {
  const keys = lastNDays(days);
  const byDate = nightsByDate(nights);
  const goalH = (Number(getSettings().sleepGoalHours) || 8);
  const values = keys.map((k) => hours(byDate[k]?.durationMin));
  const logged = values.filter((v) => v != null);
  const met = logged.filter((v) => v >= goalH).length;
  return card({ title: 'Sleep duration', subtitle: logged.length ? `Goal met on ${met} of ${logged.length} logged nights` : 'No nights in this range', icon: 'barChart' },
    barChart({ labels: keys.map((k) => axisLabel(k, days)), series: [{ name: 'Hours', values, color: 'var(--series-5)' }], goal: goalH, format: fmtHours, height: 220, highlightLast: true }),
    h('div.sleep-chart-legend', h('span.sleep-legend-goal'), `Goal ${goalH}h`));
}

export function timesChartCard(nights, days) {
  const keys = lastNDays(days);
  const byDate = nightsByDate(nights);
  const bed = keys.map((k) => (byDate[k]?.bedtime ? bedtimeScale(byDate[k].bedtime) / 60 : null));
  const wake = keys.map((k) => (byDate[k]?.wakeTime ? timeToMinutes(byDate[k].wakeTime) / 60 : null));
  const avg = averageTimes(recentNights(days, today(), nights));
  const labels = keys.map((k) => axisLabel(k, days));
  const hasData = bed.some((v) => v != null);
  return card({ title: 'Bedtime & wake time', subtitle: hasData ? `Average ${formatTime(avg.bedtime)} → ${formatTime(avg.wakeTime)}` : 'No nights in this range', icon: 'clock' },
    hasData
      ? h('div.grid.grid-2.sleep-times',
        lineChart({ labels, series: [{ name: 'Bedtime', values: bed, color: 'var(--series-5)' }], format: clockLabel, height: 180, area: false }),
        lineChart({ labels, series: [{ name: 'Wake time', values: wake, color: 'var(--series-3)' }], format: clockLabel, height: 180, area: false }))
      : h('p.sleep-muted', 'Bed and wake times will appear here once you log nights.'),
    hasData && h('div.sleep-chart-legend', h('span.sleep-legend-swatch', { style: { background: 'var(--series-5)' } }), 'Bedtime', h('span.sleep-legend-swatch', { style: { background: 'var(--series-3)' } }), 'Wake time'));
}

export function qualityChartCard(nights, days) {
  const keys = lastNDays(days);
  const byDate = nightsByDate(nights);
  const q = keys.map((k) => byDate[k]?.quality ?? null);
  const avg = movingAverage(q, 7).map((v, i) => (q.slice(0, i + 1).some((x) => x != null) ? v : null));
  const scores = keys.map((k) => nightScore(byDate[k]));
  const hasData = q.some((v) => v != null);
  return card({ title: 'Quality trend', subtitle: hasData ? `Average ${round(mean(q), 1)} / 5` : 'No rated nights in this range', icon: 'star' },
    hasData
      ? lineChart({ labels: keys.map((k) => axisLabel(k, days)), series: [{ name: 'Quality', values: q, color: 'var(--series-4)' }, { name: '7-night average', values: avg, color: 'var(--series-2)' }], yMin: 0, yMax: 5, height: 200, format: (v) => (v == null ? '—' : round(v, 1)) })
      : h('p.sleep-muted', 'Rate your nights to see how quality changes over time.'),
    scores.some((v) => v != null) && h('div.sleep-score-section',
      h('h4.sleep-subhead', 'Sleep score'),
      lineChart({ labels: keys.map((k) => axisLabel(k, days)), series: [{ name: 'Score', values: scores, color: 'var(--accent)' }], yMin: 0, yMax: 100, height: 150, format: (v) => (v == null ? '—' : Math.round(v)) }),
      h('p.sleep-muted', 'Score combines duration vs goal (50), quality (30), awakenings (10) and time to fall asleep (10).')));
}

export function weekdayCard(nights) {
  const rows = weekdayAverages(nights);
  const order = [1, 2, 3, 4, 5, 6, 0];
  const items = order.map((wd) => rows[wd]).filter((r) => r.count).map((r) => ({ label: WEEKDAYS_SHORT[r.weekday], value: r.duration / 60 }));
  return card({ title: 'By weekday', subtitle: 'Average duration by wake day', icon: 'calendar' },
    items.length ? hbars({ items, format: fmtHours, max: Math.max(goalMinutes() / 60, ...items.map((i) => i.value)) }) : h('p.sleep-muted', 'Not enough data yet.'));
}

/* ---------------------------------------------------------------- insights */

export function tagImpactCard(nights) {
  const rows = tagImpact(nights);
  const body = rows.length
    ? h('div.sleep-table-wrap',
      h('table.sleep-table',
        h('caption.visually-hidden', 'Average quality and duration with and without each tag'),
        h('thead', h('tr', h('th', { scope: 'col' }, 'Tag'), h('th', { scope: 'col' }, 'Nights'), h('th', { scope: 'col' }, 'Quality with'), h('th', { scope: 'col' }, 'Without'), h('th', { scope: 'col' }, 'Impact'), h('th', { scope: 'col' }, 'Duration'))),
        h('tbody', rows.map((r) => h('tr',
          h('th', { scope: 'row' }, r.label),
          h('td', String(r.countWith)),
          h('td', r.qualityWith != null ? round(r.qualityWith, 1) : '—'),
          h('td', r.qualityWithout != null ? round(r.qualityWithout, 1) : '—'),
          h('td', impactBadge(r.qualityDiff)),
          h('td', r.durationDiff != null ? signed(Math.round(r.durationDiff)) : '—'))))))
    : emptyState({ icon: 'tag', title: 'No tags yet', text: 'Tag your nights (caffeine, exercise, screen time…) to see what helps or hurts your sleep.' });
  return card({ title: 'Tag impact', subtitle: 'Average quality with vs without each tag', icon: 'tag', className: 'sleep-impact' },
    body,
    rows.length > 0 && h('p.sleep-muted', 'Impact needs at least two nights with and without a tag. Correlation is not causation, but patterns are worth exploring.'));
}

function impactBadge(diff) {
  if (diff == null) return h('span.sleep-muted', 'Need more data');
  const r = round(diff, 1);
  if (Math.abs(r) < 0.2) return badge('No clear effect', 'neutral');
  return badge(`${r > 0 ? '+' : ''}${r} quality`, r > 0 ? 'success' : 'danger');
}

export function patternsCard(nights) {
  const recent = recentNights(30, today(), nights);
  if (recent.length < 2) {
    return card({ title: 'Patterns', subtitle: 'Last 30 days', icon: 'chart' }, h('p.sleep-muted', 'Log a few more nights to see your patterns.'));
  }
  const avg = averageTimes(recent);
  const scored = recent.map((n) => ({ n, score: nightScore(n) })).filter((x) => x.score != null).sort((a, b) => b.score - a.score);
  const best = scored[0];
  const worst = scored[scored.length - 1];
  const corrDur = correlation(recent.map((n) => n.durationMin), recent.map((n) => n.quality));
  const corrLat = correlation(recent.map((n) => n.latencyMin), recent.map((n) => n.quality));
  const describe = (r) => (r == null ? 'Not enough data' : Math.abs(r) < 0.2 ? 'Little relationship' : r > 0 ? (r > 0.5 ? 'Strong positive link' : 'Positive link') : (r < -0.5 ? 'Strong negative link' : 'Negative link'));
  return card({ title: 'Patterns', subtitle: `Last 30 days · ${recent.length} nights`, icon: 'chart' },
    h('dl.kv.sleep-kv',
      h('dt', 'Typical bedtime'), h('dd', formatTime(avg.bedtime)),
      h('dt', 'Typical wake time'), h('dd', formatTime(avg.wakeTime)),
      h('dt', 'Avg time to fall asleep'), h('dd', `${Math.round(mean(recent.map((n) => n.latencyMin)) ?? 0)} min`),
      h('dt', 'Avg awakenings'), h('dd', String(round(mean(recent.map((n) => n.awakenings)) ?? 0, 1))),
      h('dt', 'Longer sleep ↔ quality'), h('dd', describe(corrDur)),
      h('dt', 'Slow to sleep ↔ quality'), h('dd', describe(corrLat))),
    best && h('div.sleep-extremes',
      h('div.sleep-extreme.is-best', h('small', 'Best night'), h('strong', formatDay(best.n.date)), h('span', `${formatDuration(best.n.durationMin)} · score ${best.score}`)),
      worst && worst !== best && h('div.sleep-extreme.is-worst', h('small', 'Toughest night'), h('strong', formatDay(worst.n.date)), h('span', `${formatDuration(worst.n.durationMin)} · score ${worst.score}`))));
}

export function consistencyCard(nights) {
  const c7 = consistencyScore(7, nights);
  const c14 = consistencyScore(14, nights);
  const c30 = consistencyScore(30, nights);
  const tile = (label, c) => h('div.sleep-cons-tile',
    h('small', label),
    h('strong', c.score ?? '—'),
    h('span', consistencyLabel(c.score)));
  return card({ title: 'Schedule consistency', subtitle: 'How much your bed and wake times vary', icon: 'refresh' },
    h('div.sleep-cons-grid', tile('7 days', c7), tile('14 days', c14), tile('30 days', c30)),
    h('p.sleep-muted', 'Score is 100 when you go to bed and wake at the same time every day, and drops as the typical spread approaches 90 minutes.'));
}

/* ---------------------------------------------------------------- history */

/** Filterable history of nights. `filters` = { tag, minQuality, query, limit }. */
export function historyCard(nights, filters, { onFilter, onEdit, onDelete, onLog }) {
  const q = (filters.query || '').toLowerCase();
  const filtered = nights.filter((n) =>
    (!filters.tag || (n.tags || []).includes(filters.tag)) &&
    (!filters.minQuality || (n.quality || 0) >= filters.minQuality) &&
    (!q || (n.note || '').toLowerCase().includes(q) || formatDay(n.date).toLowerCase().includes(q)));
  const shown = filtered.slice(0, filters.limit);
  const groups = groupBy(shown, (n) => n.date.slice(0, 7));

  const controls = h('div.sleep-history-controls',
    searchBox((v) => onFilter({ query: v }), { placeholder: 'Search notes or dates…', value: filters.query }),
    h('label.sleep-inline-field', h('span', 'Min quality'),
      select('minQuality', [{ value: 0, label: 'Any' }, ...[1, 2, 3, 4, 5].map((i) => ({ value: i, label: `${i}+` }))], filters.minQuality || 0,
        { onChange: (e) => onFilter({ minQuality: Number(e.target.value) }) })),
    h('div.pill-row.sleep-tag-filter', { role: 'group', 'aria-label': 'Filter by tag' },
      chip('All tags', { active: !filters.tag, onClick: () => onFilter({ tag: null }) }),
      SLEEP_TAGS.map((t) => chip(t.label, { active: filters.tag === t.value, onClick: () => onFilter({ tag: filters.tag === t.value ? null : t.value }) }))));

  let list;
  if (!nights.length) {
    list = emptyState({ icon: 'bed', title: 'No nights yet', text: 'Your sleep history will appear here.', action: button('Log sleep', { variant: 'primary', icon: 'plus', onClick: onLog }) });
  } else if (!filtered.length) {
    list = emptyState({ icon: 'filter', title: 'No matching nights', text: 'Try clearing a filter.', action: button('Clear filters', { variant: 'ghost', onClick: () => onFilter({ tag: null, minQuality: 0, query: '' }) }) });
  } else {
    list = h('div.sleep-history', Object.keys(groups).sort().reverse().map((month) => h('section.sleep-month',
      h('h4.sleep-month-title', formatMonth(`${month}-01`), h('small', `${groups[month].length} night${groups[month].length === 1 ? '' : 's'}`)),
      h('ul.sleep-night-list', groups[month].map((n) => nightRow(n, { onEdit, onDelete }))))));
  }

  return card({ title: 'History', subtitle: `${filtered.length} of ${nights.length} nights`, icon: 'list', className: 'sleep-history-card' },
    controls,
    list,
    filtered.length > shown.length && h('div.sleep-more', button(`Show more (${filtered.length - shown.length} left)`, { variant: 'ghost', onClick: () => onFilter({ limit: filters.limit + 30 }) })));
}

function nightRow(n, { onEdit, onDelete }) {
  const score = nightScore(n);
  return h('li.sleep-night',
    h('button.sleep-night-main', { type: 'button', onclick: () => onEdit(n), 'aria-label': `Edit night of ${formatDay(n.date)}` },
      h('div.sleep-night-date', h('strong', fromKey(n.date).getDate()), h('small', WEEKDAYS_SHORT[fromKey(n.date).getDay()])),
      h('div.sleep-night-info',
        h('div.sleep-night-top', h('strong', formatDuration(n.durationMin)), h('span.sleep-night-times', `${formatTime(n.bedtime)} → ${formatTime(n.wakeTime)}`)),
        h('div.sleep-night-meta', qualityDots(n.quality), n.awakenings ? h('span', `${n.awakenings} awakening${n.awakenings === 1 ? '' : 's'}`) : null,
          (n.tags || []).length ? h('span', (n.tags || []).map(tagLabel).join(', ')) : null),
        n.note && h('p.sleep-night-note', n.note)),
      score != null && h('span', { class: `sleep-score-pill tone-${scoreTone(score)}`, title: 'Sleep score' }, score)),
    iconButton('trash', `Delete night of ${formatDay(n.date)}`, () => onDelete(n), { className: 'sleep-night-delete' }));
}

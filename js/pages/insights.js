// Insights page: trends, correlations, weekday patterns, weekly tables and a
// printable report, all computed locally from the user's own records.

import { h, mount } from '../core/dom.js';
import { subscribe, getSettings } from '../core/store.js';
import { today, formatDay, fromKey, MONTHS_SHORT, startOfWeek, weekday, WEEKDAYS_SHORT } from '../core/dates.js';
import { icon } from '../core/icons.js';
import {
  pageHeader, card, segmented, tabs, statTile, emptyState, button, badge, chip, select, field, downloadFile,
} from '../core/ui.js';
import { lineChart, barChart, heatmap, hbars } from '../core/charts.js';
import { mean, sum, round, trend, movingAverage } from '../core/stats.js';
import {
  buildDataset, METRICS, METRIC_BY_ID, metricSeries, metricGoal, metricUnit, periodDays, hasAnyData,
  TRACKERS, trackerCount, trackersLogged,
} from './insights/metrics.js';
import {
  summarize, changeBetween, isImprovement, weekdayStats, bestWorstWeekday, weeklyRows, generateInsights, habitRates,
} from './insights/findings.js';
import {
  SUGGESTED_PAIRS, analyzePair, rankSuggested, scatterPlot, correlationMeter, strengthLevel, MIN_PAIRS,
} from './insights/correlations.js';
import { renderReport } from './insights/report.js';

const PERIODS = [
  { value: 7, label: '7 days', noun: '7 days' },
  { value: 30, label: '30 days', noun: '30 days' },
  { value: 90, label: '90 days', noun: '90 days' },
  { value: 365, label: '1 year', noun: 'year' },
];

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'sparkles' },
  { id: 'trends', label: 'Trends', icon: 'chart' },
  { id: 'correlations', label: 'Connections', icon: 'activity' },
  { id: 'patterns', label: 'Patterns', icon: 'calendar' },
  { id: 'weekly', label: 'Weekly', icon: 'list' },
  { id: 'report', label: 'Report', icon: 'book' },
];

const GROUPS = [
  { id: 'all', label: 'All', metrics: null },
  { id: 'mind', label: 'Mind', metrics: ['mood', 'energy', 'stress', 'mindful', 'focus'] },
  { id: 'rest', label: 'Sleep', metrics: ['sleep', 'sleepQuality'] },
  { id: 'nutrition', label: 'Nutrition', metrics: ['water', 'coffee', 'calories', 'protein'] },
  { id: 'activity', label: 'Activity', metrics: ['workouts', 'workoutMin', 'steps', 'weight'] },
  { id: 'routine', label: 'Routine', metrics: ['habits', 'meds'] },
];

const BAR_METRICS = new Set(['water', 'coffee', 'calories', 'protein', 'workouts', 'workoutMin', 'mindful', 'focus', 'steps']);
const KPI_METRICS = ['mood', 'sleep', 'water', 'habits', 'workouts', 'mindful'];
const DEFAULT_WEEKLY_COLUMNS = ['habits', 'mood', 'sleep', 'water', 'calories', 'workouts', 'mindful', 'focus'];

/* ---------------------------------------------------------------- Helpers */

function periodNoun(period) {
  return (PERIODS.find((p) => p.value === period) || PERIODS[1]).noun;
}

function shortLabel(key, period) {
  const d = fromKey(key);
  if (period <= 7) return WEEKDAYS_SHORT[d.getDay()];
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

/** Collapse daily values into weekly points for long periods. */
function bucketWeekly(days, values, metric, weekStart) {
  const labels = [];
  const out = [];
  let currentKey = null;
  let bucket = [];
  const flush = () => {
    if (currentKey == null) return;
    const vals = bucket.filter((v) => v != null);
    labels.push(currentKey);
    out.push(!vals.length ? null : metric.weekly === 'total' ? sum(vals) : mean(vals));
  };
  days.forEach((d, i) => {
    const k = startOfWeek(d, weekStart);
    if (k !== currentKey) { flush(); currentKey = k; bucket = []; }
    bucket.push(values[i]);
  });
  flush();
  return { keys: labels, values: out };
}

function axisFormat(metric) {
  return (v) => (v == null ? '—' : Math.abs(v) >= 1000 ? `${round(v / 1000, 1)}k` : String(round(v, metric.scale ? 1 : 0)));
}

function trendBadge(metric, values) {
  const present = values.filter((v) => v != null);
  if (present.length < 4) return null;
  const dir = trend(values, 0.005);
  if (dir === 'flat') return badge('Steady', 'neutral');
  const good = metric.higherIsBetter == null ? null : (dir === 'up') === metric.higherIsBetter;
  return badge(dir === 'up' ? 'Trending up' : 'Trending down', good == null ? 'info' : good ? 'success' : 'warning');
}

function linkTo(path, label) {
  return h('a', { class: 'btn btn-soft btn-sm', href: `#${path}` }, h('span', label), icon('arrowRight', { size: 14 }));
}

function updateUrl(state) {
  const params = new URLSearchParams({ period: String(state.period), tab: state.tab });
  history.replaceState(null, '', `#/insights?${params}`);
}

/* ---------------------------------------------------------------- Overview */

function kpiTiles(state) {
  const { ds, days, prev } = state;
  return h('div.grid.grid-auto.ins-kpis', KPI_METRICS.map((id) => {
    const m = METRIC_BY_ID[id];
    const a = summarize(ds, m, days);
    const b = summarize(ds, m, prev);
    const perWeek = m.weekly === 'total';
    const cur = perWeek ? (a.count ? (a.total / days.length) * 7 : null) : a.mean;
    const before = perWeek ? (b.count ? (b.total / prev.length) * 7 : null) : b.mean;
    const delta = changeBetween(cur, before);
    const good = isImprovement(m, delta);
    return statTile({
      label: perWeek ? `${m.label} / week` : `Avg ${m.label.toLowerCase()}`,
      value: cur == null ? '—' : m.format(cur),
      icon: m.icon,
      tone: good == null ? undefined : good ? 'success' : 'warning',
      trend: delta == null || Math.abs(delta) < 0.02 ? undefined : delta > 0 ? 'up' : 'down',
      hint: delta == null ? (a.count ? `${a.count} day${a.count === 1 ? '' : 's'} logged` : 'No data yet') : `${delta > 0 ? '+' : '−'}${Math.round(Math.abs(delta) * 100)}% vs previous ${periodNoun(state.period)}`,
      onClick: () => { state.tab = 'trends'; state.focusMetric = id; state.render(); },
    });
  }));
}

function insightCard(c, navigate) {
  return h('article', { class: `ins-insight tone-${c.tone}` },
    h('span.ins-insight-icon', icon(c.icon, { size: 20 })),
    h('div.ins-insight-body',
      h('h4', c.title),
      h('p', c.text),
      c.href && h('button.ins-insight-link', { type: 'button', onclick: () => navigate(c.href) }, 'Open', icon('arrowRight', { size: 14 }))));
}

function renderOverview(state) {
  const { ds, days, prev, settings } = state;
  const cards = generateInsights(ds, days, prev, settings, periodNoun(state.period));
  const values = Object.fromEntries(days.map((d) => [d, trackersLogged(ds, d)]));
  return h('div.stack-lg',
    kpiTiles(state),
    card({ title: 'What stands out', subtitle: `Automatically generated from the last ${periodNoun(state.period)}`, icon: 'sparkles' },
      cards.length
        ? h('div.ins-insights', cards.map((c) => insightCard(c, state.navigate)))
        : h('p.ins-faint', 'Keep logging for a few more days and observations will appear here.')),
    card({ title: 'Activity', subtitle: 'How many trackers you used each day. Select a day to open it on Today.', icon: 'grid' },
      heatmap({ days, values, max: TRACKERS.length, title: null, onClick: (k) => state.navigate(`/?date=${k}`), format: (k, v) => `${formatDay(k)}: ${v || 0} tracker${v === 1 ? '' : 's'}` })));
}

/* ---------------------------------------------------------------- Trends */

function trendChart(state, m, values) {
  const { days, settings, period } = state;
  const goal = metricGoal(m, settings);
  const ws = settings.weekStart ?? 1;
  const weekly = period > 90;
  let keys = days;
  let series = values;
  if (weekly) {
    const b = bucketWeekly(days, values, m, ws);
    keys = b.keys;
    series = b.values;
  }
  const labels = keys.map((k) => shortLabel(k, period));
  const fmt = axisFormat(m);
  const showGoal = goal != null && !(weekly && m.weekly === 'total');
  const scale = m.scale ? { yMin: m.scale[0], yMax: m.scale[1] } : {};
  if (BAR_METRICS.has(m.id)) {
    return barChart({ labels, series: [{ name: m.label, values: series.map((v) => v ?? 0), color: m.color }], height: 180, goal: showGoal ? goal : undefined, format: fmt, highlightLast: true });
  }
  const lines = [{ name: m.label, values: series, color: m.color }];
  if (!weekly && period >= 30 && series.filter((v) => v != null).length >= 7) {
    lines.push({ name: '7-day average', values: movingAverage(series, 7).map((v, i) => (series.slice(0, i + 1).some((x) => x != null) ? v : null)), color: 'var(--text-faint)' });
  }
  return lineChart({ labels, series: lines, height: 180, goal: showGoal ? goal : undefined, format: fmt, area: lines.length === 1, ...scale });
}

function trendCard(state, m) {
  const { ds, days, prev } = state;
  const a = summarize(ds, m, days);
  const b = summarize(ds, m, prev);
  const delta = changeBetween(a.mean, b.mean);
  const good = isImprovement(m, delta);
  const headline = m.weekly === 'total' ? `${m.format(a.total)} total` : `${m.format(a.mean)} avg`;
  return h('section', { class: ['card', 'ins-trend-card', state.focusMetric === m.id && 'is-focused'], id: `ins-trend-${m.id}`, tabindex: '-1' },
    h('header.ins-trend-head',
      h('span.ins-trend-icon', { style: { color: m.color } }, icon(m.icon, { size: 18 })),
      h('div.ins-trend-title', h('h3', m.label), h('p', headline)),
      trendBadge(m, a.values)),
    h('div.ins-trend-chart', trendChart(state, m, a.values)),
    h('dl.ins-trend-stats',
      h('div', h('dt', 'Logged'), h('dd', `${a.count}/${days.length}`)),
      h('div', h('dt', 'Low'), h('dd', m.format(a.min))),
      h('div', h('dt', 'High'), h('dd', m.format(a.max))),
      h('div', h('dt', 'vs before'), h('dd', { class: good == null ? '' : good ? 'is-good' : 'is-bad' },
        delta == null ? '—' : `${delta > 0 ? '+' : '−'}${Math.round(Math.abs(delta) * 100)}%`))));
}

function renderTrends(state) {
  const { ds, days } = state;
  const group = GROUPS.find((g) => g.id === state.group) || GROUPS[0];
  const pool = group.metrics ? group.metrics.map((id) => METRIC_BY_ID[id]) : METRICS;
  const withData = pool.filter((m) => metricSeries(ds, m, days).some((v) => v != null));
  const without = pool.filter((m) => !withData.includes(m));
  const filters = h('div.ins-chip-row', { role: 'group', 'aria-label': 'Filter areas' },
    GROUPS.map((g) => chip(g.label, { active: g.id === group.id, onClick: () => { state.group = g.id; state.focusMetric = null; state.render(); } })));
  const missing = without.length > 0 && h('div.callout.ins-missing',
    icon('info', { size: 18 }),
    h('div',
      h('strong', 'No data yet for: '),
      without.map((m, i) => [i ? ', ' : '', h('a', { href: `#${m.page}` }, m.label)])));
  return h('div.stack-lg',
    filters,
    withData.length
      ? h('div.ins-trend-grid', withData.map((m) => trendCard(state, m)))
      : h('div.card', emptyState({ icon: 'chart', title: 'Nothing to chart yet', text: `There are no entries for this area in the last ${periodNoun(state.period)}.` })),
    missing,
    state.period > 90 && h('p.ins-faint', 'Long periods are grouped by week to keep charts readable.'));
}

/* ---------------------------------------------------------------- Correlations */

function metricOptions() {
  return METRICS.map((m) => ({ value: m.id, label: m.label }));
}

function correlationResult(state, result) {
  const level = strengthLevel(result.r);
  return h('div.ins-corr-result',
    h('div.ins-corr-summary',
      h('div.ins-corr-r',
        h('span', result.r == null || result.n < MIN_PAIRS ? '—' : round(result.r, 2)),
        h('small', result.n < MIN_PAIRS ? 'not enough data' : ['no link', 'weak', 'moderate', 'strong'][level])),
      correlationMeter(result.n >= MIN_PAIRS ? result.r : null),
      h('p.ins-corr-text', result.text),
      h('p.ins-faint', 'A correlation shows that two things tend to happen together. It does not prove that one causes the other.')),
    result.points.length >= 2
      ? h('div.ins-corr-plot', scatterPlot(result.points, { mx: result.mx, my: result.my }))
      : h('div.ins-corr-plot.ins-corr-empty', emptyState({ icon: 'activity', title: 'No overlapping days', text: `Log ${result.mx.label.toLowerCase()} and ${result.my.label.toLowerCase()} on the same days to compare them.` })));
}

function correlationFinder(state) {
  const { ds, days } = state;
  const corr = state.corr;
  const result = analyzePair(ds, days, corr);
  const onPick = (key) => (e) => { state.corr = { ...state.corr, [key]: e.target.value }; state.render(); };
  const swap = button('', {
    variant: 'ghost', icon: 'refresh', attrs: { 'aria-label': 'Swap the two areas' },
    onClick: () => { state.corr = { ...corr, x: corr.y, y: corr.x }; state.render(); },
  });
  return card({ title: 'Correlation finder', subtitle: 'Pick any two areas to see whether they move together.', icon: 'filter' },
    h('div.ins-corr-controls',
      field('When this changes…', select('x', metricOptions(), corr.x, { onChange: onPick('x') })),
      swap,
      field('…does this follow?', select('y', metricOptions(), corr.y, { onChange: onPick('y') })),
      h('div.field',
        h('span.field-label', 'Timing'),
        segmented([{ value: 0, label: 'Same day' }, { value: 1, label: 'Next day' }], corr.lag, (v) => { state.corr = { ...state.corr, lag: Number(v) }; state.render(); }, { name: 'ins-lag' }))),
    corr.x === corr.y && corr.lag === 0
      ? h('p.callout.is-warning', icon('alert', { size: 18 }), 'Choose two different areas, or compare an area with itself on the next day.')
      : correlationResult(state, result));
}

function suggestedList(state) {
  const ranked = rankSuggested(state.ds, state.days);
  return card({ title: 'Common questions', subtitle: 'Ranked by how strongly they show up in your data', icon: 'help' },
    h('ul.ins-pair-list', ranked.map((c) => {
      const enough = c.n >= MIN_PAIRS && c.r != null;
      return h('li',
        h('button', {
          type: 'button',
          class: ['ins-pair', !enough && 'is-muted', state.corr.x === c.pair.x && state.corr.y === c.pair.y && state.corr.lag === c.pair.lag && 'is-active'],
          onclick: () => { state.corr = { x: c.pair.x, y: c.pair.y, lag: c.pair.lag }; state.render(); state.root.querySelector('.ins-corr-controls')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
        },
        h('span.ins-pair-q', c.pair.question),
        h('span.ins-pair-meta',
          h('small', enough ? `r = ${round(c.r, 2)} · ${c.n} days` : `${c.n} of ${MIN_PAIRS} days needed`),
          h('span', { class: `ins-strength level-${enough ? strengthLevel(c.r) : 0}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i')))));
    })));
}

function renderCorrelations(state) {
  return h('div.ins-corr-layout', correlationFinder(state), suggestedList(state));
}

/* ---------------------------------------------------------------- Patterns */

function weekdayCard(state) {
  const { ds, days, settings } = state;
  const m = METRIC_BY_ID[state.patternMetric] || METRIC_BY_ID.mood;
  const stats = weekdayStats(ds, m, days, settings.weekStart ?? 1);
  const bw = bestWorstWeekday(stats, m);
  const picker = select('patternMetric', metricOptions(), m.id, { onChange: (e) => { state.patternMetric = e.target.value; state.render(); }, className: 'ins-select-sm' });
  picker.setAttribute('aria-label', 'Area to compare by weekday');
  return card({ title: 'Best and worst weekdays', subtitle: 'Average per day of the week', icon: 'calendar', actions: picker },
    bw
      ? h('div.stack',
        barChart({ labels: stats.map((s) => s.label), series: [{ name: m.label, values: stats.map((s) => (s.mean == null ? 0 : round(s.mean, 2))), color: m.color }], height: 180, format: axisFormat(m), yMax: m.scale ? m.scale[1] : undefined }),
        h('div.ins-bw',
          h('div.ins-bw-item.is-best', icon('trophy', { size: 18 }), h('div', h('small', 'Best'), h('strong', bw.best.long), h('span', m.format(bw.best.mean)))),
          h('div.ins-bw-item.is-worst', icon('alert', { size: 18 }), h('div', h('small', 'Hardest'), h('strong', bw.worst.long), h('span', m.format(bw.worst.mean))))),
        h('p.ins-faint', `Based on ${sum(stats.map((s) => s.count))} logged days. ${state.period <= 7 ? 'Choose a longer period for more reliable weekday patterns.' : ''}`))
      : emptyState({ icon: 'calendar', title: 'Not enough data', text: `Log ${m.label.toLowerCase()} on at least two different weekdays.` }));
}

function trackerMatrix(state) {
  const { ds } = state;
  const days = state.days.slice(-Math.min(state.days.length, 28));
  const rows = TRACKERS.map((t) => ({ t, counts: days.map((d) => trackerCount(ds, t, d)) })).filter((r) => r.counts.some(Boolean));
  if (!rows.length) return emptyState({ icon: 'grid', title: 'No activity yet', text: 'Your logs from every tracker will line up here.' });
  return h('div.ins-matrix-scroll',
    h('table.ins-matrix',
      h('caption.visually-hidden', 'Entries per tracker per day'),
      h('thead', h('tr', h('th', { scope: 'col' }, h('span.visually-hidden', 'Tracker')),
        days.map((d) => h('th', { scope: 'col', title: formatDay(d) }, h('span', WEEKDAYS_SHORT[weekday(d)][0]), h('small', Number(d.slice(8))))))),
      h('tbody', rows.map(({ t, counts }) => h('tr',
        h('th', { scope: 'row' }, h('a', { href: `#${t.page}` }, icon(t.icon, { size: 14 }), h('span', t.label))),
        counts.map((c, i) => h('td', { class: `heat-${c ? Math.min(4, c) : 0}`, title: `${t.label}, ${formatDay(days[i])}: ${c} entr${c === 1 ? 'y' : 'ies'}` },
          h('span.visually-hidden', String(c)))))))));
}

function coverageCard(state) {
  const { ds, days } = state;
  const items = TRACKERS.map((t) => ({ label: t.label, value: days.filter((d) => trackerCount(ds, t, d) > 0).length })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  return card({ title: 'Tracker coverage', subtitle: `Days with at least one entry, out of ${days.length}`, icon: 'checkCircle' },
    items.length ? hbars({ items, max: days.length, format: (v) => `${v}d` }) : h('p.ins-faint', 'No entries in this period.'));
}

function habitBreakdown(state) {
  const rates = habitRates(state.ds, state.days).sort((a, b) => b.rate - a.rate);
  if (!rates.length) return null;
  return card({ title: 'Habit consistency', subtitle: 'Completion on scheduled days', icon: 'habits' },
    hbars({ items: rates.map((r) => ({ label: r.habit.name, value: Math.round(r.rate * 100), color: r.habit.color })), max: 100, format: (v) => `${v}%` }));
}

function renderPatterns(state) {
  const { ds, days } = state;
  const heatDays = days.length >= 28 ? days : periodDays(91, days[days.length - 1]).current;
  const values = Object.fromEntries(heatDays.map((d) => [d, trackersLogged(ds, d)]));
  return h('div.stack-lg',
    h('div.grid.grid-2', weekdayCard(state), coverageCard(state)),
    card({ title: 'Cross-tracker activity', subtitle: `Number of trackers used per day${heatDays !== days ? ' (last 13 weeks)' : ''}`, icon: 'grid' },
      heatmap({ days: heatDays, values, max: TRACKERS.length, onClick: (k) => state.navigate(`/?date=${k}`), format: (k, v) => `${formatDay(k)}: ${v || 0} tracker${v === 1 ? '' : 's'}` })),
    card({ title: 'Tracker timeline', subtitle: 'Entries per tracker over the last four weeks', icon: 'list' }, trackerMatrix(state)),
    habitBreakdown(state));
}

/* ---------------------------------------------------------------- Weekly table */

function weeklyCsv(rows, metrics) {
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const header = ['Week starting', ...metrics.map((m) => `${m.label} (${m.weekly === 'total' ? 'total' : 'daily avg'}, ${metricUnit(m)})`)];
  const lines = rows.map((r) => [r.weekStart, ...metrics.map((m) => (r.values[m.id] == null ? '' : round(r.values[m.id], 2)))]);
  return [header, ...lines].map((line) => line.map(esc).join(',')).join('\n');
}

function renderWeekly(state) {
  const { ds, days, settings } = state;
  const metrics = state.weeklyColumns.map((id) => METRIC_BY_ID[id]).filter(Boolean);
  const rows = weeklyRows(ds, days, metrics, settings.weekStart ?? 1);
  const best = {};
  for (const m of metrics) {
    const vals = rows.map((r) => r.values[m.id]).filter((v) => v != null);
    if (vals.length < 2 || m.higherIsBetter == null) continue;
    best[m.id] = m.higherIsBetter ? Math.max(...vals) : Math.min(...vals);
  }
  const toggles = h('div.ins-chip-row', { role: 'group', 'aria-label': 'Columns' },
    METRICS.map((m) => chip(m.label, {
      active: state.weeklyColumns.includes(m.id),
      onClick: () => {
        const set = new Set(state.weeklyColumns);
        if (set.has(m.id)) set.delete(m.id); else set.add(m.id);
        state.weeklyColumns = METRICS.map((x) => x.id).filter((id) => set.has(id));
        state.render();
      },
    })));
  const exportBtn = button('Export CSV', {
    size: 'sm', variant: 'secondary', icon: 'download', disabled: !rows.length || !metrics.length,
    onClick: () => downloadFile(`wellness-weekly-${today()}.csv`, weeklyCsv(rows, metrics), 'text/csv'),
  });
  const table = metrics.length && rows.length
    ? h('div.ins-table-scroll', h('table.ins-table.ins-weekly',
      h('caption.visually-hidden', 'Weekly averages'),
      h('thead', h('tr',
        h('th', { scope: 'col' }, 'Week of'),
        metrics.map((m) => h('th.ins-num', { scope: 'col' }, m.label === 'Habit completion' ? 'Habits' : m.label, h('small', m.weekly === 'total' ? 'total' : 'avg/day'))))),
      h('tbody', rows.map((r) => h('tr',
        h('th', { scope: 'row' }, formatDay(r.weekStart, { weekday: false }), r.partial && h('small.ins-faint', ` (${r.days.length}d)`)),
        metrics.map((m) => {
          const v = r.values[m.id];
          const isBest = v != null && best[m.id] != null && v === best[m.id];
          return h('td', { class: ['ins-num', isBest && 'is-best'], title: isBest ? 'Best week in this period' : undefined }, m.format(v));
        }))))))
    : emptyState({ icon: 'list', title: metrics.length ? 'No weeks to show' : 'No columns selected', text: metrics.length ? 'Nothing was logged in this period.' : 'Choose at least one area above.' });
  return card({ title: 'Weekly averages', subtitle: 'Best week per column is highlighted', icon: 'list', actions: exportBtn },
    h('div.stack', toggles, table));
}

/* ---------------------------------------------------------------- Page */

function renderEmpty() {
  return h('div.card', emptyState({
    icon: 'chart',
    title: 'Insights appear as you log',
    text: 'Track a few days of mood, sleep, water, habits or workouts and this page will start spotting trends and connections for you.',
    action: h('div.cluster.ins-empty-links', linkTo('/mood', 'Log mood'), linkTo('/sleep', 'Log sleep'), linkTo('/habits', 'Add habits'), linkTo('/', 'Go to Today')),
  }));
}

const RENDERERS = {
  overview: renderOverview,
  trends: renderTrends,
  correlations: renderCorrelations,
  patterns: renderPatterns,
  weekly: (state) => renderWeekly(state),
  report: (state) => renderReport({
    ds: state.ds, settings: state.settings, weekKey: state.reportWeek,
    onWeekChange: (k) => { state.reportWeek = k > today() ? today() : k; state.render(); },
  }),
};

export default {
  id: 'insights',
  path: '/insights',
  title: 'Insights',
  icon: 'chart',
  section: 'Overview',
  order: 2,
  nav: true,
  render(root, ctx) {
    const qPeriod = Number(ctx.query.period);
    const state = {
      root,
      navigate: ctx.navigate,
      period: PERIODS.some((p) => p.value === qPeriod) ? qPeriod : 30,
      tab: TABS.some((t) => t.id === ctx.query.tab) ? ctx.query.tab : 'overview',
      group: 'all',
      focusMetric: null,
      corr: { ...SUGGESTED_PAIRS[0] },
      patternMetric: 'mood',
      weeklyColumns: DEFAULT_WEEKLY_COLUMNS.slice(),
      reportWeek: today(),
      ds: null,
      settings: null,
      days: [],
      prev: [],
      render: null,
    };
    let frame = 0;

    const content = h('div.ins-content', { role: 'tabpanel' });

    const header = () => {
      const periodControl = segmented(PERIODS.map((p) => ({ value: p.value, label: p.label })), state.period, (v) => {
        state.period = Number(v);
        updateUrl(state);
        state.render();
      }, { name: 'ins-period' });
      periodControl.setAttribute('aria-label', 'Time period');
      periodControl.classList.add('ins-no-print');
      return pageHeader('Insights', `Patterns across the last ${periodNoun(state.period)} · ${formatDay(state.days[0])} – ${formatDay(state.days[state.days.length - 1])}`, periodControl);
    };

    const tabBar = () => {
      const el = tabs(TABS, state.tab, (id) => {
        state.tab = id;
        state.focusMetric = null;
        updateUrl(state);
        renderContent();
      });
      el.classList.add('ins-tabs', 'ins-no-print');
      return el;
    };

    const renderContent = () => {
      content.dataset.tab = state.tab;
      content.setAttribute('aria-label', (TABS.find((t) => t.id === state.tab) || TABS[0]).label);
      root.classList.toggle('is-report', state.tab === 'report');
      try {
        mount(content, RENDERERS[state.tab](state));
      } catch (err) {
        console.error(err);
        mount(content, h('div.card.error-card', `This section could not be calculated: ${err.message}`));
      }
      if (state.focusMetric) {
        const target = content.querySelector(`#ins-trend-${state.focusMetric}`);
        if (target) { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); target.focus({ preventScroll: true }); }
        state.focusMetric = null;
      }
    };

    state.render = () => {
      state.settings = getSettings();
      state.ds = buildDataset();
      const { current, previous } = periodDays(state.period, today());
      state.days = current;
      state.prev = previous;
      if (!hasAnyData(state.ds)) {
        root.classList.remove('is-report');
        mount(root, pageHeader('Insights', 'Trends and connections across all your trackers'), renderEmpty());
        return;
      }
      mount(root, header(), tabBar(), content);
      renderContent();
    };

    ctx.setActions(
      button('Report', { variant: 'ghost', size: 'sm', icon: 'book', onClick: () => { state.tab = 'report'; updateUrl(state); state.render(); } }),
    );

    state.render();
    const unsubscribe = subscribe((change) => {
      if (change.type === 'error') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(state.render);
    });

    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      root.classList.remove('is-report');
    };
  },
};

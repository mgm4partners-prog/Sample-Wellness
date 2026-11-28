// Body page sections.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { formatDay, relativeDay, fromKey, MONTHS_SHORT, WEEKDAYS_SHORT } from '../../core/dates.js';
import { mean, min, max, round } from '../../core/stats.js';
import { card, badge, button, iconButton, emptyState, segmented, select, progressBar } from '../../core/ui.js';
import { lineChart, sparkline } from '../../core/charts.js';
import { fmtWeight, kgToDisplay, fmtLength, weightUnit } from '../../core/units.js';
import { getSettings } from '../../core/store.js';
import {
  METRICS, METRIC_MAP, unitFor, toDisplay, formatMetric, formatChange, latestSummary, dailyValues, smoothed, chartDays,
  bmiInfo, bmiPosition, waistHip, bpCategory, BP_BANDS, bpReadings, weightGoalProgress, averageSteps, latestWith,
} from './model.js';

export const RANGES = [
  { value: 30, label: '30d' },
  { value: 90, label: '90d' },
  { value: 180, label: '6m' },
  { value: 365, label: '1y' },
];

function axisLabel(key, count) {
  const d = fromKey(key);
  if (count <= 7) return WEEKDAYS_SHORT[d.getDay()];
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

/** Tone for a change given the metric's preferred direction. */
function changeTone(metric, delta) {
  if (delta == null || Math.abs(delta) < 1e-9) return 'neutral';
  let better = metric.better;
  if (better === 'goal') {
    const goal = getSettings().weightGoalKg;
    const latest = latestWith('weightKg');
    if (!goal || !latest) return 'neutral';
    better = goal < latest.weightKg ? 'down' : 'up';
  }
  if (!better) return 'neutral';
  return (better === 'down') === (delta < 0) ? 'good' : 'bad';
}

function changeLine(metric, label, ref) {
  if (!ref) return h('span.body-change.is-none', `${label}: —`);
  return h('span', { class: `body-change is-${changeTone(metric, ref.delta)}`, title: `vs ${formatDay(ref.date)}` },
    `${label}: ${formatChange(metric, ref.delta)}`);
}

/* ---------------------------------------------------------------- latest values */

export function latestGrid(entries, { onSelect, onLog }) {
  const tiles = [];
  for (const metric of METRICS) {
    if (metric.key === 'systolic' || metric.key === 'diastolic') continue;
    const sum = latestSummary(metric.key, entries);
    if (!sum) continue;
    const spark = dailyValues(metric.key, chartDays(metric.key, 30, entries), entries);
    tiles.push(h('button.body-tile', { type: 'button', onclick: () => onSelect(metric.key), 'aria-label': `${metric.label}: ${formatMetric(metric, sum.value)}. Show chart` },
      h('div.body-tile-top', h('span.body-tile-icon', icon(metric.icon, { size: 16 })), h('span.body-tile-label', metric.label)),
      h('div.body-tile-value', formatMetric(metric, sum.value)),
      h('div.body-tile-changes', changeLine(metric, '7d', sum.week), changeLine(metric, '30d', sum.month)),
      h('div.body-tile-foot', h('small', relativeDay(sum.date)), spark.filter((v) => v != null).length > 1 && sparkline(spark, { width: 80, height: 22, color: 'var(--series-2)' }))));
  }
  const bp = latestWith('systolic', entries);
  if (bp && bp.diastolic) {
    const cat = bpCategory(bp.systolic, bp.diastolic);
    tiles.push(h('button.body-tile', { type: 'button', onclick: () => onSelect('systolic'), 'aria-label': `Blood pressure ${bp.systolic} over ${bp.diastolic}. Show chart` },
      h('div.body-tile-top', h('span.body-tile-icon', icon('heart', { size: 16 })), h('span.body-tile-label', 'Blood pressure')),
      h('div.body-tile-value', `${bp.systolic}/${bp.diastolic}`, h('small', ' mmHg')),
      h('div.body-tile-changes', cat && badge(cat.label, cat.tone)),
      h('div.body-tile-foot', h('small', relativeDay(bp.date)))));
  }
  if (!tiles.length) {
    return card({ title: 'Latest measurements', icon: 'ruler' },
      emptyState({ icon: 'scale', title: 'No measurements yet', text: 'Log your weight, measurements or vitals to start tracking changes over time.', action: button('Log measurements', { variant: 'primary', icon: 'plus', onClick: onLog }) }));
  }
  return card({ title: 'Latest measurements', subtitle: 'Change vs readings 7 and 30 days earlier', icon: 'ruler' },
    h('div.body-tiles', tiles));
}

/* ---------------------------------------------------------------- weight */

export function weightCard(entries, state, { onRange, onProfile, onLog }) {
  const metric = METRIC_MAP.weightKg;
  const keys = chartDays('weightKg', state.weightRange, entries);
  const values = dailyValues('weightKg', keys, entries);
  const has = values.some((v) => v != null);
  const goal = getSettings().weightGoalKg;
  const prog = weightGoalProgress(entries);

  const header = { title: 'Weight trend', subtitle: has ? `${values.filter((v) => v != null).length} readings · 7-day moving average` : 'No weight readings in this range', icon: 'scale', className: 'body-weight',
    actions: segmented(RANGES, state.weightRange, (v) => onRange(Number(v)), { name: 'body-weight-range' }) };

  if (!latestWith('weightKg', entries)) {
    return card(header, emptyState({ icon: 'scale', title: 'No weight logged', text: 'Add a weight reading to see your trend and moving average.', action: button('Log weight', { variant: 'primary', icon: 'plus', onClick: onLog }) }));
  }

  const display = values.map((v) => (v == null ? null : kgToDisplay(v)));
  const avg = smoothed(display, 7).map((v) => (v == null ? null : round(v, 1)));
  const chart = has
    ? lineChart({
      labels: keys.map((k) => axisLabel(k, keys.length)),
      series: [{ name: 'Weight', values: display, color: 'var(--series-2)' }, { name: '7-day average', values: avg, color: 'var(--accent)' }],
      goal: goal ? kgToDisplay(goal) : undefined,
      height: 240,
      format: (v) => (v == null ? '—' : round(v, 1)),
    })
    : h('p.body-muted', 'No readings in this range. Try a longer range.');

  return card(header,
    chart,
    goal && has && h('div.body-legend', h('span.body-goal-swatch'), `Goal ${fmtWeight(goal)}`),
    goalSummary(prog, metric, onProfile));
}

function goalSummary(prog, metric, onProfile) {
  if (!prog.goal) {
    return h('div.body-goal-empty', h('p.body-muted', 'Set a weight goal to see progress and an estimated date.'), button('Set goal', { variant: 'soft', size: 'sm', icon: 'target', onClick: onProfile }));
  }
  const reached = Math.abs(prog.remaining) < 0.05;
  const direction = prog.remaining < 0 ? 'to lose' : 'to gain';
  const rate = prog.perWeekKg ? `${formatChange(metric, prog.perWeekKg)} per week (30-day trend)` : 'Not enough recent data for a trend';
  return h('div.body-goal',
    h('div.body-goal-row',
      h('div', h('small', 'Goal'), h('strong', fmtWeight(prog.goal))),
      h('div', h('small', 'Current'), h('strong', fmtWeight(prog.latest))),
      h('div', h('small', reached ? 'Status' : `Left ${direction}`), h('strong', reached ? 'Reached' : fmtWeight(Math.abs(prog.remaining)))),
      h('div', h('small', 'Estimated'), h('strong', reached ? '—' : prog.etaDate ? formatDay(prog.etaDate) : 'No estimate'))),
    progressBar(prog.progress, 100, { label: 'Progress toward weight goal', tone: 'success', showValue: true }),
    h('p.body-muted', `${rate}. Started at ${fmtWeight(prog.startKg)}.`),
    !reached && prog.perWeekKg && Math.abs(prog.perWeekKg) > 1 && h('p.body-note', 'Your recent rate of change is fast. Gradual changes are usually easier to sustain.'));
}

/* ---------------------------------------------------------------- BMI, WHR, BP */

const BMI_BANDS = [
  { label: 'Under', from: 15, to: 18.5, cls: 'is-under' },
  { label: 'Healthy', from: 18.5, to: 25, cls: 'is-healthy' },
  { label: 'Over', from: 25, to: 30, cls: 'is-over' },
  { label: 'Obese', from: 30, to: 40, cls: 'is-obese' },
];

export function bmiCard(entries, { onProfile }) {
  const info = bmiInfo(entries);
  const actions = button(info.heightCm ? 'Edit height' : 'Set height', { variant: 'ghost', size: 'sm', icon: 'edit', onClick: onProfile });
  if (!info.heightCm) {
    return card({ title: 'BMI', icon: 'user', actions }, h('p.body-muted', 'Add your height to calculate body-mass index.'), button('Set height', { variant: 'soft', size: 'sm', onClick: onProfile }));
  }
  if (info.value == null) {
    return card({ title: 'BMI', subtitle: `Height ${fmtLength(info.heightCm)}`, icon: 'user', actions }, h('p.body-muted', 'Log a weight to calculate your BMI.'));
  }
  const pos = bmiPosition(info.value);
  const tone = info.value < 18.5 ? 'info' : info.value < 25 ? 'success' : info.value < 30 ? 'warning' : 'danger';
  return card({ title: 'BMI', subtitle: `Height ${fmtLength(info.heightCm)} · weight ${fmtWeight(info.weightKg)}`, icon: 'user', actions },
    h('div.body-big', h('strong', info.value), badge(info.category, tone)),
    h('div.body-gauge', { role: 'img', 'aria-label': `BMI ${info.value} on a scale from 15 to 40` },
      h('div.body-gauge-track', BMI_BANDS.map((b) => h('span', { class: `body-gauge-band ${b.cls}`, style: { flex: String(b.to - b.from) } }))),
      h('span.body-gauge-marker', { style: { left: `${pos}%` } })),
    h('div.body-gauge-labels', BMI_BANDS.map((b) => h('span', { style: { flex: String(b.to - b.from) } }, b.label))),
    h('p.body-muted', `Weight range for BMI 18.5–24.9 at your height: ${fmtWeight(info.healthyMinKg)} – ${fmtWeight(info.healthyMaxKg)}.`),
    h('p.body-disclaimer', 'BMI is a rough population screening measure and does not account for muscle, frame or age.'));
}

export function waistHipCard(entries, { onLog }) {
  const whr = waistHip(entries);
  if (!whr) {
    return card({ title: 'Waist-to-hip ratio', icon: 'ruler' },
      h('p.body-muted', 'Log both waist and hip measurements on the same day to see your ratio.'),
      button('Add measurements', { variant: 'soft', size: 'sm', onClick: () => onLog('waistCm') }));
  }
  return card({ title: 'Waist-to-hip ratio', subtitle: `From ${formatDay(whr.date)}`, icon: 'ruler' },
    h('div.body-big', h('strong', whr.ratio.toFixed(2)), badge(whr.band.label, whr.band.tone)),
    h('dl.kv',
      h('dt', 'Waist'), h('dd', fmtLength(whr.waistCm)),
      h('dt', 'Hip'), h('dd', fmtLength(whr.hipCm))),
    h('ul.body-ref',
      h('li', badge('Lower', 'success'), h('span', 'below 0.85')),
      h('li', badge('Moderate', 'warning'), h('span', '0.85 – 0.94')),
      h('li', badge('Higher', 'danger'), h('span', '0.95 and above'))),
    h('p.body-disclaimer', 'General reference bands; typical cut-offs differ between men and women. Informational only, not medical advice.'));
}

export function bpCard(entries, { onLog }) {
  const readings = bpReadings(entries, 6);
  if (!readings.length) {
    return card({ title: 'Blood pressure', icon: 'heart' },
      h('p.body-muted', 'Log systolic and diastolic readings to see general category labels.'),
      button('Add a reading', { variant: 'soft', size: 'sm', onClick: () => onLog('systolic') }));
  }
  const latest = readings[0];
  const cat = bpCategory(latest.systolic, latest.diastolic);
  const avgSys = round(mean(readings.map((r) => r.systolic)));
  const avgDia = round(mean(readings.map((r) => r.diastolic)));
  return card({ title: 'Blood pressure', subtitle: `Latest ${formatDay(latest.date)}`, icon: 'heart', className: 'body-bp' },
    h('div.body-big', h('strong', `${latest.systolic}/${latest.diastolic}`), h('small', 'mmHg'), badge(cat.label, cat.tone)),
    h('p.body-muted', cat.text),
    readings.length > 1 && h('p.body-muted', `Average of last ${readings.length}: ${avgSys}/${avgDia} mmHg (${bpCategory(avgSys, avgDia).label.toLowerCase()}).`),
    h('ul.body-bp-list', readings.map((r) => {
      const c = bpCategory(r.systolic, r.diastolic);
      return h('li', h('span', formatDay(r.date)), h('strong', `${r.systolic}/${r.diastolic}`), h('span', { class: `body-dot tone-${c.tone}`, title: c.label }));
    })),
    h('details.body-bands',
      h('summary', 'Reference categories'),
      h('ul.body-ref', BP_BANDS.map((b) => h('li', badge(b.label, b.tone), h('span', b.range))))),
    h('p.body-disclaimer', 'General adult reference ranges for information only. Not medical advice; a single reading can vary a lot.'));
}

export function activityCard(entries) {
  const hr = latestSummary('restingHr', entries);
  const steps7 = averageSteps(7, entries);
  const steps30 = averageSteps(30, entries);
  if (!hr && steps7 == null && steps30 == null) return null;
  return card({ title: 'Heart & activity', icon: 'activity' },
    h('dl.kv',
      h('dt', 'Resting heart rate'), h('dd', hr ? formatMetric(METRIC_MAP.restingHr, hr.value) : '—'),
      h('dt', 'Avg steps (7 days)'), h('dd', steps7 != null ? Math.round(steps7).toLocaleString() : '—'),
      h('dt', 'Avg steps (30 days)'), h('dd', steps30 != null ? Math.round(steps30).toLocaleString() : '—')),
    hr?.month && h('p.body-muted', `Resting HR ${formatChange(METRIC_MAP.restingHr, hr.month.delta)} vs a month earlier. A lower resting HR often reflects improving fitness.`));
}

/* ---------------------------------------------------------------- metric explorer */

export function metricChartCard(entries, state, { onMetric, onRange }) {
  const metric = METRIC_MAP[state.metric] || METRIC_MAP.weightKg;
  const keys = chartDays(metric.key, state.metricRange, entries);
  const raw = dailyValues(metric.key, keys, entries);
  const display = raw.map((v) => toDisplay(metric, v));
  const present = display.filter((v) => v != null);
  const isBp = metric.key === 'systolic' || metric.key === 'diastolic';
  const series = isBp
    ? [
      { name: 'Systolic', values: dailyValues('systolic', keys, entries), color: 'var(--series-4)' },
      { name: 'Diastolic', values: dailyValues('diastolic', keys, entries), color: 'var(--series-2)' },
    ]
    : [{ name: metric.label, values: display, color: 'var(--series-2)' }, ...(present.length >= 3 ? [{ name: '7-day average', values: smoothed(display, 7).map((v) => (v == null ? null : round(v, 1))), color: 'var(--accent)' }] : [])];

  const available = METRICS.filter((m) => m.key !== 'diastolic' && latestWith(m.key, entries));
  const options = (available.length ? available : [METRIC_MAP.weightKg]).map((m) => ({ value: m.key, label: m.key === 'systolic' ? 'Blood pressure' : m.label }));
  const controls = h('div.body-explorer-controls',
    h('label.body-inline-field', h('span', 'Metric'), select('metric', options, metric.key, { onChange: (e) => onMetric(e.target.value) })),
    segmented(RANGES, state.metricRange, (v) => onRange(Number(v)), { name: 'body-metric-range' }));

  const first = present[0];
  const last = present[present.length - 1];
  const stats = present.length
    ? h('div.body-explorer-stats',
      statBox('Latest', isBp ? bpText(entries) : `${last} ${unitFor(metric)}`),
      statBox('Average', isBp ? '' : `${round(mean(present), 1)} ${unitFor(metric)}`),
      statBox('Low', isBp ? '' : `${min(present)} ${unitFor(metric)}`),
      statBox('High', isBp ? '' : `${max(present)} ${unitFor(metric)}`),
      statBox('Change', isBp || present.length < 2 ? '—' : `${last - first >= 0 ? '+' : '−'}${round(Math.abs(last - first), 1)} ${unitFor(metric)}`))
    : null;

  return card({ title: 'Explore a metric', subtitle: `${metric.key === 'systolic' ? 'Blood pressure' : metric.label} · ${present.length} reading${present.length === 1 ? '' : 's'}`, icon: 'chart', className: 'body-explorer' },
    controls,
    present.length
      ? lineChart({ labels: keys.map((k) => axisLabel(k, keys.length)), series, height: 220, format: (v) => (v == null ? '—' : metric.key === 'steps' ? Math.round(v).toLocaleString() : round(v, 1)), goal: metric.key === 'weightKg' && getSettings().weightGoalKg ? kgToDisplay(getSettings().weightGoalKg) : undefined })
      : h('p.body-muted', 'No readings for this metric in the selected range.'),
    stats && !isBp && stats);
}

function bpText(entries) {
  const r = bpReadings(entries, 1)[0];
  return r ? `${r.systolic}/${r.diastolic}` : '—';
}

function labelled(el, label) {
  el.setAttribute('aria-label', label);
  return el;
}

function statBox(label, value) {
  if (!value) return null;
  return h('div.body-stat', h('small', label), h('strong', value));
}

/* ---------------------------------------------------------------- history table */

const TABLE_COLUMNS = [
  { key: 'weightKg', label: 'Weight' },
  { key: 'bodyFatPct', label: 'Body fat' },
  { key: 'waistCm', label: 'Waist' },
  { key: 'hipCm', label: 'Hip' },
  { key: 'chestCm', label: 'Chest' },
  { key: 'armCm', label: 'Arm' },
  { key: 'thighCm', label: 'Thigh' },
  { key: 'restingHr', label: 'HR' },
  { key: 'bp', label: 'BP' },
  { key: 'steps', label: 'Steps' },
];

export function historyCard(entries, state, { onEdit, onDelete, onFilter, onMore, onLog }) {
  const filtered = state.historyFilter === 'all' ? entries : entries.filter((e) => (state.historyFilter === 'bp' ? e.systolic != null : e[state.historyFilter] != null));
  const shown = filtered.slice(0, state.historyLimit);
  const cols = TABLE_COLUMNS.filter((c) => filtered.some((e) => (c.key === 'bp' ? e.systolic != null : e[c.key] != null)));
  const filterOptions = [{ value: 'all', label: 'All entries' }, ...TABLE_COLUMNS.map((c) => ({ value: c.key, label: c.key === 'bp' ? 'Blood pressure' : `${METRIC_MAP[c.key].label}` }))];

  const cell = (e, c) => {
    if (c.key === 'bp') return e.systolic != null ? `${e.systolic}/${e.diastolic}` : '';
    return e[c.key] != null ? formatMetric(METRIC_MAP[c.key], e[c.key], { withUnit: false }) : '';
  };
  const header = (c) => {
    if (c.key === 'bp') return 'BP';
    const unit = unitFor(METRIC_MAP[c.key]);
    return unit && unit !== 'steps' ? `${c.label} (${unit})` : c.label;
  };

  let body;
  if (!entries.length) {
    body = emptyState({ icon: 'list', title: 'No history yet', text: 'Every measurement you log appears here.', action: button('Log measurements', { variant: 'primary', icon: 'plus', onClick: () => onLog() }) });
  } else if (!filtered.length) {
    body = h('p.body-muted', 'No entries include this measurement.');
  } else {
    body = h('div.body-table-wrap',
      h('table.body-table',
        h('caption.visually-hidden', 'Measurement history'),
        h('thead', h('tr', h('th', { scope: 'col' }, 'Date'), cols.map((c) => h('th', { scope: 'col' }, header(c))), h('th', { scope: 'col' }, 'Note'), h('th', { scope: 'col' }, h('span.visually-hidden', 'Actions')))),
        h('tbody', shown.map((e) => h('tr',
          h('th', { scope: 'row' }, formatDay(e.date)),
          cols.map((c) => h('td', cell(e, c))),
          h('td.body-table-note', { title: e.note || '' }, e.note || ''),
          h('td.body-table-actions',
            iconButton('edit', `Edit entry from ${formatDay(e.date)}`, () => onEdit(e)),
            iconButton('trash', `Delete entry from ${formatDay(e.date)}`, () => onDelete(e))))))));
  }

  return card({ title: 'History', subtitle: `${filtered.length} entr${filtered.length === 1 ? 'y' : 'ies'} · units in ${weightUnit()} / ${unitFor(METRIC_MAP.waistCm)}`, icon: 'list', className: 'body-history',
    actions: entries.length ? labelled(select('historyFilter', filterOptions, state.historyFilter, { onChange: (e) => onFilter(e.target.value), className: 'body-filter' }), 'Filter history by measurement') : null },
  body,
  filtered.length > shown.length && h('div.body-more', button(`Show more (${filtered.length - shown.length})`, { variant: 'ghost', onClick: onMore })));
}

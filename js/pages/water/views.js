// Water page sections.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { today, formatDay, formatTime, relativeDay, fromKey, WEEKDAYS_SHORT, MONTHS_SHORT } from '../../core/dates.js';
import { percent, round } from '../../core/stats.js';
import { card, statTile, button, iconButton, emptyState, segmented, dateStepper, chip, badge, progressBar } from '../../core/ui.js';
import { ring, barChart, donut } from '../../core/charts.js';
import { fmtVolume, mlToDisplay, volumeUnit, fmtWeight } from '../../core/units.js';
import {
  DRINKS, drinkInfo, presets, goalMl, entriesFor, goalStreak, periodSummary, hourlyDistribution,
  peakWindow, drinkBreakdown, suggestedGoal, paceFor, drinkSeries,
} from './model.js';

const axisVolume = (v) => {
  const d = mlToDisplay(v);
  if (d == null) return '—';
  return d >= 1000 ? `${round(d / 1000, 1)}k` : String(Math.round(d));
};

function axisLabel(key, count) {
  const d = fromKey(key);
  if (count <= 7) return WEEKDAYS_SHORT[d.getDay()];
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

function hourLabel(hr) {
  const suffix = hr >= 12 ? 'p' : 'a';
  return `${hr % 12 || 12}${suffix}`;
}

/* ---------------------------------------------------------------- today */

export function progressCard(state, { onDate, onQuickAdd, onCustom, onDrink }) {
  const goal = goalMl();
  const entries = entriesFor(state.date);
  const total = entries.reduce((a, w) => a + (w.ml || 0), 0);
  const remaining = Math.max(0, goal - total);
  const pct = percent(total, goal);
  const done = total >= goal;
  const pace = paceFor(state.date, total, goal);
  const glasses = Math.ceil(remaining / 250);

  let paceNode = null;
  if (done) {
    paceNode = h('div.callout.is-success.water-pace', icon('checkCircle', { size: 18 }), h('span', total > goal * 1.5 ? 'Goal reached with plenty to spare. No need to force more.' : 'Goal reached. Nicely done!'));
  } else if (pace && pace.frac > 0) {
    const ahead = pace.diff >= 0;
    paceNode = h('div', { class: `callout water-pace ${ahead ? 'is-success' : 'is-warning'}` },
      icon(ahead ? 'trendUp' : 'clock', { size: 18 }),
      h('span', ahead ? `On pace: ${fmtVolume(pace.diff)} ahead of an even spread through the day.` : `About ${fmtVolume(-pace.diff)} behind pace for this time of day.`));
  }

  return card({ title: state.date === today() ? "Today's intake" : relativeDay(state.date), icon: 'droplet', className: 'water-progress',
    actions: dateStepper(state.date, onDate) },
  h('div.water-progress-body',
    h('div.water-ring-wrap',
      ring({ value: total, max: goal, size: 210, stroke: 16, label: fmtVolume(total), sublabel: `${pct}% of ${fmtVolume(goal)}`, color: done ? 'var(--success)' : 'var(--series-2)' }),
      h('p.water-remaining', done ? 'Daily goal met' : `${fmtVolume(remaining)} to go · about ${glasses} glass${glasses === 1 ? '' : 'es'}`)),
    h('div.water-add',
      h('div.water-drink-pick', { role: 'group', 'aria-label': 'Drink type for quick add' },
        DRINKS.map((d) => chip(d.label, { active: state.drink === d.value, onClick: () => onDrink(d.value), color: d.color }))),
      h('div.water-quick', presets().map((p) => h('button.water-quick-btn', { type: 'button', onclick: () => onQuickAdd(p.ml), 'aria-label': `Add ${p.label.toLowerCase()} (${fmtVolume(p.ml)}) of ${drinkInfo(state.drink).label.toLowerCase()}` },
        icon(p.id === 'cup' ? 'coffee' : 'droplet', { size: p.id === 'large' ? 26 : p.id === 'bottle' ? 22 : 18 }),
        h('strong', p.label),
        h('small', `+${fmtVolume(p.ml)}`)))),
      button('Custom amount', { variant: 'secondary', icon: 'plus', onClick: onCustom, className: 'water-custom-btn' }),
      paceNode)));
}

export function logCard(state, { onEdit, onDelete, onCustom }) {
  const entries = entriesFor(state.date).slice().reverse();
  const total = entries.reduce((a, w) => a + (w.ml || 0), 0);
  return card({ title: state.date === today() ? "Today's log" : `Log · ${formatDay(state.date)}`, subtitle: entries.length ? `${entries.length} drink${entries.length === 1 ? '' : 's'} · ${fmtVolume(total)}` : null, icon: 'list', className: 'water-log' },
    entries.length
      ? h('ul.water-entries', entries.map((w) => {
        const d = drinkInfo(w.drink);
        return h('li.water-entry',
          h('span.water-entry-icon', { style: { '--drink-color': d.color } }, icon(d.icon, { size: 16 })),
          h('button.water-entry-main', { type: 'button', onclick: () => onEdit(w), 'aria-label': `Edit ${d.label} ${fmtVolume(w.ml)} at ${formatTime(w.time)}` },
            h('strong', fmtVolume(w.ml)),
            h('span', d.label),
            h('time.water-entry-time', formatTime(w.time))),
          iconButton('trash', `Delete ${d.label} at ${formatTime(w.time)}`, () => onDelete(w), { className: 'water-entry-delete' }));
      }))
      : emptyState({ icon: 'droplet', title: 'Nothing logged', text: 'Use the quick-add buttons or add a custom amount.', action: button('Add a drink', { variant: 'primary', icon: 'plus', onClick: onCustom }) }));
}

export function goalCard({ onChangeGoal, onApplySuggestion }) {
  const goal = goalMl();
  const suggestion = suggestedGoal();
  const differs = suggestion && Math.abs(suggestion.ml - goal) >= 100;
  return card({ title: 'Daily goal', icon: 'target', className: 'water-goal', actions: button('Change', { variant: 'ghost', size: 'sm', icon: 'edit', onClick: onChangeGoal }) },
    h('div.water-goal-value', h('strong', fmtVolume(goal)), h('small', 'per day')),
    suggestion
      ? h('div.water-goal-suggest',
        h('p', `Weight-based suggestion: `, h('strong', fmtVolume(suggestion.ml))),
        h('p.water-muted', `${fmtWeight(suggestion.weightKg)} (logged ${formatDay(suggestion.date)}) × 33 ml per kg.`),
        differs ? button('Use this goal', { variant: 'soft', size: 'sm', onClick: onApplySuggestion }) : badge('Your goal matches', 'success'))
      : h('p.water-muted', 'Log your weight on the Body page for a personalised suggestion (33 ml per kg).'),
    h('p.water-disclaimer', 'General guidance only. Needs vary with activity, heat and health conditions.'));
}

export function streakTiles() {
  const goal = goalMl();
  const st = goalStreak(goal);
  const week = periodSummary(7, goal);
  const month = periodSummary(30, goal);
  return h('div.grid.grid-4.keep-2.water-stats',
    statTile({ label: 'Current streak', value: st.current, unit: st.current === 1 ? 'day' : 'days', icon: 'flame', tone: st.current >= 3 ? 'success' : undefined, hint: `Longest: ${st.longest} day${st.longest === 1 ? '' : 's'}` }),
    statTile({ label: '7-day average', value: week.average != null ? fmtVolume(week.average) : '—', icon: 'droplet', hint: `${week.loggedDays} of 7 days logged` }),
    statTile({ label: 'Goal met (30d)', value: `${month.metDays}`, unit: `/ ${month.loggedDays || 0} days`, icon: 'target', hint: month.loggedDays ? `${percent(month.metDays, month.loggedDays)}% of logged days` : 'No days logged' }),
    statTile({ label: 'Best day (30d)', value: month.best ? fmtVolume(month.best) : '—', icon: 'trophy', hint: month.bestKey ? formatDay(month.bestKey) : 'Start logging' }));
}

/* ---------------------------------------------------------------- charts */

export function historyChartCard(state, onRange) {
  const goal = goalMl();
  const summary = periodSummary(state.range, goal);
  const series = drinkSeries(summary.keys);
  const labels = summary.keys.map((k) => axisLabel(k, state.range));
  const chart = series.length
    ? barChart({ labels, series: series.map((s) => ({ name: s.label, values: s.values, color: s.color })), stacked: true, goal, format: axisVolume, height: 220 })
    : h('p.water-muted', 'No drinks logged in this range yet.');
  return card({ title: 'Daily intake', subtitle: `Last ${state.range} days · units in ${volumeUnit()}`, icon: 'barChart', className: 'water-history',
    actions: segmented([{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }], state.range, (v) => onRange(Number(v)), { name: 'water-range' }) },
  chart,
  series.length > 0 && h('div.water-history-foot',
    h('span', h('span.water-goal-swatch'), `Goal ${fmtVolume(goal)}`),
    h('span', `Average ${summary.average != null ? fmtVolume(summary.average) : '—'}`),
    h('span', `Total ${fmtVolume(summary.total)}`),
    h('span', `Met ${summary.metDays}/${summary.loggedDays} days`)),
  series.length > 0 && progressBar(summary.metDays, summary.loggedDays || 1, { label: 'Share of logged days meeting goal', tone: 'success' }));
}

export function hourlyCard() {
  const { values, loggedDays } = hourlyDistribution(30);
  const peak = peakWindow(values);
  const labels = values.map((_, i) => hourLabel(i));
  const morning = values.slice(5, 12).reduce((a, b) => a + b, 0);
  const afternoon = values.slice(12, 18).reduce((a, b) => a + b, 0);
  const evening = values.slice(18, 24).reduce((a, b) => a + b, 0) + values.slice(0, 5).reduce((a, b) => a + b, 0);
  const totalDay = morning + afternoon + evening;
  return card({ title: 'When you drink', subtitle: loggedDays ? `Average per hour over ${loggedDays} logged day${loggedDays === 1 ? '' : 's'}` : 'Last 30 days', icon: 'clock' },
    loggedDays
      ? [
        barChart({ labels, series: [{ name: 'Average', values, color: 'var(--series-2)' }], format: axisVolume, height: 180, labelEvery: 3 }),
        h('div.water-split',
          splitTile('Morning', '5a–12p', morning, totalDay),
          splitTile('Afternoon', '12p–6p', afternoon, totalDay),
          splitTile('Evening', '6p–5a', evening, totalDay)),
        peak && h('p.water-muted', `Peak window: ${hourLabel(peak.start)}–${hourLabel(peak.end % 24)}, about ${fmtVolume(peak.ml)} on a typical day.`),
      ]
      : h('p.water-muted', 'Log a few drinks to see your daily rhythm.'));
}

function splitTile(label, range, value, total) {
  return h('div.water-split-tile',
    h('small', label),
    h('strong', `${percent(value, total)}%`),
    h('span', range));
}

export function breakdownCard() {
  const items = drinkBreakdown(30);
  const total = items.reduce((a, d) => a + d.ml, 0);
  return card({ title: 'Drink types', subtitle: 'Last 30 days', icon: 'chart', className: 'water-breakdown' },
    items.length
      ? [
        donut({ items: items.map((d) => ({ label: `${d.label} · ${fmtVolume(d.ml)}`, value: d.ml, color: d.color })), size: 170, centerLabel: fmtVolume(total), centerSub: 'total' }),
        items.some((d) => d.value === 'coffee' || d.value === 'tea') && h('p.water-muted', 'Tea and coffee still count toward hydration for most people; just keep an eye on caffeine later in the day.'),
      ]
      : h('p.water-muted', 'Your mix of drinks will appear here.'));
}

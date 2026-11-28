// Focus statistics, charts, labels breakdown and the session list.

import { h } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { card, statTile, emptyState, iconButton, badge, button, confirmDialog, toast, formModal, field, input, checkbox, row, segmented, colorDot } from '../../core/ui.js';
import { barChart, ring, donut, hbars } from '../../core/charts.js';
import { today, lastNDays, addDays, formatTime, formatDuration, relativeDay, formatDay, toTime, WEEKDAYS_SHORT, fromKey, startOfWeek } from '../../core/dates.js';
import { sum, groupBy, streaks, round, percent } from '../../core/stats.js';

const NO_LABEL = 'Unlabelled';
const minutes = (x) => Number(x.durationMin) || 0;
const labelOf = (x) => (x.label && x.label.trim()) || NO_LABEL;

export function recentLabels(sessions, limit = 12) {
  const seen = new Map();
  sessions
    .slice()
    .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')))
    .forEach((x) => { if (x.label && x.label.trim() && !seen.has(x.label.trim())) seen.set(x.label.trim(), true); });
  return Array.from(seen.keys()).slice(0, limit);
}

export function computeFocusStats(sessions, goalMin) {
  const t = today();
  const byDate = groupBy(sessions, 'date');
  const dayMin = (k) => sum((byDate[k] || []).map(minutes));
  const todays = byDate[t] || [];
  const goalDays = Object.keys(byDate).filter((k) => dayMin(k) >= goalMin);
  const weekStart = startOfWeek(t, Number(store.getSettings().weekStart) || 0);
  const thisWeek = sessions.filter((x) => x.date >= weekStart && x.date <= t);
  const completedAll = sessions.filter((x) => x.completed).length;
  return {
    todayMin: dayMin(t),
    todayCompleted: todays.filter((x) => x.completed).length,
    todayStopped: todays.filter((x) => !x.completed).length,
    todayInterruptions: sum(todays.map((x) => x.interruptions || 0)),
    weekMin: sum(thisWeek.map(minutes)),
    totalMin: sum(sessions.map(minutes)),
    completionRate: percent(completedAll, sessions.length),
    goalStreak: streaks(goalDays),
    dayMin,
  };
}

export function todayCard(st, goalMin) {
  const left = Math.max(0, goalMin - st.todayMin);
  return card({ title: 'Today', icon: 'target', className: 'fc-today' },
    h('div.fc-today-body',
      ring({ value: st.todayMin, max: goalMin, size: 120, stroke: 11, label: formatDuration(st.todayMin), sublabel: `of ${formatDuration(goalMin)}` }),
      h('dl.kv.fc-today-kv',
        h('dt', 'Completed'), h('dd', String(st.todayCompleted)),
        h('dt', 'Stopped early'), h('dd', String(st.todayStopped)),
        h('dt', 'Interruptions'), h('dd', String(st.todayInterruptions)),
        h('dt', 'Remaining'), h('dd', left ? formatDuration(left) : 'Goal met'))),
  );
}

export function statTiles(st) {
  return h('div.grid.grid-4.keep-2',
    statTile({ label: 'This week', value: formatDuration(st.weekMin), icon: 'calendar' }),
    statTile({ label: 'Goal streak', value: st.goalStreak.current, unit: st.goalStreak.current === 1 ? 'day' : 'days', icon: 'flame', hint: `Best ${st.goalStreak.longest}`, tone: st.goalStreak.current ? 'warning' : undefined }),
    statTile({ label: 'Completion', value: st.completionRate, unit: '%', icon: 'checkCircle', hint: 'Sessions finished in full', tone: st.completionRate >= 75 ? 'success' : undefined }),
    statTile({ label: 'All time', value: formatDuration(st.totalMin), icon: 'clock' }),
  );
}

export function weeklyChartCard(sessions, goalMin) {
  const days = lastNDays(7);
  const g = groupBy(sessions, 'date');
  const done = days.map((d) => sum((g[d] || []).filter((x) => x.completed).map(minutes)));
  const partial = days.map((d) => sum((g[d] || []).filter((x) => !x.completed).map(minutes)));
  const total = sum(done) + sum(partial);
  return card({ title: 'Last 7 days', subtitle: `${formatDuration(total)} focused · goal ${formatDuration(goalMin)}/day`, icon: 'barChart' },
    barChart({
      labels: days.map((d) => WEEKDAYS_SHORT[fromKey(d).getDay()]),
      series: [
        { name: 'Completed', values: done, color: 'var(--accent)' },
        { name: 'Stopped early', values: partial, color: 'var(--series-3)' },
      ],
      stacked: true,
      goal: goalMin,
      height: 190,
      format: (v) => Math.round(v || 0),
    }));
}

const PERIODS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: 'all', label: 'All' },
];

/** Labels breakdown with a period switcher; keeps its own period state. */
export function labelsCard(sessions, period, onPeriod) {
  const from = period === 'all' ? '0000-00-00' : addDays(today(), -(Number(period) - 1));
  const inRange = sessions.filter((x) => x.date >= from);
  const g = groupBy(inRange, labelOf);
  const items = Object.entries(g)
    .map(([label, list]) => ({ label, value: sum(list.map(minutes)), count: list.length }))
    .sort((a, b) => b.value - a.value);
  const top = items.slice(0, 6);
  const rest = items.slice(6);
  if (rest.length) top.push({ label: `Other (${rest.length})`, value: sum(rest.map((r) => r.value)), count: sum(rest.map((r) => r.count)) });
  const body = items.length
    ? h('div.fc-labels',
      donut({ items: top.map((x) => ({ label: x.label, value: x.value })), size: 140, stroke: 18, centerLabel: formatDuration(sum(items.map((i) => i.value))), centerSub: `${inRange.length} sessions` }),
      hbars({ items: top.map((x) => ({ label: x.label, value: x.value })), format: (v) => formatDuration(v) }))
    : emptyState({ icon: 'tag', title: 'No sessions in this period', text: 'Add a label before starting a timer to see where your focus goes.' });
  return card({ title: 'Where your focus goes', icon: 'tag', actions: segmented(PERIODS, period, onPeriod) }, body);
}

function sessionForm({ title, item, onSave }) {
  formModal({
    title,
    fields: [
      field('Label', input('label', { value: item.label || '', placeholder: 'What did you work on?', maxlength: 60 })),
      row(
        field('Date', input('date', { type: 'date', value: item.date, max: today(), required: true })),
        field('Start time', input('time', { type: 'time', value: item.time || toTime(), required: true }))),
      row(
        field('Minutes', input('durationMin', { type: 'number', min: 1, max: 600, value: item.durationMin ?? 25, required: true })),
        field('Interruptions', input('interruptions', { type: 'number', min: 0, max: 99, value: item.interruptions ?? 0 }))),
      checkbox('completed', 'Completed in full', item.completed ?? true),
    ],
    onSubmit: (v) => {
      if (!(v.durationMin >= 1)) return 'Duration must be at least one minute.';
      onSave({
        label: v.label.trim(),
        date: v.date,
        time: v.time,
        durationMin: Math.round(v.durationMin),
        interruptions: Math.max(0, Math.round(v.interruptions || 0)),
        completed: !!v.completed,
      });
    },
  });
}

export function logSessionDialog() {
  sessionForm({
    title: 'Log focus session',
    item: { date: today(), time: toTime(new Date(Date.now() - 25 * 60000)), durationMin: 25, interruptions: 0, completed: true },
    onSave: (data) => {
      store.add('focusSessions', data);
      toast('Focus session logged.', { tone: 'success' });
    },
  });
}

async function removeSession(item) {
  const ok = await confirmDialog({ title: 'Delete session?', message: `${labelOf(item)} · ${item.durationMin} min on ${formatDay(item.date)}`, confirmLabel: 'Delete', danger: true });
  if (!ok) return;
  store.remove('focusSessions', item.id);
  toast('Session deleted.', { action: { label: 'Undo', onClick: () => store.add('focusSessions', item) } });
}

function sessionRow(item, colorFor) {
  return h('div.fc-session',
    colorDot(colorFor(labelOf(item)), 10),
    h('div.fc-session-main',
      h('div.fc-session-title', labelOf(item)),
      h('div.fc-session-meta',
        h('span', formatTime(item.time)),
        h('span', `${item.durationMin} min`),
        item.interruptions ? h('span', `${item.interruptions} interruption${item.interruptions === 1 ? '' : 's'}`) : null)),
    badge(item.completed ? 'Completed' : 'Stopped', item.completed ? 'success' : 'warning'),
    iconButton('edit', 'Edit session', () => sessionForm({
      title: 'Edit focus session',
      item,
      onSave: (data) => { store.update('focusSessions', item.id, data); toast('Session updated.', { tone: 'success' }); },
    })),
    iconButton('trash', 'Delete session', () => removeSession(item)),
  );
}

/** Session list grouped by day with "show more". */
export function sessionsCard(sessions) {
  const labels = Array.from(new Set(sessions.map(labelOf)));
  const colorFor = (label) => `var(--series-${(labels.indexOf(label) % 6) + 1})`;
  const g = groupBy(sessions.slice().sort((a, b) => (b.time || '').localeCompare(a.time || '')), 'date');
  const dates = Object.keys(g).sort().reverse();
  let shown = 7;
  const body = h('div.fc-sessions');
  function paint() {
    if (!dates.length) {
      body.replaceChildren(emptyState({ icon: 'timer', title: 'No focus sessions yet', text: 'Start the timer — completed and stopped sessions are saved here automatically.' }));
      return;
    }
    body.replaceChildren(
      ...dates.slice(0, shown).map((d) => h('div.fc-day',
        h('div.fc-day-head',
          h('strong', relativeDay(d)),
          h('small', `${formatDuration(sum(g[d].map(minutes)))} · ${g[d].filter((x) => x.completed).length}/${g[d].length} completed`)),
        g[d].map((x) => sessionRow(x, colorFor)))),
      dates.length > shown ? button(`Show older (${dates.length - shown} more days)`, { variant: 'ghost', onClick: () => { shown += 7; paint(); } }) : null,
    );
  }
  paint();
  return card({ title: 'Sessions', subtitle: `${sessions.length} total · ${round(sum(sessions.map(minutes)) / 60, 1)} h`, icon: 'list',
    actions: button('Log session', { variant: 'soft', size: 'sm', icon: 'plus', onClick: logSessionDialog }) }, body);
}

// Mindfulness statistics, charts and session history.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { statTile, card, emptyState, iconButton, confirmDialog, toast, button, badge, formModal, field, input, select, textarea, ratingInput, row } from '../../core/ui.js';
import { barChart, ring, donut, hbars } from '../../core/charts.js';
import { today, lastNDays, formatDay, relativeDay, formatTime, toTime, WEEKDAYS_SHORT, fromKey } from '../../core/dates.js';
import { sum, mean, streaks, groupBy, round } from '../../core/stats.js';
import { store } from '../../core/store.js';
import { MOOD_LABELS, TYPE_LABELS, TYPE_ICONS } from './session.js';

const minutesOf = (x) => (Number(x.durationSec) || 0) / 60;

export function computeStats(sessions, goalMin) {
  const t = today();
  const byDate = groupBy(sessions, 'date');
  const dayMinutes = (k) => sum((byDate[k] || []).map(minutesOf));
  const goalDays = Object.keys(byDate).filter((k) => dayMinutes(k) >= goalMin);
  const week = lastNDays(7);
  const withMood = sessions.filter((x) => x.moodBefore && x.moodAfter);
  return {
    count: sessions.length,
    totalMin: sum(sessions.map(minutesOf)),
    todayMin: dayMinutes(t),
    weekMin: sum(week.map(dayMinutes)),
    practiceStreak: streaks(Object.keys(byDate)),
    goalStreak: streaks(goalDays),
    avgSessionMin: sessions.length ? sum(sessions.map(minutesOf)) / sessions.length : 0,
    moodShift: withMood.length ? mean(withMood.map((x) => x.moodAfter - x.moodBefore)) : null,
    moodSamples: withMood.length,
    dayMinutes,
  };
}

const fmtMin = (v) => (v >= 10 ? Math.round(v) : round(v, 1));

export function statsRow(st, goalMin) {
  const shift = st.moodShift;
  return h('div.mf-stats',
    h('div.mf-today.card',
      ring({ value: st.todayMin, max: goalMin, size: 112, stroke: 10, label: `${fmtMin(st.todayMin)}`, sublabel: `of ${goalMin} min` }),
      h('div.stack-sm',
        h('strong', st.todayMin >= goalMin ? 'Daily goal reached' : 'Today'),
        h('span.mf-muted', st.todayMin >= goalMin
          ? 'Nice work — every extra minute is a bonus.'
          : `${fmtMin(Math.max(0, goalMin - st.todayMin))} more minutes to reach your goal.`))),
    h('div.grid.grid-4.keep-2.mf-tiles',
      statTile({ label: 'Streak', value: st.practiceStreak.current, unit: st.practiceStreak.current === 1 ? 'day' : 'days', icon: 'flame', hint: `Best ${st.practiceStreak.longest}`, tone: st.practiceStreak.current ? 'warning' : undefined }),
      statTile({ label: 'This week', value: fmtMin(st.weekMin), unit: 'min', icon: 'calendar', hint: `Goal days streak ${st.goalStreak.current}` }),
      statTile({ label: 'All time', value: fmtMin(st.totalMin), unit: 'min', icon: 'clock', hint: `${st.count} session${st.count === 1 ? '' : 's'}` }),
      statTile({ label: 'Mood shift', value: shift == null ? '—' : `${shift > 0 ? '+' : ''}${round(shift, 1)}`, icon: 'smile',
        hint: st.moodSamples ? `Avg after − before (${st.moodSamples})` : 'Rate mood before & after', tone: shift > 0 ? 'success' : undefined })),
  );
}

export function minutesChartCard(st, goalMin, days = 14) {
  const keys = lastNDays(days);
  const values = keys.map((k) => round(st.dayMinutes(k), 1));
  const labels = keys.map((k) => (days <= 7 ? WEEKDAYS_SHORT[fromKey(k).getDay()] : String(fromKey(k).getDate())));
  const hit = values.filter((v) => v >= goalMin).length;
  return card({ title: 'Minutes per day', subtitle: `Last ${days} days · goal ${goalMin} min · hit ${hit}/${days}`, icon: 'barChart' },
    barChart({ labels, series: [{ name: 'Minutes', values }], goal: goalMin, height: 180, highlightLast: true, format: (v) => fmtMin(v || 0) }));
}

export function breakdownCard(sessions) {
  const recent = sessions.filter((x) => x.date >= lastNDays(30)[0]);
  if (!recent.length) {
    return card({ title: 'Practice mix', subtitle: 'Last 30 days', icon: 'chart' },
      h('p.mf-muted', 'Your mix of practices will appear here after a few sessions.'));
  }
  const byType = groupBy(recent, 'type');
  const items = Object.keys(TYPE_LABELS)
    .filter((t) => byType[t])
    .map((t) => ({ label: TYPE_LABELS[t], value: round(sum(byType[t].map(minutesOf)), 1) }));
  const byTech = groupBy(recent, 'technique');
  const top = Object.entries(byTech)
    .map(([label, list]) => ({ label, value: list.length }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);
  return card({ title: 'Practice mix', subtitle: 'Last 30 days', icon: 'chart' },
    donut({ items, size: 140, stroke: 18, centerLabel: Math.round(sum(items.map((i) => i.value))), centerSub: 'min' }),
    h('h4.mf-subhead', 'Most practised'),
    hbars({ items: top, format: (v) => `${v}×` }));
}

function moodText(v) {
  return v ? `${v} ${MOOD_LABELS[v - 1]}` : '—';
}

function editSession(item) {
  const types = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));
  formModal({
    title: 'Edit session',
    fields: [
      row(field('Date', input('date', { type: 'date', value: item.date, max: today(), required: true })),
        field('Time', input('time', { type: 'time', value: item.time || '' }))),
      row(field('Type', select('type', types, item.type)),
        field('Minutes', input('minutes', { type: 'number', min: 0.5, max: 600, step: 0.5, value: round(minutesOf(item), 1), required: true }))),
      field('Technique', input('technique', { value: item.technique || '', maxlength: 80 })),
      field('Mood before', ratingInput('moodBefore', item.moodBefore, { labels: MOOD_LABELS, symbols: ['1', '2', '3', '4', '5'] })),
      field('Mood after', ratingInput('moodAfter', item.moodAfter, { labels: MOOD_LABELS, symbols: ['1', '2', '3', '4', '5'] })),
      field('Note', textarea('note', { value: item.note || '', rows: 3, maxlength: 500 })),
    ],
    onSubmit: (v) => {
      if (!(v.minutes > 0)) return 'Enter a duration greater than zero.';
      store.update('meditations', item.id, {
        date: v.date,
        time: v.time || item.time,
        type: v.type,
        technique: v.technique.trim() || TYPE_LABELS[v.type],
        durationSec: Math.round(v.minutes * 60),
        moodBefore: v.moodBefore ? Number(v.moodBefore) : null,
        moodAfter: v.moodAfter ? Number(v.moodAfter) : null,
        note: v.note.trim(),
      });
      toast('Session updated.', { tone: 'success' });
    },
  });
}

/** Manually log a session done away from the app. */
export function logSessionDialog() {
  const types = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));
  formModal({
    title: 'Log a session',
    fields: [
      row(field('Date', input('date', { type: 'date', value: today(), max: today(), required: true })),
        field('Time', input('time', { type: 'time', value: toTime() }))),
      row(field('Type', select('type', types, 'meditation')),
        field('Minutes', input('minutes', { type: 'number', min: 0.5, max: 600, step: 0.5, value: 10, required: true }))),
      field('Technique', input('technique', { placeholder: 'e.g. Silent sitting, yoga nidra', maxlength: 80 })),
      field('Mood before', ratingInput('moodBefore', null, { labels: MOOD_LABELS, symbols: ['1', '2', '3', '4', '5'] })),
      field('Mood after', ratingInput('moodAfter', null, { labels: MOOD_LABELS, symbols: ['1', '2', '3', '4', '5'] })),
      field('Note', textarea('note', { rows: 3, maxlength: 500 })),
    ],
    onSubmit: (v) => {
      if (!(v.minutes > 0)) return 'Enter a duration greater than zero.';
      store.add('meditations', {
        date: v.date,
        time: v.time || toTime(),
        type: v.type,
        technique: v.technique.trim() || TYPE_LABELS[v.type],
        durationSec: Math.round(v.minutes * 60),
        moodBefore: v.moodBefore ? Number(v.moodBefore) : null,
        moodAfter: v.moodAfter ? Number(v.moodAfter) : null,
        note: v.note.trim(),
      });
      toast('Session logged.', { tone: 'success' });
    },
  });
}

async function deleteSession(item) {
  const ok = await confirmDialog({ title: 'Delete session?', message: `${item.technique || TYPE_LABELS[item.type]} on ${formatDay(item.date)} will be removed.`, confirmLabel: 'Delete', danger: true });
  if (!ok) return;
  store.remove('meditations', item.id);
  toast('Session deleted.', {
    action: { label: 'Undo', onClick: () => store.add('meditations', item) },
  });
}

function sessionRow(item) {
  const mins = minutesOf(item);
  const delta = item.moodBefore && item.moodAfter ? item.moodAfter - item.moodBefore : null;
  return h('div.mf-history-row',
    h('span.mf-history-icon', icon(TYPE_ICONS[item.type] || 'leaf', { size: 18 })),
    h('div.mf-history-main',
      h('div.mf-history-title', item.technique || TYPE_LABELS[item.type]),
      h('div.mf-history-meta',
        h('span', formatTime(item.time)),
        h('span', `${fmtMin(mins)} min`),
        h('span', TYPE_LABELS[item.type] || item.type),
        (item.moodBefore || item.moodAfter) && h('span', `Mood ${moodText(item.moodBefore)} → ${moodText(item.moodAfter)}`)),
      item.note && h('p.mf-history-note', item.note)),
    h('div.mf-history-actions',
      delta != null && badge(`${delta > 0 ? '+' : ''}${delta}`, delta > 0 ? 'success' : delta < 0 ? 'warning' : 'neutral'),
      iconButton('edit', 'Edit session', () => editSession(item)),
      iconButton('trash', 'Delete session', () => deleteSession(item))),
  );
}

/** History list grouped by day, with incremental "show more". */
export function historyCard(sessions, { limitDays = 10 } = {}) {
  let shown = limitDays;
  const body = h('div.mf-history');
  const sorted = sessions.slice().sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const groups = groupBy(sorted, 'date');
  const dates = Object.keys(groups).sort().reverse();

  function paint() {
    if (!dates.length) {
      body.replaceChildren(emptyState({ icon: 'leaf', title: 'No sessions yet', text: 'Finish a breathing exercise, guided meditation or timer session and it will be listed here.' }));
      return;
    }
    body.replaceChildren(
      ...dates.slice(0, shown).map((d) => h('div.mf-history-day',
        h('div.mf-history-date', h('strong', relativeDay(d)), h('small', `${fmtMin(sum(groups[d].map(minutesOf)))} min`)),
        groups[d].map(sessionRow))),
      dates.length > shown ? button(`Show more (${dates.length - shown} more days)`, { variant: 'ghost', onClick: () => { shown += limitDays; paint(); } }) : null,
    );
  }
  paint();
  return card({ title: 'History', subtitle: `${sessions.length} session${sessions.length === 1 ? '' : 's'}`, icon: 'list',
    actions: button('Log session', { variant: 'soft', size: 'sm', icon: 'plus', onClick: logSessionDialog }) }, body);
}

/** Count completions per technique title (used to badge the guided library). */
export function techniqueCounts(sessions) {
  const out = {};
  for (const x of sessions) if (x.technique) out[x.technique] = (out[x.technique] || 0) + 1;
  return out;
}

// Medication page sections: today's checklist, upcoming doses, adherence,
// calendar, medication list and history.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { store } from '../../core/store.js';
import { card, button, iconButton, badge, emptyState, statTile, progressBar, confirmDialog, toast, moreMenu, select, colorDot } from '../../core/ui.js';
import { hbars, barChart } from '../../core/charts.js';
import { today, addDays, formatTime, relativeDay, formatDay, formatMonth, startOfMonth, endOfMonth, addMonths, range, weekday, WEEKDAYS_SHORT, lastNDays, fromKey } from '../../core/dates.js';
import { groupBy } from '../../core/stats.js';
import {
  dosesFor, dayAdherence, adherenceLastDays, perMedAdherence, upcomingDoses, lowStock, stockInfo,
  takeDose, skipDose, undoDose, takeAll, deleteMed, doseText, daysText, sortedTimes,
} from './logic.js';
import { openMedForm, openRefill } from './form.js';

const STATUS = {
  taken: { label: 'Taken', tone: 'success' },
  skipped: { label: 'Skipped', tone: 'neutral' },
  missed: { label: 'Missed', tone: 'danger' },
  overdue: { label: 'Overdue', tone: 'warning' },
  due: { label: 'Due now', tone: 'accent' },
  upcoming: { label: 'Upcoming', tone: 'info' },
};

const medDot = (med) => h('span.md-dot', { style: { background: med.color || 'var(--accent)' } });

function pctTone(pct) {
  if (pct == null) return undefined;
  if (pct >= 90) return 'success';
  if (pct >= 70) return 'warning';
  return 'danger';
}

/* ------------------------------------------------------------ stats row */

export function statsRow(meds, logs) {
  const t = dayAdherence(meds, logs, today());
  const a7 = adherenceLastDays(meds, logs, 7);
  const a30 = adherenceLastDays(meds, logs, 30);
  const low = lowStock(meds);
  const loggedToday = t.taken + t.skipped;
  return h('div.grid.grid-4.keep-2',
    statTile({ label: 'Today', value: `${t.taken}/${t.scheduled}`, icon: 'checkCircle', hint: t.scheduled ? `${t.scheduled - loggedToday} still to log` : 'Nothing scheduled', tone: t.scheduled && t.taken === t.scheduled ? 'success' : undefined }),
    statTile({ label: '7-day adherence', value: a7.pct ?? '—', unit: a7.pct != null ? '%' : '', icon: 'calendar', hint: `${a7.taken} of ${a7.counted} doses`, tone: pctTone(a7.pct) }),
    statTile({ label: '30-day adherence', value: a30.pct ?? '—', unit: a30.pct != null ? '%' : '', icon: 'chart', hint: `${a30.missed} missed · ${a30.skipped} skipped`, tone: pctTone(a30.pct) }),
    statTile({ label: 'Low stock', value: low.length, icon: 'alert', hint: low.length ? low.map((x) => x.med.name).join(', ') : 'All stocked', tone: low.length ? 'danger' : undefined }),
  );
}

/* ------------------------------------------------------------ today */

function doseRow(dose) {
  const st = STATUS[dose.status];
  const { med, time, log, date } = dose;
  const actions = log
    ? [
      log.status === 'taken' && log.takenAt ? h('small.md-taken-at', `at ${formatTime(log.takenAt)}`) : null,
      button('Undo', { variant: 'ghost', size: 'sm', icon: 'refresh', onClick: () => undoDose(log) }),
    ]
    : [
      button('Skip', { variant: 'ghost', size: 'sm', onClick: () => skipDose(med, date, time) }),
      button('Take', { variant: 'primary', size: 'sm', icon: 'check', onClick: () => {
        takeDose(med, date, time);
        const info = stockInfo(store.get('meds', med.id) || med);
        if (info && info.low) toast(`${med.name} is running low (${info.stock} left).`, { tone: 'error' });
      } }),
    ];
  return h('div', { class: ['md-dose', `is-${dose.status}`], style: { '--med-color': med.color || 'var(--accent)' } },
    h('div.md-dose-time', h('strong', formatTime(time))),
    h('div.md-dose-main',
      h('div.md-dose-name', medDot(med), h('span', med.name)),
      h('div.md-dose-meta', doseText(med) || '—', med.instructions && h('span.md-dose-instr', med.instructions))),
    h('div.md-dose-status', badge(st.label, st.tone)),
    h('div.md-dose-actions', actions),
  );
}

export function scheduleCard(meds, logs, key, stepper) {
  const doses = dosesFor(meds, logs, key);
  const d = dayAdherence(meds, logs, key);
  const pending = doses.filter((x) => !x.log);
  const body = doses.length
    ? h('div.md-doses', doses.map(doseRow))
    : emptyState({ icon: 'pill', title: meds.length ? 'No doses scheduled' : 'No medications yet', text: meds.length ? 'Nothing is scheduled for this day.' : 'Add a medication or supplement to build your daily schedule.',
      action: meds.length ? null : button('Add medication', { variant: 'primary', icon: 'plus', onClick: () => openMedForm() }) });
  return card({
    title: key === today() ? "Today's schedule" : `Schedule · ${formatDay(key)}`,
    subtitle: doses.length ? `${d.taken} taken · ${d.skipped} skipped · ${doses.length - d.taken - d.skipped} not logged` : null,
    icon: 'list',
    actions: pending.length > 1 ? button('Take all', { variant: 'soft', size: 'sm', icon: 'check', onClick: () => {
      const n = takeAll(pending);
      toast(`Logged ${n} doses as taken.`, { tone: 'success' });
    } }) : null,
  },
  stepper,
  doses.length ? h('div.md-day-progress', progressBar(d.taken, doses.length, { label: 'Doses taken', tone: d.taken === doses.length ? 'success' : undefined, showValue: true })) : null,
  body);
}

export function upcomingCard(meds, logs) {
  const list = upcomingDoses(meds, logs, 6, 3);
  return card({ title: 'Coming up', icon: 'clock' },
    list.length
      ? h('ul.md-upcoming', list.map((d) => h('li',
        medDot(d.med),
        h('div.md-upcoming-main', h('strong', d.med.name), h('small', doseText(d.med))),
        h('span.md-upcoming-when', `${d.date === today() ? '' : relativeDay(d.date) + ' '}${formatTime(d.time)}`))))
      : h('p.md-muted', 'No more doses in the next few days.'));
}

export function lowStockCallout(meds) {
  const low = lowStock(meds);
  if (!low.length) return null;
  return h('div.callout.is-warning.md-low',
    icon('alert', { size: 18 }),
    h('div.md-low-body',
      h('strong', low.length === 1 ? 'Refill needed soon' : `${low.length} medications need a refill`),
      h('ul', low.map(({ med, info }) => h('li',
        h('span', `${med.name}: ${info.stock} left${info.daysLeft != null ? ` (about ${info.daysLeft} day${info.daysLeft === 1 ? '' : 's'})` : ''}`),
        button('Refill', { variant: 'ghost', size: 'sm', onClick: () => openRefill(med) }))))));
}

/* ------------------------------------------------------------ adherence & calendar */

export function adherenceCard(meds, logs, days) {
  const rows = perMedAdherence(meds, logs, days);
  const keys = lastNDays(days);
  const daily = keys.map((k) => dayAdherence(meds, logs, k).pct);
  const total = adherenceLastDays(meds, logs, days);
  return card({ title: `Adherence · last ${days} days`, subtitle: total.pct != null ? `${total.pct}% of ${total.counted} doses taken` : 'No doses due yet', icon: 'chart' },
    rows.length
      ? h('div.stack',
        barChart({
          labels: keys.map((k) => (days <= 7 ? WEEKDAYS_SHORT[fromKey(k).getDay()] : String(fromKey(k).getDate()))),
          series: [{ name: 'Adherence', values: daily.map((v) => v ?? 0) }],
          yMax: 100, height: 150, format: (v) => `${Math.round(v)}%`,
        }),
        h('h4.md-subhead', 'By medication'),
        hbars({ items: rows.map((r) => ({ label: r.med.name, value: r.pct ?? 0, color: r.med.color })), max: 100, format: (v) => `${v}%` }))
      : h('p.md-muted', 'Adherence appears once scheduled doses have passed.'));
}

/** Month calendar coloured by daily adherence. onPick(key) selects a day. */
export function calendarCard(meds, logs, monthKey, { onMonth, onPick }) {
  const first = startOfMonth(monthKey);
  const last = endOfMonth(monthKey);
  const weekStart = Number(store.getSettings().weekStart) || 0;
  const lead = (weekday(first) - weekStart + 7) % 7;
  const t = today();
  const headers = Array.from({ length: 7 }, (_, i) => h('span.md-cal-head', WEEKDAYS_SHORT[(i + weekStart) % 7]));
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('span.md-cal-cell.is-blank'));
  for (const key of range(first, last)) {
    const a = key > t ? null : dayAdherence(meds, logs, key);
    let level = 'none';
    if (a && a.counted) level = a.pct >= 100 ? 'full' : a.pct >= 50 ? 'partial' : 'low';
    else if (a && a.scheduled) level = 'pending';
    const title = a && a.scheduled ? `${formatDay(key)}: ${a.taken}/${a.scheduled} taken${a.missed ? `, ${a.missed} missed` : ''}` : formatDay(key);
    cells.push(h('button', {
      type: 'button',
      class: ['md-cal-cell', `lvl-${level}`, key === t && 'is-today', key > t && 'is-future'],
      title,
      'aria-label': title,
      onclick: () => onPick(key),
    }, h('span.md-cal-num', String(Number(key.slice(8)))),
    a && a.scheduled ? h('small.md-cal-frac', `${a.taken}/${a.scheduled}`) : null));
  }
  const canNext = startOfMonth(addMonths(first, 1)) <= t;
  const nextBtn = iconButton('chevronRight', 'Next month', () => onMonth(addMonths(first, 1)));
  nextBtn.disabled = !canNext;
  return card({ title: formatMonth(first), icon: 'calendar',
    actions: [iconButton('chevronLeft', 'Previous month', () => onMonth(addMonths(first, -1))), nextBtn] },
  h('div.md-cal', headers, cells),
  h('div.md-cal-legend',
    h('span', h('i.md-cal-swatch.lvl-full'), 'All taken'),
    h('span', h('i.md-cal-swatch.lvl-partial'), 'Some taken'),
    h('span', h('i.md-cal-swatch.lvl-low'), 'Mostly missed'),
    h('span', h('i.md-cal-swatch.lvl-none'), 'Nothing due')));
}

/* ------------------------------------------------------------ medication list */

async function confirmDelete(med) {
  const ok = await confirmDialog({ title: `Delete ${med.name}?`, message: 'This also removes its dose history. To keep the history, mark it inactive instead.', confirmLabel: 'Delete', danger: true });
  if (!ok) return;
  const logs = deleteMed(med);
  toast(`${med.name} deleted.`, {
    duration: 6000,
    action: { label: 'Undo', onClick: () => {
      store.add('meds', med);
      store.replaceAll('medLogs', [...store.list('medLogs'), ...logs]);
    } },
  });
}

function medCard(med) {
  const info = stockInfo(med);
  const inactive = med.active === false;
  const ended = med.endDate && med.endDate < today();
  return h('article', { class: ['md-med', inactive && 'is-inactive'], style: { '--med-color': med.color || 'var(--accent)' } },
    h('div.md-med-head',
      h('span.md-med-icon', icon('pill', { size: 18 })),
      h('div.md-med-title', h('h4', med.name), h('small', doseText(med) || 'No dose set')),
      moreMenu([
        { label: 'Edit', icon: 'edit', onClick: () => openMedForm(med) },
        { label: 'Refill stock', icon: 'plus', onClick: () => openRefill(med) },
        { label: inactive ? 'Resume' : 'Pause', icon: inactive ? 'play' : 'pause', onClick: () => store.update('meds', med.id, { active: inactive }) },
        { label: 'Delete', icon: 'trash', danger: true, onClick: () => confirmDelete(med) },
      ], `Actions for ${med.name}`)),
    h('div.cluster',
      inactive && badge('Paused', 'neutral'),
      ended && badge('Course ended', 'neutral'),
      info && info.low && badge('Low stock', 'danger')),
    h('dl.kv.md-med-kv',
      h('dt', 'Schedule'), h('dd', `${sortedTimes(med).map(formatTime).join(', ')}`),
      h('dt', 'Days'), h('dd', daysText(med.days)),
      h('dt', 'Course'), h('dd', `${med.startDate ? formatDay(med.startDate) : '—'}${med.endDate ? ` → ${formatDay(med.endDate)}` : ' → ongoing'}`),
      info && [h('dt', 'Stock'), h('dd', `${info.stock}${info.daysLeft != null ? ` · ~${info.daysLeft} days` : ''}`)]),
    info && info.threshold ? progressBar(info.stock, Math.max(info.stock, info.threshold * 3), { label: 'Stock level', tone: info.low ? 'danger' : 'success' }) : null,
    med.instructions && h('p.md-med-instr', icon('info', { size: 14 }), h('span', med.instructions)),
  );
}

export function medsListCard(meds) {
  const sorted = meds.slice().sort((a, b) => (a.active === false) - (b.active === false) || a.name.localeCompare(b.name));
  return card({ title: 'Medications & supplements', subtitle: `${meds.filter((m) => m.active !== false).length} active`, icon: 'pill',
    actions: button('Add', { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => openMedForm() }) },
  sorted.length
    ? h('div.md-meds', sorted.map(medCard))
    : emptyState({ icon: 'pill', title: 'No medications yet', text: 'Add what you take regularly — prescriptions, vitamins or supplements — to track doses and stock.',
      action: button('Add medication', { variant: 'primary', icon: 'plus', onClick: () => openMedForm() }) }));
}

/* ------------------------------------------------------------ history */

export function historyCard(meds, logs, filter, onFilter) {
  const from = addDays(today(), -59);
  const byId = new Map(meds.map((m) => [m.id, m]));
  const relevant = logs.filter((l) => l.date >= from && byId.has(l.medId) && (filter === 'all' || l.medId === filter));
  const g = groupBy(relevant, 'date');
  const dates = Object.keys(g).sort().reverse();
  const filterSel = select('medFilter', [{ value: 'all', label: 'All medications' }, ...meds.map((m) => ({ value: m.id, label: m.name }))], filter,
    { onChange: (e) => onFilter(e.target.value), className: 'md-filter' });
  return card({ title: 'History', subtitle: 'Last 60 days', icon: 'book', actions: filterSel },
    dates.length
      ? h('div.md-history', dates.map((d) => h('div.md-history-day',
        h('div.md-history-date', h('strong', relativeDay(d)), h('small', formatDay(d))),
        h('ul', g[d].sort((a, b) => a.time.localeCompare(b.time)).map((l) => {
          const med = byId.get(l.medId);
          return h('li',
            colorDot(med.color || 'var(--accent)', 10),
            h('span.md-history-name', med.name),
            h('span.md-history-time', `${formatTime(l.time)}${l.status === 'taken' && l.takenAt && l.takenAt !== l.time ? ` → ${formatTime(l.takenAt)}` : ''}`),
            badge(STATUS[l.status].label, STATUS[l.status].tone),
            iconButton('trash', 'Remove log entry', () => undoDose(l), { size: 16 }));
        })))))
      : emptyState({ icon: 'book', title: 'No doses logged', text: 'Doses you mark as taken or skipped will appear here.' }));
}

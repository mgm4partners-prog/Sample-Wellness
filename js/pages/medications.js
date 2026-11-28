// Medications: a personal log of medications and supplements with a daily
// dose checklist, adherence tracking, a calendar, stock levels and history.

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { store } from '../core/store.js';
import { pageHeader, tabs, button, dateStepper, segmented } from '../core/ui.js';
import { today, startOfMonth } from '../core/dates.js';
import { openMedForm } from './medications/form.js';
import { statsRow, scheduleCard, upcomingCard, lowStockCallout, adherenceCard, calendarCard, medsListCard, historyCard } from './medications/views.js';

const TABS = [
  { id: 'today', label: 'Schedule', icon: 'checkCircle' },
  { id: 'meds', label: 'Medications', icon: 'pill' },
  { id: 'adherence', label: 'Adherence', icon: 'calendar' },
  { id: 'history', label: 'History', icon: 'book' },
];

const view = { tab: 'today', date: today(), month: startOfMonth(today()), period: 7, filter: 'all' };

export default {
  id: 'medications',
  path: '/medications',
  title: 'Medications',
  icon: 'pill',
  section: 'Body',
  order: 35,
  nav: true,
  render(root, ctx) {
    if (ctx.query && TABS.some((t) => t.id === ctx.query.tab)) view.tab = ctx.query.tab;
    if (view.date > today()) view.date = today();

    ctx.setActions(button('Add medication', { variant: 'primary', icon: 'plus', size: 'sm', onClick: () => openMedForm() }));

    const meds = () => store.list('meds');
    const logs = () => store.list('medLogs');

    const disclaimer = h('div.callout.md-disclaimer', icon('info', { size: 18 }),
      h('p', h('strong', 'Personal log only. '),
        'This page helps you keep track of what you take. It is not medical advice and does not check doses or interactions — follow the guidance of your doctor or pharmacist.'));
    const statsSlot = h('div.md-stats');
    const lowSlot = h('div');
    const panel = h('div.md-panel');

    function renderTab() {
      const m = meds();
      const l = logs();
      if (view.tab === 'today') {
        const stepper = dateStepper(view.date, (k) => { view.date = k > today() ? today() : k; renderTab(); });
        panel.replaceChildren(h('div.md-today-grid',
          scheduleCard(m, l, view.date, stepper),
          h('div.md-side', upcomingCard(m, l), adherenceCard(m, l, 7))));
      } else if (view.tab === 'meds') {
        panel.replaceChildren(medsListCard(m));
      } else if (view.tab === 'adherence') {
        panel.replaceChildren(h('div.md-adherence-grid',
          calendarCard(m, l, view.month, {
            onMonth: (k) => { view.month = startOfMonth(k); renderTab(); },
            onPick: (k) => {
              if (k > today()) return;
              view.date = k;
              view.tab = 'today';
              renderAll();
            },
          }),
          h('div.stack',
            segmented([{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }], view.period,
              (v) => { view.period = Number(v); renderTab(); }, { name: 'md-period' }),
            adherenceCard(m, l, view.period))));
      } else {
        panel.replaceChildren(historyCard(m, l, view.filter, (f) => { view.filter = f; renderTab(); }));
      }
    }

    const tabsSlot = h('div.md-tabs');
    function renderAll() {
      const m = meds();
      const l = logs();
      statsSlot.replaceChildren(statsRow(m, l));
      lowSlot.replaceChildren(lowStockCallout(m) || '');
      tabsSlot.replaceChildren(tabs(TABS, view.tab, (id) => { view.tab = id; renderTab(); }));
      renderTab();
    }

    root.append(
      pageHeader('Medications', 'Keep track of doses, refills and consistency.'),
      disclaimer,
      statsSlot,
      lowSlot,
      tabsSlot,
      panel,
    );
    renderAll();

    // Several writes can happen in one action (a dose log plus a stock change), so batch re-renders.
    let queued = false;
    function scheduleRender() {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        const y = window.scrollY;
        renderAll();
        window.scrollTo(0, y);
      });
    }

    const offStore = store.subscribe((change) => {
      if (change.type === 'reset' || change.type === 'settings' || change.collection === 'meds' || change.collection === 'medLogs') scheduleRender();
    });

    // Statuses such as "due" and "overdue" depend on the clock, so refresh each minute.
    const clockTimer = setInterval(() => {
      if (!document.body.classList.contains('has-modal')) scheduleRender();
    }, 60000);

    return () => {
      offStore();
      clearInterval(clockTimer);
    };
  },
};

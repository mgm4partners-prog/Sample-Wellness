// Mindfulness: breathing exercises, guided meditations, an unguided timer,
// and progress tracking for the `meditations` collection.

import { h } from '../core/dom.js';
import { store } from '../core/store.js';
import { pageHeader, tabs, button } from '../core/ui.js';
import { createBreathing } from './mindfulness/breathing.js';
import { createGuided } from './mindfulness/guided.js';
import { createTimer } from './mindfulness/timer.js';
import { muteButton } from './mindfulness/sound.js';
import { computeStats, statsRow, minutesChartCard, breakdownCard, historyCard, logSessionDialog, techniqueCounts } from './mindfulness/insights.js';

const TABS = [
  { id: 'breathe', label: 'Breathe', icon: 'wind' },
  { id: 'guided', label: 'Guided', icon: 'leaf' },
  { id: 'timer', label: 'Timer', icon: 'timer' },
  { id: 'progress', label: 'Progress', icon: 'chart' },
];

const view = { tab: 'breathe' };

export default {
  id: 'mindfulness',
  path: '/mindfulness',
  title: 'Mindfulness',
  icon: 'wind',
  section: 'Mind',
  order: 22,
  nav: true,
  render(root, ctx) {
    if (ctx.query && TABS.some((t) => t.id === ctx.query.tab)) view.tab = ctx.query.tab;

    const sessions = () => store.list('meditations');
    const goal = () => Number(store.getSettings().mindfulMinutesGoal) || 10;

    const mute = muteButton();
    ctx.setActions(
      mute.el,
      button('Log session', { variant: 'soft', icon: 'plus', size: 'sm', onClick: logSessionDialog }),
    );

    const breathing = createBreathing();
    const guided = createGuided({ completedCounts: () => techniqueCounts(sessions()) });
    const timer = createTimer();

    const statsSlot = h('div.mf-stats-slot');
    const progressPanel = h('div.mf-progress');
    const panels = {
      breathe: h('div.mf-panel', breathing.el),
      guided: h('div.mf-panel', guided.el),
      timer: h('div.mf-panel', timer.el),
      progress: h('div.mf-panel', progressPanel),
    };

    function showTab(id) {
      view.tab = id;
      for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== id;
      if (id === 'progress') renderProgress();
    }

    function renderStats() {
      statsSlot.replaceChildren(statsRow(computeStats(sessions(), goal()), goal()));
    }

    function renderProgress() {
      const list = sessions();
      const st = computeStats(list, goal());
      progressPanel.replaceChildren(
        h('div.grid.grid-3',
          h('div.span-2', minutesChartCard(st, goal(), 14)),
          breakdownCard(list)),
        h('div.grid.grid-1', minutesChartCard(st, goal(), 30)),
        historyCard(list),
      );
    }

    root.append(
      pageHeader('Mindfulness', 'Breathe, meditate and notice how you feel.'),
      statsSlot,
      h('div.mf-tabs', tabs(TABS, view.tab, showTab)),
      Object.values(panels),
    );
    renderStats();
    showTab(view.tab);

    const unsubscribe = store.subscribe((change) => {
      const relevant = change.type === 'reset' || change.type === 'settings' || change.collection === 'meditations';
      if (!relevant) return;
      renderStats();
      guided.refresh();
      if (view.tab === 'progress') renderProgress();
    });

    return () => {
      unsubscribe();
      mute.dispose();
      breathing.destroy();
      guided.destroy();
      timer.destroy();
    };
  },
};

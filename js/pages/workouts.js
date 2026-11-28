// Workouts page: log, routines, exercise library, stats and live workout mode.
// The heavy lifting lives in js/pages/workouts/*; this module owns the page
// state, tab switching and the wiring between the pieces.

import { h, mount } from '../core/dom.js';
import { button, tabs, pageHeader, toast } from '../core/ui.js';
import { subscribe, getSettings, list } from '../core/store.js';
import { startOfWeek, addDays, today } from '../core/dates.js';
import { TABS, typeInfo } from './workouts/constants.js';
import { renderLogTab } from './workouts/log.js';
import { renderTemplatesTab, templateToExercises } from './workouts/templates.js';
import { renderLibraryTab, openExerciseDetail } from './workouts/library.js';
import { renderStatsTab } from './workouts/stats.js';
import { renderLive, loadLive, startLiveSession, clearLive } from './workouts/live.js';
import { openWorkoutEditor } from './workouts/editor.js';
import { openWorkoutDetail } from './workouts/detail.js';
import { newExerciseEntry } from './workouts/builder.js';

const VALID_TABS = new Set(TABS.map((t) => t.id));

/** Page state survives navigation within the session (filters, chosen tab). */
const viewState = {
  tab: 'log',
  logType: '',
  logQuery: '',
  logWeeks: 0,
  templateFilter: 'all',
  lib: { q: '', muscle: '', equipment: '', category: '', difficulty: '', logged: false, limit: 48 },
  statsRange: '12',
  statsTypeBy: 'count',
  statsMuscleBy: 'sets',
  rerender: () => {},
};

function weekSummary() {
  const settings = getSettings();
  const weekStart = Number(settings.weekStart ?? 1);
  const goal = Math.max(1, Number(settings.workoutGoalPerWeek) || 3);
  const from = startOfWeek(today(), weekStart);
  const to = addDays(from, 6);
  const count = list('workouts', (w) => w.date >= from && w.date <= to).length;
  if (count >= goal) return `${count} of ${goal} workouts this week. Weekly goal reached.`;
  return `${count} of ${goal} workouts this week.`;
}

export default {
  id: 'workouts',
  path: '/workouts',
  title: 'Workouts',
  icon: 'dumbbell',
  section: 'Body',
  order: 33,
  nav: true,
  render(root, ctx) {
    if (ctx.query.tab && VALID_TABS.has(ctx.query.tab)) viewState.tab = ctx.query.tab;

    let liveCleanup = null;
    const headerSlot = h('div');
    const tabsSlot = h('div');
    const body = h('div.wk-body');
    root.append(headerSlot, tabsSlot, body);

    /* ----- Shared handlers passed to the tab renderers ----- */

    const showExercise = (name) => openExerciseDetail(name, {
      onLog: (exName) => openWorkoutEditor({ type: 'strength', exercises: [newExerciseEntry(exName)] }, { onShowExercise: showExercise }),
      onStartLive: (exName) => beginLive({ type: 'strength', exercises: [newExerciseEntry(exName, { done: false })] }),
    });

    const newWorkout = (draft = {}) => openWorkoutEditor(draft, {
      onShowExercise: showExercise,
      onSaved: (rec) => toast(`${typeInfo(rec.type).label} logged`, { tone: 'success' }),
    });

    const openWorkout = (workout) => openWorkoutDetail(workout, {
      onShowExercise: showExercise,
      onStartLive: (w) => beginLive({ type: w.type, title: w.title, templateId: w.templateId, exercises: w.exercises || [] }),
    });

    function beginLive(seed) {
      if (loadLive()) {
        toast('A live workout is already running. Finish or discard it first.', { tone: 'info' });
      } else {
        startLiveSession(seed);
      }
      draw();
    }

    const startTemplate = (tpl) => beginLive({
      type: tpl.type,
      title: tpl.name,
      templateId: tpl.id,
      exercises: templateToExercises(tpl, { done: false }),
      plan: tpl.plan || [],
      restByExercise: Object.fromEntries((tpl.exercises || []).filter((e) => e.restSec).map((e) => [e.name, e.restSec])),
    });

    const logTemplate = (tpl) => newWorkout({
      type: tpl.type,
      title: tpl.name,
      templateId: tpl.id,
      durationMin: tpl.estMinutes || null,
      exercises: templateToExercises(tpl, { done: true }),
    });

    const handlers = {
      onNew: () => newWorkout(),
      onOpen: openWorkout,
      onBrowseRoutines: () => switchTab('templates'),
      onStart: startTemplate,
      onLog: logTemplate,
      onShowExercise: showExercise,
      onOpenExercise: showExercise,
    };

    /* ----- Rendering ----- */

    function switchTab(id) {
      viewState.tab = id;
      draw();
    }

    function drawHeader(isLive) {
      mount(headerSlot, pageHeader('Workouts', isLive ? 'Live workout in progress' : weekSummary()));
      ctx.setActions(
        !isLive && button('Start live', { variant: 'secondary', icon: 'play', onClick: () => beginLive({ type: 'strength' }) }),
        !isLive && button('Log workout', { variant: 'primary', icon: 'plus', onClick: () => newWorkout() }),
      );
    }

    function drawTab() {
      switch (viewState.tab) {
        case 'templates': renderTemplatesTab(body, viewState, handlers); break;
        case 'library': renderLibraryTab(body, viewState, handlers); break;
        case 'stats': renderStatsTab(body, viewState); break;
        default: renderLogTab(body, viewState, handlers);
      }
    }

    function draw() {
      if (liveCleanup) { liveCleanup(); liveCleanup = null; }
      const isLive = !!loadLive();
      drawHeader(isLive);
      if (isLive) {
        mount(tabsSlot);
        liveCleanup = renderLive(body, {
          onExit: () => { if (liveCleanup) { liveCleanup(); liveCleanup = null; } draw(); },
          onShowExercise: showExercise,
        }) || null;
        return;
      }
      mount(tabsSlot, tabs(TABS, viewState.tab, switchTab));
      drawTab();
    }

    viewState.rerender = draw;

    const unsubscribe = subscribe((change) => {
      if (change.type === 'reset') { clearLive(); draw(); return; }
      // Live mode keeps its own DOM state; only redraw the overview views.
      if (loadLive()) return;
      if (change.type === 'settings' || ['workouts', 'body'].includes(change.collection)) draw();
    });

    draw();

    return () => {
      unsubscribe();
      if (liveCleanup) liveCleanup();
      viewState.rerender = () => {};
    };
  },
};

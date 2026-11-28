// Focus: a Pomodoro timer whose state survives navigation, plus daily totals,
// a weekly chart, a labels breakdown and the list of saved focus sessions.

import { h, s, on } from '../core/dom.js';
import { store } from '../core/store.js';
import { pageHeader, card, button, iconButton, segmented, field, input, checkbox, toast, grid } from '../core/ui.js';
import { formatClock } from '../core/dates.js';
import * as engine from './focus/engine.js';
import { chime, finishChime, unlock, muteButton, stopAll } from './mindfulness/sound.js';
import { computeFocusStats, todayCard, statTiles, weeklyChartCard, labelsCard, sessionsCard, recentLabels, logSessionDialog } from './focus/insights.js';

const RING_R = 104;
const RING_C = 2 * Math.PI * RING_R;
const view = { period: '7' };

const PHASE_OPTIONS = Object.values(engine.PHASES).map((p) => ({ value: p.id, label: p.label }));

function phaseEndMessage(ended) {
  const last = ended[ended.length - 1];
  const focusDone = ended.filter((e) => e.phase === 'focus').length;
  if (last.phase === 'focus') {
    return `Focus block complete${focusDone > 1 ? ` (${focusDone} saved)` : ''}. Time for a ${last.next === 'long' ? 'long ' : ''}break.`;
  }
  return 'Break over — ready to focus?';
}

export default {
  id: 'focus',
  path: '/focus',
  title: 'Focus',
  icon: 'timer',
  section: 'Mind',
  order: 23,
  nav: true,
  render(root, ctx) {
    const baseTitle = document.title;
    const goal = () => Number(store.getSettings().focusMinutesGoal) || 60;
    const sessions = () => store.list('focusSessions');

    const mute = muteButton();
    ctx.setActions(mute.el, button('Log session', { variant: 'soft', icon: 'plus', size: 'sm', onClick: logSessionDialog }));

    /* ------------------------------------------------------------ timer */
    const ringValue = s('circle', { cx: 120, cy: 120, r: RING_R, class: 'fc-ring-value', fill: 'none', 'stroke-width': 12,
      'stroke-dasharray': RING_C, 'stroke-dashoffset': RING_C, 'stroke-linecap': 'round', transform: 'rotate(-90 120 120)' });
    const ringSvg = s('svg', { viewBox: '0 0 240 240', class: 'fc-ring-svg', 'aria-hidden': 'true' },
      s('circle', { cx: 120, cy: 120, r: RING_R, class: 'fc-ring-track', fill: 'none', 'stroke-width': 12 }), ringValue);
    const timeText = h('strong.fc-time', { role: 'timer', 'aria-live': 'off' });
    const phaseText = h('span.fc-phase-name');
    const statusText = h('small.fc-status');
    const roundDots = h('div.fc-rounds', { 'aria-label': 'Rounds' });
    const phaseSlot = h('div.fc-phase-switch');
    const controls = h('div.fc-controls');
    const interruptBtn = h('button.fc-interrupt', { type: 'button', onclick: () => engine.addInterruption(1) });
    const interruptUndo = iconButton('minus', 'Remove an interruption', () => engine.addInterruption(-1), { size: 16 });

    const labelList = h('datalist', { id: 'fc-label-options' });
    const labelInput = h('input.input', {
      type: 'text', name: 'label', maxlength: 60, placeholder: 'What are you working on?', list: 'fc-label-options',
      value: engine.getState().label, 'aria-label': 'Task label',
      oninput: (e) => engine.setLabel(e.target.value),
    });
    const labelChips = h('div.fc-label-chips');

    const timerCard = h('section.card.fc-timer',
      phaseSlot,
      h('div.fc-ring', ringSvg, h('div.fc-ring-center', phaseText, timeText, statusText)),
      roundDots,
      controls,
      h('div.fc-task', field('Task', labelInput), labelList, labelChips),
      h('div.fc-interrupt-row', interruptBtn, interruptUndo),
    );

    function renderLabelHelpers() {
      const labels = recentLabels(sessions());
      labelList.replaceChildren(...labels.map((l) => h('option', { value: l })));
      labelChips.replaceChildren(...labels.slice(0, 5).map((l) => h('button.chip', {
        type: 'button',
        onclick: () => { labelInput.value = l; engine.setLabel(l); },
      }, l)));
    }

    function renderControls() {
      const st = engine.getState();
      const nodes = [];
      if (st.status === 'running') nodes.push(button('Pause', { variant: 'secondary', icon: 'pause', size: 'lg', onClick: engine.pause }));
      else nodes.push(button(st.status === 'paused' ? 'Resume' : 'Start', { variant: 'primary', icon: 'play', size: 'lg', onClick: () => { unlock(); engine.start(); } }));
      nodes.push(iconButton('stop', st.phase === 'focus' ? 'Stop (saves if over a minute)' : 'Reset break', () => {
        const saved = engine.reset();
        if (saved) toast(`Saved ${saved.durationMin} min as stopped early.`, { tone: 'info' });
      }));
      nodes.push(iconButton('chevronRight', st.phase === 'focus' ? 'Skip to break' : 'Skip break', () => {
        const saved = engine.skip();
        if (saved) toast(`Saved ${saved.durationMin} min as stopped early.`, { tone: 'info' });
      }));
      nodes.push(iconButton('refresh', 'Restart set from round 1', () => {
        const saved = engine.restartSet();
        if (saved) toast(`Saved ${saved.durationMin} min as stopped early.`, { tone: 'info' });
      }));
      controls.replaceChildren(...nodes);

      phaseSlot.replaceChildren(segmented(PHASE_OPTIONS, st.phase, (v) => engine.setPhase(v), { name: 'fc-phase' }));
      phaseSlot.querySelectorAll('input').forEach((i) => { i.disabled = st.status !== 'idle'; });

      roundDots.replaceChildren(...Array.from({ length: st.config.rounds }, (_, i) => {
        const n = i + 1;
        const done = n < st.round || (n === st.round && st.phase !== 'focus');
        const current = n === st.round && st.phase === 'focus';
        return h('span', { class: ['fc-dot', done && 'is-done', current && 'is-current'], title: `Round ${n}` });
      }), h('small', `Round ${st.round} of ${st.config.rounds}`));

      interruptBtn.replaceChildren(`Interruptions: ${st.interruptions}`, h('span.fc-interrupt-plus', '+1'));
      interruptBtn.disabled = st.phase !== 'focus';
      interruptUndo.disabled = st.phase !== 'focus' || !st.interruptions;
      timerCard.dataset.phase = st.phase;
      timerCard.dataset.status = st.status;
    }

    function paintTime() {
      const st = engine.getState();
      const remaining = engine.remainingMs();
      const clock = formatClock(Math.ceil(remaining / 1000));
      timeText.textContent = clock;
      phaseText.textContent = engine.PHASES[st.phase].label;
      statusText.textContent = st.status === 'running' ? 'Running' : st.status === 'paused' ? 'Paused' : 'Ready';
      ringValue.setAttribute('stroke-dashoffset', RING_C * (1 - engine.progress()));
      document.title = st.status === 'idle' ? baseTitle : `${clock} · ${engine.PHASES[st.phase].short}${st.status === 'paused' ? ' (paused)' : ''}`;
    }

    /* ------------------------------------------------------------ settings */
    const settingsForm = h('form.fc-settings');
    function renderSettings() {
      const c = engine.getState().config;
      const num = (name, label, min, max, hint) => field(label, input(name, { type: 'number', min, max, value: c[name], required: true }), { hint });
      settingsForm.replaceChildren(
        h('div.fc-settings-grid',
          num('focusMin', 'Focus (min)', 1, 180),
          num('shortMin', 'Short break', 1, 60),
          num('longMin', 'Long break', 1, 90),
          num('rounds', 'Rounds', 1, 12, 'Before a long break')),
        h('div.cluster.fc-settings-checks',
          checkbox('autoBreaks', 'Start breaks automatically', c.autoBreaks),
          checkbox('autoFocus', 'Start focus after breaks', c.autoFocus)),
        h('div.cluster',
          [[25, 5, 15], [50, 10, 20], [90, 15, 30]].map(([f, sb, lb]) => button(`${f}/${sb}`, {
            variant: 'ghost', size: 'sm', title: `${f} min focus, ${sb} min break, ${lb} min long break`,
            onClick: () => { engine.setConfig({ focusMin: f, shortMin: sb, longMin: lb }); renderSettings(); },
          })),
          button('Defaults', { variant: 'ghost', size: 'sm', icon: 'refresh', onClick: () => { engine.setConfig({ ...engine.DEFAULT_CONFIG }); renderSettings(); } })),
      );
    }
    settingsForm.addEventListener('change', (e) => {
      const el = e.target;
      if (!el.name) return;
      if (el.type === 'checkbox') engine.setConfig({ [el.name]: el.checked });
      else if (el.value !== '' && el.checkValidity()) engine.setConfig({ [el.name]: Number(el.value) });
      else el.reportValidity();
    });
    settingsForm.addEventListener('submit', (e) => e.preventDefault());

    /* ------------------------------------------------------------ stats */
    const todaySlot = h('div.fc-today-slot');
    const tilesSlot = h('div');
    const chartSlot = h('div');
    const labelsSlot = h('div');
    const listSlot = h('div');

    function renderStats() {
      const list = sessions();
      const st = computeFocusStats(list, goal());
      todaySlot.replaceChildren(todayCard(st, goal()));
      tilesSlot.replaceChildren(statTiles(st));
      chartSlot.replaceChildren(weeklyChartCard(list, goal()));
      renderLabels(list);
      listSlot.replaceChildren(sessionsCard(list));
      renderLabelHelpers();
    }
    function renderLabels(list = sessions()) {
      labelsSlot.replaceChildren(labelsCard(list, view.period, (p) => { view.period = p; renderLabels(); }));
    }

    root.append(
      pageHeader('Focus', 'Work in focused blocks with regular breaks.'),
      h('div.fc-top',
        timerCard,
        h('div.fc-side',
          todaySlot,
          card({ title: 'Timer settings', icon: 'settings', className: 'fc-settings-card' }, settingsForm))),
      h('div.fc-tiles', tilesSlot),
      grid(2, chartSlot, labelsSlot),
      h('div.fc-list', listSlot),
    );

    /* ------------------------------------------------------------ wiring */
    function onPhaseEnd(ended) {
      const last = ended[ended.length - 1];
      if (last.phase === 'focus') finishChime();
      else chime({ freq: 660, duration: 1.4, volume: 0.16 });
      toast(phaseEndMessage(ended), { tone: last.phase === 'focus' ? 'success' : 'info', duration: 5000 });
    }

    // Settle phases that ended while this page was closed — before subscribing, so no stale chime plays.
    const missed = engine.sync();
    if (missed.length) toast(`While you were away: ${phaseEndMessage(missed)}`, { tone: 'info', duration: 5000 });

    const offEngine = engine.onEngine((evt) => {
      if (evt.type === 'phase-end') onPhaseEnd(evt.ended);
      renderControls();
      paintTime();
    });

    const offKeys = on(document, 'keydown', (e) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t.closest('input, textarea, select, button, [contenteditable="true"], .modal')) return;
      if (document.body.classList.contains('has-modal')) return;
      e.preventDefault();
      unlock();
      engine.toggle();
    });

    renderSettings();
    renderControls();
    paintTime();
    renderStats();

    const loop = setInterval(() => {
      engine.sync();
      paintTime();
    }, 250);

    const offStore = store.subscribe((change) => {
      if (change.type === 'reset' || change.type === 'settings' || change.collection === 'focusSessions') renderStats();
    });

    return () => {
      clearInterval(loop);
      offEngine();
      offKeys();
      offStore();
      mute.dispose();
      stopAll();
      document.title = baseTitle;
    };
  },
};

// Live workout mode: elapsed timer, rest timer between sets, set check-off.
// The in-progress session is kept in localStorage so it survives navigation
// and reloads until it is finished or discarded.

import { h, mount } from '../../core/dom.js';
import { button, iconButton, card, progressBar, toast, confirmDialog, badge } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { setting, updateSettings } from '../../core/store.js';
import { toKey, toTime, formatClock } from '../../core/dates.js';
import { ring } from '../../core/charts.js';
import { LIVE_STORAGE_KEY, DEFAULT_REST_SEC, REST_STEP_SEC, SETTINGS_REST, typeInfo } from './constants.js';
import { createBuilder, cleanExercises } from './builder.js';
import { suggestTitle } from './calc.js';
import { openWorkoutEditor } from './editor.js';
import { openSaveTemplateDialog } from './templates.js';

/* ---------------------------------------------------------------- Persistence */

export function loadLive() {
  try {
    const raw = localStorage.getItem(LIVE_STORAGE_KEY);
    const session = raw ? JSON.parse(raw) : null;
    return session && session.startedAt ? session : null;
  } catch {
    return null;
  }
}

export function saveLive(session) {
  try {
    localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(session));
  } catch (err) {
    console.warn('Live workout could not be saved', err);
  }
}

export function clearLive() {
  try {
    localStorage.removeItem(LIVE_STORAGE_KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

export function defaultRestSec() {
  return Number(setting(SETTINGS_REST)) || DEFAULT_REST_SEC;
}

/**
 * Start a new live session.
 * seed = { type, title, templateId, exercises, plan, restByExercise }
 */
export function startLiveSession(seed = {}) {
  const session = {
    startedAt: Date.now(),
    pausedAt: null,
    pausedMs: 0,
    type: seed.type || 'strength',
    title: seed.title || '',
    templateId: seed.templateId || null,
    exercises: (seed.exercises || []).map((ex) => ({
      name: ex.name,
      sets: (ex.sets || []).map((st) => ({ reps: st.reps ?? null, weightKg: st.weightKg ?? null, done: false })),
    })),
    plan: seed.plan || [],
    planDone: (seed.plan || []).map(() => false),
    restByExercise: seed.restByExercise || {},
    restSec: defaultRestSec(),
    rest: null,
  };
  saveLive(session);
  return session;
}

export function elapsedMs(session, now = Date.now()) {
  const end = session.pausedAt || now;
  return Math.max(0, end - session.startedAt - (session.pausedMs || 0));
}

export function liveProgress(session) {
  const sets = session.exercises.flatMap((ex) => ex.sets);
  const done = sets.filter((st) => st.done === true).length;
  return { done, total: sets.length };
}

/* ---------------------------------------------------------------- Feedback */

let audioCtx = null;

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    const t0 = audioCtx.currentTime;
    [0, 0.22].forEach((offset) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.18);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.2);
    });
  } catch {
    /* audio is optional */
  }
  if (navigator.vibrate) navigator.vibrate([180, 80, 180]);
}

/* ---------------------------------------------------------------- View */

/**
 * Render live mode into `container`. Returns a cleanup function.
 * handlers = { onExit(), onShowExercise(name) }
 */
export function renderLive(container, { onExit, onShowExercise } = {}) {
  let session = loadLive();
  if (!session) {
    onExit();
    return () => {};
  }
  const t = typeInfo(session.type);
  const persist = () => saveLive(session);

  /* ----- Elapsed timer ----- */
  const clockEl = h('div.wk-live-clock', { 'aria-live': 'off' }, formatClock(elapsedMs(session) / 1000));
  const pauseBtn = button('', { variant: 'secondary', icon: session.pausedAt ? 'play' : 'pause', attrs: { 'aria-label': 'Pause timer' }, onClick: togglePause });
  const progressSlot = h('div.wk-live-progress');

  function togglePause() {
    if (session.pausedAt) {
      session.pausedMs += Date.now() - session.pausedAt;
      session.pausedAt = null;
    } else {
      session.pausedAt = Date.now();
    }
    persist();
    mount(pauseBtn, icon(session.pausedAt ? 'play' : 'pause', { size: 18 }));
    pauseBtn.setAttribute('aria-label', session.pausedAt ? 'Resume timer' : 'Pause timer');
    clockEl.classList.toggle('is-paused', !!session.pausedAt);
  }

  function renderProgress() {
    const { done, total } = liveProgress(session);
    mount(progressSlot,
      h('div.between.text-sm', h('span.muted', 'Sets completed'), h('strong.tabular', `${done} / ${total}`)),
      progressBar(done, total || 1, { label: 'Sets completed', tone: total && done === total ? 'success' : undefined }));
  }

  /* ----- Rest timer ----- */
  const restSlot = h('div.wk-rest');

  function startRest(seconds) {
    session.rest = { endsAt: Date.now() + seconds * 1000, durationSec: seconds };
    persist();
    renderRest();
  }

  function adjustRest(delta) {
    if (session.rest) {
      session.rest.endsAt += delta * 1000;
      session.rest.durationSec = Math.max(5, session.rest.durationSec + delta);
    } else {
      session.restSec = Math.max(15, Math.min(600, session.restSec + delta));
      updateSettings({ [SETTINGS_REST]: session.restSec });
    }
    persist();
    renderRest();
  }

  function stopRest() {
    session.rest = null;
    persist();
    renderRest();
  }

  function renderRest() {
    if (session.rest) {
      const left = Math.max(0, Math.ceil((session.rest.endsAt - Date.now()) / 1000));
      mount(restSlot,
        h('div.wk-rest-active',
          ring({ value: left, max: session.rest.durationSec, size: 92, stroke: 8, label: formatClock(left), sublabel: 'rest' }),
          h('div.wk-rest-controls',
            h('strong', 'Resting'),
            h('span.muted.text-sm', 'Breathe, sip water, get ready for the next set.'),
            h('div.cluster',
              button(`-${REST_STEP_SEC}s`, { variant: 'secondary', size: 'sm', onClick: () => adjustRest(-REST_STEP_SEC) }),
              button(`+${REST_STEP_SEC}s`, { variant: 'secondary', size: 'sm', onClick: () => adjustRest(REST_STEP_SEC) }),
              button('Skip', { variant: 'ghost', size: 'sm', icon: 'stop', onClick: stopRest })))));
      restSlot.classList.add('is-active');
    } else {
      restSlot.classList.remove('is-active');
      mount(restSlot,
        h('div.wk-rest-idle',
          h('span.wk-rest-icon', icon('timer', { size: 18 })),
          h('div.wk-rest-label', h('strong', 'Rest timer'), h('span.muted.text-sm', 'Starts when you tick a set')),
          h('div.cluster.wk-rest-adjust',
            iconButton('minus', 'Shorter rest', () => adjustRest(-REST_STEP_SEC), { size: 16 }),
            h('span.tabular.wk-rest-default', formatClock(session.restSec)),
            iconButton('plus', 'Longer rest', () => adjustRest(REST_STEP_SEC), { size: 16 }),
            button('Start', { variant: 'soft', size: 'sm', icon: 'play', onClick: () => startRest(session.restSec) }))));
    }
  }

  function tickRest() {
    if (!session.rest) return;
    const left = Math.ceil((session.rest.endsAt - Date.now()) / 1000);
    if (left <= 0) {
      session.rest = null;
      persist();
      renderRest();
      beep();
      toast('Rest over. Time for the next set!', { tone: 'info' });
      return;
    }
    const label = restSlot.querySelector('.ring-label');
    const value = restSlot.querySelector('.ring-value');
    if (label) label.textContent = formatClock(left);
    if (value) {
      const c = Number(value.getAttribute('stroke-dasharray'));
      value.setAttribute('stroke-dashoffset', String(c * (1 - left / session.rest.durationSec)));
    }
  }

  /* ----- Builder ----- */
  const builder = createBuilder({
    exercises: session.exercises,
    mode: 'live',
    date: toKey(new Date(session.startedAt)),
    onShowExercise,
    onChange: (state) => {
      session.exercises = state;
      persist();
      renderProgress();
    },
    onSetComplete: (ex) => {
      const rest = Number(session.restByExercise[ex.name]) || session.restSec;
      if (rest > 0) startRest(rest);
    },
  });

  /* ----- Plan checklist ----- */
  function planSection() {
    if (!session.plan.length) return null;
    return card({ title: 'Plan', icon: 'list' },
      h('ol.wk-plan-check', session.plan.map((step, i) => h('li',
        h('label.check',
          h('input', {
            type: 'checkbox',
            checked: !!session.planDone[i],
            onchange: (e) => { session.planDone[i] = e.target.checked; persist(); },
          }),
          h('span', step))))));
  }

  /* ----- Finish / discard ----- */
  function finish() {
    const exercises = cleanExercises(session.exercises);
    const minutes = Math.max(1, Math.round(elapsedMs(session) / 60000));
    const start = new Date(session.startedAt);
    const planNote = session.plan.length
      ? `Plan: ${session.planDone.filter(Boolean).length}/${session.plan.length} steps completed.`
      : '';
    const undone = session.exercises.reduce((a, ex) => a + ex.sets.filter((st) => st.done !== true).length, 0);
    openWorkoutEditor({
      type: session.type,
      title: session.title || suggestTitle(session.type, exercises, toTime(start)),
      date: toKey(start),
      time: toTime(start),
      durationMin: minutes,
      intensity: 3,
      exercises: session.exercises,
      templateId: session.templateId,
      note: planNote,
    }, {
      heading: 'Finish workout',
      submitLabel: 'Save workout',
      onShowExercise,
      onSaved: () => {
        clearLive();
        onExit();
      },
    });
    if (undone) toast(`${undone} set${undone === 1 ? ' is' : 's are'} not ticked and won't count toward stats.`, { tone: 'info', duration: 4500 });
  }

  async function discard() {
    const ok = await confirmDialog({
      title: 'Discard this workout?',
      message: 'The timer and all sets from this session will be lost.',
      confirmLabel: 'Discard',
      danger: true,
    });
    if (!ok) return;
    clearLive();
    toast('Live workout discarded');
    onExit();
  }

  const titleInput = h('input.input.wk-live-title', {
    value: session.title,
    placeholder: suggestTitle(session.type, session.exercises),
    maxlength: 80,
    'aria-label': 'Workout title',
    oninput: (e) => { session.title = e.target.value; persist(); },
  });

  mount(container,
    h('div.wk-live',
      h('section.card.wk-live-head', { style: { '--wk-type-color': t.color } },
        h('div.wk-live-top',
          h('span.wk-type-icon.is-lg', icon(t.icon, { size: 22 })),
          h('div.wk-live-titlebox', badge(`Live · ${t.label}`, 'accent'), titleInput),
          h('div.wk-live-timer', clockEl, pauseBtn)),
        progressSlot,
        h('div.wk-live-actions',
          button('Discard', { variant: 'ghost', icon: 'trash', onClick: discard }),
          button('Save as routine', { variant: 'ghost', icon: 'copy', onClick: () => openSaveTemplateDialog({ title: session.title, type: session.type, exercises: session.exercises }) }),
          h('span.spacer'),
          button('Finish', { variant: 'primary', icon: 'checkCircle', onClick: finish }))),
      restSlot,
      planSection(),
      h('section.wk-live-builder', builder.el)));

  clockEl.classList.toggle('is-paused', !!session.pausedAt);
  renderProgress();
  renderRest();

  const timer = setInterval(() => {
    clockEl.textContent = formatClock(elapsedMs(session) / 1000);
    tickRest();
  }, 1000);

  return () => clearInterval(timer);
}

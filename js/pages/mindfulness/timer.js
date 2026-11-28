// Unguided meditation timer with a settling-in countdown, interval bells and
// an optional open-ended (count-up) mode.

import { h, s } from '../../core/dom.js';
import { button, chip, field, select, input } from '../../core/ui.js';
import { formatClock } from '../../core/dates.js';
import { clamp } from '../../core/stats.js';
import { createClock, ticker } from './clock.js';
import { bell, chime, unlock, stopAll } from './sound.js';
import { moodPicker, saveSessionDialog, TYPE_LABELS } from './session.js';

const PRESETS = [3, 5, 10, 15, 20, 30, 45, 60];
const INTERVALS = [
  { value: 0, label: 'No interval bells' },
  { value: 60, label: 'Every minute' },
  { value: 120, label: 'Every 2 minutes' },
  { value: 180, label: 'Every 3 minutes' },
  { value: 300, label: 'Every 5 minutes' },
  { value: 600, label: 'Every 10 minutes' },
  { value: 900, label: 'Every 15 minutes' },
];
const SETTLE = [
  { value: 0, label: 'None' },
  { value: 10, label: '10 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
];
const TYPES = ['meditation', 'body-scan', 'sleep'];

const prefs = { minutes: 10, openEnded: false, interval: 0, settle: 10, type: 'meditation' };

const RING_R = 92;
const RING_C = 2 * Math.PI * RING_R;

export function createTimer() {
  const clock = createClock();
  let status = 'idle';        // idle | running | paused
  let loop = null;
  let lastBell = 0;
  let settledRung = false;
  let startedAt = null;
  const mood = moodPicker('Mood before', null);

  const ringValue = s('circle', { cx: 110, cy: 110, r: RING_R, class: 'mf-ring-value', fill: 'none', 'stroke-width': 10,
    'stroke-dasharray': RING_C, 'stroke-dashoffset': RING_C, 'stroke-linecap': 'round', transform: 'rotate(-90 110 110)' });
  const ringSvg = s('svg', { viewBox: '0 0 220 220', class: 'mf-ring-svg', 'aria-hidden': 'true' },
    s('circle', { cx: 110, cy: 110, r: RING_R, class: 'mf-ring-track', fill: 'none', 'stroke-width': 10 }),
    ringValue);
  const bigTime = h('strong.mf-ring-time', formatClock(prefs.minutes * 60));
  const subText = h('small.mf-ring-sub', 'Ready when you are');
  const controls = h('div.mf-controls');
  const setupBox = h('div.mf-timer-setup.stack');

  const el = h('div.mf-timer',
    h('div.mf-timer-stage.card',
      h('div.mf-ring', ringSvg, h('div.mf-ring-center', bigTime, subText)),
      controls),
    setupBox);

  function renderSetup() {
    const customInput = input('custom', { type: 'number', min: 1, max: 240, value: PRESETS.includes(prefs.minutes) ? '' : prefs.minutes, placeholder: 'Custom' });
    customInput.addEventListener('change', () => {
      const v = Number(customInput.value);
      if (v >= 1) { prefs.minutes = clamp(Math.round(v), 1, 240); prefs.openEnded = false; renderSetup(); paintIdle(); }
    });
    const interval = select('interval', INTERVALS, prefs.interval, { onChange: (e) => { prefs.interval = Number(e.target.value); } });
    const settle = select('settle', SETTLE, prefs.settle, { onChange: (e) => { prefs.settle = Number(e.target.value); paintIdle(); } });
    const type = select('type', TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] })), prefs.type, { onChange: (e) => { prefs.type = e.target.value; } });
    setupBox.replaceChildren(
      h('h3.section-title', 'Duration'),
      h('div.cluster',
        PRESETS.map((m) => chip(`${m} min`, { active: !prefs.openEnded && prefs.minutes === m, onClick: () => { prefs.minutes = m; prefs.openEnded = false; renderSetup(); paintIdle(); } })),
        chip('Open-ended', { active: prefs.openEnded, onClick: () => { prefs.openEnded = true; renderSetup(); paintIdle(); } })),
      h('div.mf-timer-custom', field('Custom minutes', customInput)),
      h('div.form-row', field('Interval bells', interval), field('Settle-in time', settle)),
      field('Session type', type),
      mood.el,
    );
    setupBox.querySelectorAll('input, select, button').forEach((c) => { c.disabled = status !== 'idle'; });
  }

  function renderControls() {
    el.classList.toggle('is-active', status !== 'idle');
    const nodes = [];
    if (status === 'idle') {
      nodes.push(button('Start', { variant: 'primary', icon: 'play', size: 'lg', onClick: start }));
    } else {
      nodes.push(status === 'running'
        ? button('Pause', { icon: 'pause', onClick: pause })
        : button('Resume', { variant: 'primary', icon: 'play', onClick: resume }));
      nodes.push(button('End', { variant: 'ghost', icon: 'stop', onClick: () => finish(false) }));
    }
    controls.replaceChildren(...nodes);
  }

  function paintIdle() {
    bigTime.textContent = prefs.openEnded ? '00:00' : formatClock(prefs.minutes * 60);
    subText.textContent = prefs.openEnded ? 'Open-ended session' : 'Ready when you are';
    ringValue.setAttribute('stroke-dashoffset', RING_C);
  }

  function totalSec() {
    return prefs.openEnded ? null : prefs.minutes * 60;
  }

  function tick() {
    const raw = clock.elapsed();
    if (raw < prefs.settle) {
      bigTime.textContent = String(Math.ceil(prefs.settle - raw));
      subText.textContent = 'Settling in…';
      ringValue.setAttribute('stroke-dashoffset', RING_C * (raw / prefs.settle));
      return;
    }
    if (!settledRung) {
      settledRung = true;
      bell({ freq: 196, duration: 6 });
    }
    const elapsed = raw - prefs.settle;
    const total = totalSec();
    if (total != null && elapsed >= total) {
      finish(true);
      return;
    }
    if (prefs.interval) {
      const n = Math.floor(elapsed / prefs.interval);
      if (n > lastBell) {
        lastBell = n;
        if (total == null || elapsed < total - 5) chime({ freq: 392, duration: 2.5, volume: 0.14 });
      }
    }
    if (total == null) {
      bigTime.textContent = formatClock(elapsed);
      subText.textContent = status === 'paused' ? 'Paused' : 'Elapsed';
      ringValue.setAttribute('stroke-dashoffset', RING_C * (1 - (elapsed % 60) / 60));
    } else {
      bigTime.textContent = formatClock(total - elapsed);
      subText.textContent = status === 'paused' ? 'Paused' : `of ${formatClock(total)}`;
      ringValue.setAttribute('stroke-dashoffset', RING_C * (1 - elapsed / total));
    }
  }

  function start() {
    unlock();
    startedAt = new Date();
    clock.reset();
    clock.start();
    status = 'running';
    lastBell = 0;
    settledRung = prefs.settle === 0;
    if (settledRung) bell({ freq: 196, duration: 6 });
    loop = ticker(tick, 250);
    renderControls();
    renderSetup();
    tick();
  }

  function pause() {
    if (status !== 'running') return;
    clock.pause();
    loop && loop.stop();
    loop = null;
    status = 'paused';
    tick();
    renderControls();
  }

  function resume() {
    if (status !== 'paused') return;
    unlock();
    clock.start();
    status = 'running';
    loop = ticker(tick, 250);
    renderControls();
  }

  function finish(completed) {
    const meditated = Math.max(0, clock.elapsed() - prefs.settle);
    const total = totalSec();
    loop && loop.stop();
    loop = null;
    clock.reset();
    status = 'idle';
    if (completed) bell({ freq: 196, duration: 7, volume: 0.26 });
    renderControls();
    renderSetup();
    paintIdle();
    const technique = total == null ? 'Unguided (open-ended)' : `Unguided ${prefs.minutes} min`;
    saveSessionDialog({ type: prefs.type, technique, durationSec: total == null ? meditated : Math.min(meditated, total), moodBefore: mood.value, startedAt });
    mood.set(null);
  }

  function destroy() {
    loop && loop.stop();
    loop = null;
    clock.reset();
    status = 'idle';
    stopAll();
  }

  renderSetup();
  renderControls();
  paintIdle();

  return { el, destroy, get busy() { return status !== 'idle'; } };
}

// Animated breathing exercise: an orb that expands and contracts with the
// phases of the chosen pattern. All timing is derived from a timestamp clock.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, segmented, progressBar, badge } from '../../core/ui.js';
import { formatClock } from '../../core/dates.js';
import { BREATHING_PATTERNS, BREATHING_DURATIONS, cycleSeconds, breathsPerMinute, getPattern } from '../../data/breathing.js';
import { createClock, ticker } from './clock.js';
import { phaseTone, finishChime, unlock, stopAll } from './sound.js';
import { moodPicker, saveSessionDialog } from './session.js';

const EMPTY_SCALE = 0.5;

// Remember the last choices while the app is open.
const prefs = { patternId: 'box', minutes: 3 };

/** Locate the phase for an elapsed time. */
function position(pattern, elapsedSec) {
  const cycleLen = cycleSeconds(pattern);
  const cycle = Math.floor(elapsedSec / cycleLen);
  let t = elapsedSec - cycle * cycleLen;
  for (let i = 0; i < pattern.phases.length; i++) {
    const p = pattern.phases[i];
    if (t < p.sec) return { cycle, index: i, phase: p, remaining: p.sec - t };
    t -= p.sec;
  }
  const last = pattern.phases.length - 1;
  return { cycle, index: last, phase: pattern.phases[last], remaining: 0 };
}

export function createBreathing() {
  const clock = createClock();
  let pattern = getPattern(prefs.patternId);
  let targetCycles = 0;
  let status = 'idle';          // idle | running | paused
  let lastKey = null;           // cycle:index of the phase currently animated
  let loop = null;
  let startedAt = null;

  const mood = moodPicker('Mood before', null);

  /* ---------- stage ---------- */
  const orb = h('div.mf-orb');
  const phaseLabel = h('div.mf-orb-label', 'Ready');
  const phaseCount = h('div.mf-orb-count', '');
  const stage = h('div.mf-orb-wrap', { 'aria-hidden': 'true' },
    h('div.mf-orb-guide'), h('div.mf-orb-guide.is-inner'), orb,
    h('div.mf-orb-text', phaseLabel, phaseCount));
  const live = h('p.mf-sr', { 'aria-live': 'polite' });
  const cyclesText = h('span', '');
  const remainText = h('span', '');
  const progressWrap = h('div.mf-breath-progress');
  const controls = h('div.mf-controls');

  /* ---------- setup ---------- */
  const patternList = h('div.mf-pattern-list', { role: 'listbox', 'aria-label': 'Breathing pattern' });
  const info = h('div.mf-pattern-info');
  const durationSeg = h('div');
  const setup = h('div.mf-breath-setup.stack',
    h('h3.section-title', 'Pattern'),
    patternList,
    info,
    h('div.stack-sm', h('span.field-label', 'Session length'), durationSeg),
    mood.el,
  );

  const el = h('div.mf-breath',
    h('div.mf-breath-stage.card',
      stage,
      live,
      h('div.mf-breath-meta', cyclesText, remainText),
      progressWrap,
      controls),
    setup,
  );

  function renderPatterns() {
    patternList.replaceChildren(...BREATHING_PATTERNS.map((p) => h('button', {
      type: 'button',
      role: 'option',
      class: ['mf-pattern', p.id === pattern.id && 'is-active'],
      'aria-selected': String(p.id === pattern.id),
      disabled: status !== 'idle',
      onclick: () => selectPattern(p.id),
    }, h('strong', p.name), h('small', p.short))));
  }

  function renderInfo() {
    info.replaceChildren(
      h('p', pattern.description),
      h('div.cluster', badge(pattern.level, 'neutral'), badge(`${breathsPerMinute(pattern)} breaths/min`, 'accent'), badge(`${cycleSeconds(pattern)}s per cycle`, 'info')),
      h('ul.mf-benefits', pattern.benefits.map((b) => h('li', icon('check', { size: 14 }), h('span', b)))),
      h('p.mf-tip', icon('info', { size: 14 }), h('span', pattern.tip)),
    );
  }

  function renderDuration() {
    durationSeg.replaceChildren(segmented(
      BREATHING_DURATIONS.map((m) => ({ value: m, label: `${m}m` })),
      prefs.minutes,
      (v) => { prefs.minutes = Number(v); renderIdleMeta(); },
    ));
    durationSeg.querySelectorAll('input').forEach((inp) => { inp.disabled = status !== 'idle'; });
  }

  function renderControls() {
    const nodes = [];
    if (status === 'idle') {
      nodes.push(button('Start', { variant: 'primary', icon: 'play', size: 'lg', onClick: start }));
    } else {
      nodes.push(status === 'running'
        ? button('Pause', { variant: 'secondary', icon: 'pause', onClick: pause })
        : button('Resume', { variant: 'primary', icon: 'play', onClick: resume }));
      nodes.push(button('Finish', { variant: 'ghost', icon: 'stop', onClick: () => finish(false) }));
    }
    controls.replaceChildren(...nodes);
  }

  function renderIdleMeta() {
    targetCycles = Math.max(1, Math.round((prefs.minutes * 60) / cycleSeconds(pattern)));
    cyclesText.textContent = `${targetCycles} cycles`;
    remainText.textContent = formatClock(targetCycles * cycleSeconds(pattern));
    progressWrap.replaceChildren(progressBar(0, 1, { label: 'Session progress' }));
  }

  function setOrb(scale, seconds) {
    orb.style.transitionDuration = `${Math.max(0, seconds)}s`;
    orb.style.transform = `scale(${scale})`;
  }

  function freezeOrb() {
    const current = getComputedStyle(orb).transform;
    orb.style.transitionDuration = '0s';
    orb.style.transform = current === 'none' ? `scale(${EMPTY_SCALE})` : current;
  }

  function resetStage() {
    el.classList.remove('is-active');
    orb.dataset.kind = '';
    setOrb(EMPTY_SCALE, 0.6);
    phaseLabel.textContent = 'Ready';
    phaseCount.textContent = '';
    live.textContent = '';
    renderIdleMeta();
  }

  function selectPattern(id) {
    if (status !== 'idle') return;
    pattern = getPattern(id);
    prefs.patternId = id;
    renderPatterns();
    renderInfo();
    renderIdleMeta();
  }

  function tick() {
    const elapsed = clock.elapsed();
    const total = targetCycles * cycleSeconds(pattern);
    if (elapsed >= total) {
      finish(true);
      return;
    }
    const pos = position(pattern, elapsed);
    const key = `${pos.cycle}:${pos.index}`;
    if (key !== lastKey) {
      lastKey = key;
      orb.dataset.kind = pos.phase.kind;
      setOrb(pos.phase.scale, pos.remaining);
      phaseLabel.textContent = pos.phase.label;
      live.textContent = pos.phase.label;
      phaseTone(pos.phase.kind);
    }
    phaseCount.textContent = String(Math.ceil(pos.remaining));
    cyclesText.textContent = `Cycle ${Math.min(pos.cycle + 1, targetCycles)} of ${targetCycles}`;
    remainText.textContent = `${formatClock(total - elapsed)} left`;
    const fill = progressWrap.querySelector('.progress-fill');
    if (fill) fill.style.width = `${(elapsed / total) * 100}%`;
  }

  function start() {
    unlock();
    status = 'running';
    startedAt = new Date();
    renderIdleMeta();
    clock.reset();
    clock.start();
    lastKey = null;
    el.classList.add('is-active');
    setOrb(EMPTY_SCALE, 0);
    renderControls();
    renderPatterns();
    renderDuration();
    // Let the reset scale paint before the first transition starts.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (status !== 'running') return;
      tick();
      loop = ticker(tick, 100);
    }));
  }

  function pause() {
    if (status !== 'running') return;
    clock.pause();
    status = 'paused';
    loop && loop.stop();
    loop = null;
    freezeOrb();
    phaseLabel.textContent = 'Paused';
    renderControls();
  }

  function resume() {
    if (status !== 'paused') return;
    unlock();
    clock.start();
    status = 'running';
    const pos = position(pattern, clock.elapsed());
    lastKey = `${pos.cycle}:${pos.index}`;
    phaseLabel.textContent = pos.phase.label;
    setOrb(pos.phase.scale, pos.remaining);
    loop = ticker(tick, 100);
    renderControls();
  }

  function finish(completed) {
    const elapsed = Math.min(clock.elapsed(), targetCycles * cycleSeconds(pattern));
    loop && loop.stop();
    loop = null;
    clock.reset();
    status = 'idle';
    lastKey = null;
    if (completed) finishChime();
    resetStage();
    renderControls();
    renderPatterns();
    renderDuration();
    saveSessionDialog({ type: 'breathing', technique: pattern.name, durationSec: elapsed, moodBefore: mood.value, startedAt });
    mood.set(null);
  }

  function destroy() {
    loop && loop.stop();
    loop = null;
    clock.reset();
    status = 'idle';
    stopAll();
  }

  renderPatterns();
  renderInfo();
  renderDuration();
  renderControls();
  resetStage();
  orb.style.transform = `scale(${EMPTY_SCALE})`;

  return {
    el,
    destroy,
    get busy() { return status !== 'idle'; },
    selectPattern,
  };
}

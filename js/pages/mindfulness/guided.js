// Guided meditation library and player. Scripts are timed text cues that
// appear on screen as the session progresses.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, chip, badge, iconButton, emptyState } from '../../core/ui.js';
import { formatClock } from '../../core/dates.js';
import { MEDITATIONS, MEDITATION_CATEGORIES, meditationMinutes, getMeditation, cueIndexAt } from '../../data/meditations.js';
import { createClock, ticker } from './clock.js';
import { chime, bell, finishChime, unlock, stopAll } from './sound.js';
import { moodPicker, saveSessionDialog, TYPE_LABELS, TYPE_ICONS } from './session.js';

const prefs = { category: 'all', length: 'any' };

const LENGTH_FILTERS = [
  { id: 'any', label: 'Any length', test: () => true },
  { id: 'short', label: '≤ 5 min', test: (m) => m.durationSec <= 300 },
  { id: 'medium', label: '6–9 min', test: (m) => m.durationSec > 300 && m.durationSec < 600 },
  { id: 'long', label: '10+ min', test: (m) => m.durationSec >= 600 },
];

export function createGuided({ completedCounts = () => ({}) } = {}) {
  const clock = createClock();
  let current = null;          // selected meditation
  let status = 'idle';         // idle | running | paused
  let cueIdx = -1;
  let loop = null;
  let startedAt = null;
  let mood = moodPicker('Mood before', null);

  const el = h('div.mf-guided');

  /* ---------------------------------------------------------- library */

  function renderLibrary() {
    current = null;
    const counts = completedCounts();
    const lengthTest = LENGTH_FILTERS.find((f) => f.id === prefs.length).test;
    const items = MEDITATIONS.filter((m) => (prefs.category === 'all' || m.category === prefs.category) && lengthTest(m));
    const catChips = h('div.pill-row',
      chip('All', { active: prefs.category === 'all', onClick: () => { prefs.category = 'all'; renderLibrary(); } }),
      MEDITATION_CATEGORIES.map((c) => chip(c.label, { active: prefs.category === c.id, onClick: () => { prefs.category = c.id; renderLibrary(); } })));
    const lenChips = h('div.pill-row',
      LENGTH_FILTERS.map((f) => chip(f.label, { active: prefs.length === f.id, onClick: () => { prefs.length = f.id; renderLibrary(); } })));
    const list = items.length
      ? h('div.mf-library', items.map((m) => libraryCard(m, counts[m.title] || 0)))
      : emptyState({ icon: 'search', title: 'No meditations match', text: 'Try a different category or length.' });
    el.replaceChildren(h('div.stack', catChips, lenChips, list));
  }

  function libraryCard(m, timesDone) {
    const cat = MEDITATION_CATEGORIES.find((c) => c.id === m.category);
    return h('article.mf-med-card',
      h('div.mf-med-card-top',
        h('span.mf-med-icon', icon(TYPE_ICONS[m.type] || 'leaf', { size: 18 })),
        h('div.mf-med-card-title', h('h4', m.title), h('small', `${meditationMinutes(m)} min · ${cat ? cat.label : ''}`))),
      h('p', m.description),
      h('div.between',
        h('div.cluster', badge(TYPE_LABELS[m.type], 'neutral'), timesDone ? badge(`Done ${timesDone}×`, 'success') : null),
        button('Begin', { variant: 'soft', size: 'sm', icon: 'play', onClick: () => openPlayer(m.id) })),
    );
  }

  /* ---------------------------------------------------------- player */

  const cueText = h('p.mf-cue', { 'aria-live': 'polite' });
  const prevText = h('p.mf-cue-prev');
  const elapsedText = h('span');
  const totalText = h('span');
  const track = h('div.mf-cue-track');
  const fill = h('div.mf-cue-fill');
  const controls = h('div.mf-controls');
  const cueCounter = h('small.mf-cue-counter');

  function openPlayer(id) {
    current = getMeditation(id);
    if (!current) return renderLibrary();
    status = 'idle';
    cueIdx = -1;
    clock.reset();
    mood = moodPicker('Mood before', null);
    track.replaceChildren(fill, ...current.cues.map((c, i) => h('button', {
      type: 'button',
      class: 'mf-cue-mark',
      style: { left: `${(c.at / current.durationSec) * 100}%` },
      title: `Jump to cue ${i + 1}`,
      'aria-label': `Jump to cue ${i + 1}`,
      onclick: () => jumpTo(i),
    })));
    fill.style.width = '0%';
    const cat = MEDITATION_CATEGORIES.find((c) => c.id === current.category);
    el.replaceChildren(h('div.mf-player.card',
      h('div.between',
        button('Library', { variant: 'ghost', size: 'sm', icon: 'chevronLeft', onClick: backToLibrary }),
        h('div.cluster', badge(cat ? cat.label : '', 'accent'), badge(`${meditationMinutes(current)} min`, 'neutral'))),
      h('h3.mf-player-title', current.title),
      h('div.mf-cue-box', prevText, cueText),
      h('div.mf-player-pre', mood.el),
      h('div.mf-player-timeline', track, h('div.between.mf-player-times', elapsedText, cueCounter, totalText)),
      controls,
    ));
    prevText.textContent = '';
    cueText.textContent = current.description;
    paintTime();
    renderControls();
  }

  function backToLibrary() {
    if (status !== 'idle' && clock.elapsed() >= 10) {
      endSession(false);
      return;
    }
    stopLoop();
    clock.reset();
    status = 'idle';
    renderLibrary();
  }

  function renderControls() {
    el.classList.toggle('is-playing', status !== 'idle');
    const pre = el.querySelector('.mf-player-pre');
    if (pre) pre.hidden = status !== 'idle';
    const nodes = [];
    if (status === 'idle') {
      nodes.push(button('Begin session', { variant: 'primary', icon: 'play', size: 'lg', onClick: play }));
    } else {
      nodes.push(iconButton('chevronLeft', 'Previous cue', () => jumpTo(Math.max(0, cueIdx - 1))));
      nodes.push(status === 'running'
        ? button('Pause', { icon: 'pause', onClick: pause })
        : button('Resume', { variant: 'primary', icon: 'play', onClick: resume }));
      nodes.push(iconButton('chevronRight', 'Next cue', () => jumpTo(Math.min(current.cues.length - 1, cueIdx + 1))));
      nodes.push(button('End', { variant: 'ghost', icon: 'stop', onClick: () => endSession(false) }));
    }
    controls.replaceChildren(...nodes);
  }

  function paintTime() {
    const elapsed = Math.min(clock.elapsed(), current.durationSec);
    elapsedText.textContent = formatClock(elapsed);
    totalText.textContent = `-${formatClock(current.durationSec - elapsed)}`;
    fill.style.width = `${(elapsed / current.durationSec) * 100}%`;
    cueCounter.textContent = cueIdx >= 0 ? `Cue ${cueIdx + 1} / ${current.cues.length}` : `${current.cues.length} cues`;
  }

  function showCue(idx, withSound) {
    if (idx === cueIdx) return;
    cueIdx = idx;
    prevText.textContent = idx > 0 ? current.cues[idx - 1].text : '';
    cueText.textContent = current.cues[idx].text;
    cueText.classList.remove('is-entering');
    void cueText.offsetWidth;
    cueText.classList.add('is-entering');
    track.querySelectorAll('.mf-cue-mark').forEach((mk, i) => mk.classList.toggle('is-past', i <= idx));
    if (withSound && idx > 0) chime({ freq: 432, duration: 1.4, volume: 0.1 });
  }

  function tick() {
    const elapsed = clock.elapsed();
    if (elapsed >= current.durationSec) {
      endSession(true);
      return;
    }
    showCue(cueIndexAt(current, elapsed), true);
    paintTime();
  }

  function stopLoop() {
    loop && loop.stop();
    loop = null;
  }

  function play() {
    unlock();
    startedAt = new Date();
    clock.reset();
    clock.start();
    status = 'running';
    bell({ freq: 196, duration: 5 });
    showCue(0, false);
    loop = ticker(tick, 250);
    renderControls();
    paintTime();
  }

  function pause() {
    if (status !== 'running') return;
    clock.pause();
    stopLoop();
    status = 'paused';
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

  function jumpTo(idx) {
    if (!current) return;
    if (status === 'idle') play();
    clock.seek(current.cues[idx].at);
    showCue(idx, false);
    paintTime();
  }

  function endSession(completed) {
    const elapsed = Math.min(clock.elapsed(), current.durationSec);
    const med = current;
    stopLoop();
    clock.reset();
    status = 'idle';
    if (completed) {
      bell({ freq: 196, duration: 6 });
      finishChime();
    }
    const moodBefore = mood.value;
    renderLibrary();
    saveSessionDialog({ type: med.type, technique: med.title, durationSec: elapsed, moodBefore, startedAt });
  }

  function destroy() {
    stopLoop();
    clock.reset();
    status = 'idle';
    stopAll();
  }

  renderLibrary();

  return {
    el,
    destroy,
    refresh() { if (!current) renderLibrary(); },
    get busy() { return status !== 'idle'; },
  };
}

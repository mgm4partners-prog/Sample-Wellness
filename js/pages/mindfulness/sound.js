// Soft chimes generated with the Web Audio API — no audio files.
// Shared by the Mindfulness and Focus pages. The mute preference is a
// per-browser convenience kept in localStorage.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';

const MUTE_KEY = 'wellness.sound.muted';

let ctx = null;
let master = null;
let muted = readMuted();
const active = new Set();
const muteListeners = new Set();

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(value) {
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    /* storage unavailable: preference lasts for this visit only */
  }
}

function audio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  return ctx;
}

/**
 * Play one decaying sine partial.
 * @param {number} freq Hz
 * @param {number} start seconds from now
 * @param {number} duration seconds of decay
 * @param {number} peak gain at the attack peak
 */
function partial(ac, freq, start, duration, peak) {
  const t0 = ac.currentTime + start;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
  const node = { osc, gain };
  active.add(node);
  osc.onended = () => {
    active.delete(node);
    gain.disconnect();
  };
}

/** A short, soft tone. Used for breathing phase changes and cue changes. */
export function chime({ freq = 528, duration = 1.2, volume = 0.18 } = {}) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  partial(ac, freq, 0, duration, volume);
  partial(ac, freq * 2, 0, duration * 0.6, volume * 0.25);
}

/** A singing-bowl style bell with inharmonic partials. */
export function bell({ freq = 220, duration = 5, volume = 0.22 } = {}) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const ratios = [1, 2.01, 2.76, 5.4, 8.9];
  const levels = [1, 0.5, 0.35, 0.15, 0.06];
  ratios.forEach((r, i) => partial(ac, freq * r, 0, duration * (1 - i * 0.15), volume * levels[i]));
}

/** Three rising notes — signals the end of a session or phase. */
export function finishChime() {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  [523.25, 659.25, 783.99].forEach((f, i) => partial(ac, f, i * 0.28, 1.8, 0.16));
}

/** Tones matched to breathing phases: rising for inhale, lower for exhale. */
export function phaseTone(kind) {
  const freq = { inhale: 440, hold: 494, exhale: 330, rest: 294 }[kind] || 392;
  chime({ freq, duration: 0.9, volume: 0.12 });
}

/** Silence everything that is currently sounding. */
export function stopAll() {
  if (!ctx) return;
  for (const node of active) {
    try {
      node.gain.gain.cancelScheduledValues(ctx.currentTime);
      node.gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      node.osc.stop();
    } catch {
      /* already stopped */
    }
  }
  active.clear();
}

/** Prepare audio during a user gesture so later timer-driven sounds can play. */
export function unlock() {
  if (!muted) audio();
}

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = !!value;
  writeMuted(muted);
  if (muted) stopAll();
  for (const fn of muteListeners) fn(muted);
}

export function toggleMuted() {
  setMuted(!muted);
  return muted;
}

/** Listen for mute changes. Returns an unsubscribe function. */
export function onMuteChange(fn) {
  muteListeners.add(fn);
  return () => muteListeners.delete(fn);
}

/**
 * Topbar-ready mute toggle button that stays in sync with the preference.
 * Returns { el, dispose }.
 */
export function muteButton() {
  const el = h('button', { type: 'button', class: 'icon-btn' });
  const paint = () => {
    el.replaceChildren(icon(muted ? 'mute' : 'volume', { size: 18 }));
    const label = muted ? 'Unmute sounds' : 'Mute sounds';
    el.setAttribute('aria-label', label);
    el.setAttribute('aria-pressed', String(muted));
    el.title = label;
  };
  el.addEventListener('click', () => {
    toggleMuted();
    if (!muted) chime({ freq: 528, duration: 0.6, volume: 0.1 });
  });
  paint();
  const dispose = onMuteChange(paint);
  return { el, dispose };
}

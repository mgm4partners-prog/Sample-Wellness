// Pomodoro engine. State lives at module level so the timer keeps going while
// the user visits other pages; timing is derived from timestamps, never from
// counting interval ticks. Any phases that ended while the page was closed are
// settled by `sync()` the next time it runs.

import { store } from '../../core/store.js';
import { toKey, toTime } from '../../core/dates.js';
import { clamp } from '../../core/stats.js';

const CONFIG_KEY = 'wellness.focus.config';

export const PHASES = {
  focus: { id: 'focus', label: 'Focus', short: 'Focus' },
  short: { id: 'short', label: 'Short break', short: 'Break' },
  long: { id: 'long', label: 'Long break', short: 'Long break' },
};

export const DEFAULT_CONFIG = {
  focusMin: 25,
  shortMin: 5,
  longMin: 15,
  rounds: 4,
  autoBreaks: true,
  autoFocus: false,
};

/** Focus runs shorter than this are not saved when stopped early. */
export const MIN_SAVE_MS = 60 * 1000;

const LIMITS = {
  focusMin: [1, 180],
  shortMin: [1, 60],
  longMin: [1, 90],
  rounds: [1, 12],
};

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null');
    return sanitize({ ...DEFAULT_CONFIG, ...(saved || {}) });
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveConfig(config) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    /* storage unavailable: settings last for this visit */
  }
}

function sanitize(cfg) {
  const out = { ...cfg };
  for (const [key, [lo, hi]] of Object.entries(LIMITS)) {
    const n = Math.round(Number(out[key]));
    out[key] = Number.isFinite(n) ? clamp(n, lo, hi) : DEFAULT_CONFIG[key];
  }
  out.autoBreaks = !!out.autoBreaks;
  out.autoFocus = !!out.autoFocus;
  return out;
}

const state = {
  config: loadConfig(),
  phase: 'focus',
  round: 1,                // which focus block of the set we are on (1..rounds)
  status: 'idle',          // idle | running | paused
  runStartedAt: null,      // ms timestamp when the current running segment began
  bankedMs: 0,             // ms accumulated in earlier segments of this phase
  phaseStartedAt: null,    // ms timestamp when this phase was first started
  label: '',
  interruptions: 0,
};

const listeners = new Set();

/** Subscribe to engine events: { type: 'state' | 'phase-end', ... }. Returns unsubscribe. */
export function onEngine(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(evt) {
  for (const fn of listeners) {
    try { fn(evt); } catch (e) { console.error(e); }
  }
}

export function getState() {
  return { ...state, config: { ...state.config } };
}

export function phaseLengthMs(phase = state.phase) {
  const min = phase === 'focus' ? state.config.focusMin : phase === 'short' ? state.config.shortMin : state.config.longMin;
  return min * 60 * 1000;
}

export function elapsedMs(now = Date.now()) {
  return state.bankedMs + (state.status === 'running' && state.runStartedAt != null ? now - state.runStartedAt : 0);
}

export function remainingMs(now = Date.now()) {
  return Math.max(0, phaseLengthMs() - elapsedMs(now));
}

export function progress(now = Date.now()) {
  return clamp(elapsedMs(now) / phaseLengthMs(), 0, 1);
}

function saveFocus({ durationMs, completed, endAt }) {
  const startMs = state.phaseStartedAt ?? (endAt - durationMs);
  const start = new Date(startMs);
  return store.add('focusSessions', {
    date: toKey(start),
    time: toTime(start),
    label: state.label.trim(),
    durationMin: Math.max(1, Math.round(durationMs / 60000)),
    completed,
    interruptions: state.interruptions,
  });
}

function nextPhase() {
  if (state.phase === 'focus') return state.round >= state.config.rounds ? 'long' : 'short';
  return 'focus';
}

/** Move to the next phase. `autoAt` = timestamp to auto-start from, or null to stay idle. */
function advance(autoAt) {
  const next = nextPhase();
  if (state.phase === 'long') state.round = 1;
  else if (state.phase === 'short') state.round = Math.min(state.round + 1, state.config.rounds);
  state.phase = next;
  state.bankedMs = 0;
  if (next === 'focus') state.interruptions = 0;
  if (autoAt != null) {
    state.status = 'running';
    state.runStartedAt = autoAt;
    state.phaseStartedAt = autoAt;
  } else {
    state.status = 'idle';
    state.runStartedAt = null;
    state.phaseStartedAt = null;
  }
}

function shouldAutoStart(next) {
  return next === 'focus' ? state.config.autoFocus : state.config.autoBreaks;
}

/**
 * Settle any phases whose time is up. Returns the list of phases that ended
 * (oldest first) so the caller can notify once.
 */
export function sync(now = Date.now()) {
  const ended = [];
  let guard = 0;
  while (state.status === 'running' && elapsedMs(now) >= phaseLengthMs() && guard++ < 50) {
    const endAt = state.runStartedAt + (phaseLengthMs() - state.bankedMs);
    const finished = state.phase;
    if (finished === 'focus') saveFocus({ durationMs: phaseLengthMs(), completed: true, endAt });
    const next = nextPhase();
    advance(shouldAutoStart(next) ? endAt : null);
    ended.push({ phase: finished, next, endAt });
  }
  if (ended.length) {
    emit({ type: 'phase-end', ended });
    emit({ type: 'state' });
  }
  return ended;
}

export function start() {
  if (state.status === 'running') return;
  const now = Date.now();
  if (state.status === 'idle') {
    state.bankedMs = 0;
    state.phaseStartedAt = now;
  }
  state.runStartedAt = now;
  state.status = 'running';
  emit({ type: 'state' });
}

export function pause() {
  if (state.status !== 'running') return;
  sync();
  if (state.status !== 'running') return;
  state.bankedMs = elapsedMs();
  state.runStartedAt = null;
  state.status = 'paused';
  emit({ type: 'state' });
}

export function toggle() {
  if (state.status === 'running') pause();
  else start();
}

/** Stop the current phase. A focus block of at least a minute is saved as incomplete. Returns the saved record or null. */
export function reset() {
  sync();
  const ms = elapsedMs();
  let saved = null;
  if (state.phase === 'focus' && state.status !== 'idle' && ms >= MIN_SAVE_MS) {
    saved = saveFocus({ durationMs: ms, completed: false, endAt: Date.now() });
  }
  state.status = 'idle';
  state.bankedMs = 0;
  state.runStartedAt = null;
  state.phaseStartedAt = null;
  if (state.phase === 'focus') state.interruptions = 0;
  emit({ type: 'state' });
  return saved;
}

/** Skip to the next phase. A partial focus block is saved as incomplete. */
export function skip() {
  sync();
  let saved = null;
  const ms = elapsedMs();
  if (state.phase === 'focus' && state.status !== 'idle' && ms >= MIN_SAVE_MS) {
    saved = saveFocus({ durationMs: ms, completed: false, endAt: Date.now() });
  }
  advance(null);
  emit({ type: 'state' });
  return saved;
}

/** Restart the whole set from round 1. */
export function restartSet() {
  const saved = reset();
  state.phase = 'focus';
  state.round = 1;
  state.interruptions = 0;
  emit({ type: 'state' });
  return saved;
}

/** Choose a phase manually (only while idle). */
export function setPhase(phase) {
  if (state.status !== 'idle' || !PHASES[phase]) return;
  state.phase = phase;
  state.bankedMs = 0;
  emit({ type: 'state' });
}

export function setLabel(label) {
  state.label = String(label || '').slice(0, 60);
}

export function addInterruption(delta = 1) {
  state.interruptions = Math.max(0, state.interruptions + delta);
  emit({ type: 'state' });
}

/** Update configuration. Length changes apply immediately to an idle timer and to the next phase otherwise. */
export function setConfig(patch) {
  const before = phaseLengthMs();
  state.config = sanitize({ ...state.config, ...patch });
  if (state.round > state.config.rounds) state.round = state.config.rounds;
  saveConfig(state.config);
  if (state.status !== 'idle' && elapsedMs() >= phaseLengthMs() && before !== phaseLengthMs()) sync();
  emit({ type: 'state' });
}

export function isActive() {
  return state.status !== 'idle';
}

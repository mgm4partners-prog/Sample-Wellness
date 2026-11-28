// In-app reminder engine. Runs entirely in this tab: every 30 seconds it
// looks for habits, medication doses, hydration and evening check-ins that
// need attention and shows a toast (plus a system notification when the user
// has already granted permission). Nothing is scheduled on any server.

import store from '../core/store.js';
import { toast } from '../core/ui.js';
import { today, toTime, timeToMinutes, formatTime, startOfWeek, addDays } from '../core/dates.js';
import { sum } from '../core/stats.js';
import { mlToDisplay, volumeUnit } from '../core/units.js';
import { habitScheduledOn, habitDoneWith, medScheduledOn } from './achievements.js';

const CHECK_INTERVAL_MS = 30000;
const FIRST_CHECK_DELAY_MS = 4000;
const TOAST_DURATION_MS = 10000;
const TOAST_STAGGER_MS = 450;

const MED_WINDOW_MIN = 15;
const WATER_START_MIN = 9 * 60;
const WATER_END_MIN = 21 * 60;
const WATER_INTERVAL_MIN = 120;
const WATER_BEHIND_RATIO = 0.9;
const EVENING_MIN = 20 * 60 + 30;
const MAX_NAMES_IN_TOAST = 3;

const FIRED_KEY = 'wellness.reminders.fired';

/* ------------------------------------------------------------ Fired log */

let memoryFired = { date: null, keys: [] };

function readFired() {
  const day = today();
  let data = memoryFired;
  try {
    const raw = sessionStorage.getItem(FIRED_KEY);
    if (raw) data = JSON.parse(raw);
  } catch {
    data = memoryFired;
  }
  if (!data || data.date !== day || !Array.isArray(data.keys)) data = { date: day, keys: [] };
  return data;
}

function writeFired(data) {
  memoryFired = data;
  try {
    sessionStorage.setItem(FIRED_KEY, JSON.stringify(data));
  } catch {
    /* sessionStorage unavailable (private mode or quota); the in-memory copy still prevents repeats. */
  }
}

function hasFired(key) {
  return readFired().keys.includes(key);
}

function markFired(keys) {
  const data = readFired();
  for (const k of keys) if (!data.keys.includes(k)) data.keys.push(k);
  writeFired(data);
}

/* ------------------------------------------------------------ Helpers */

function nowMinutes(now = new Date()) {
  return now.getHours() * 60 + now.getMinutes();
}

function listNames(names) {
  if (names.length <= MAX_NAMES_IN_TOAST) {
    if (names.length === 1) return names[0];
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, MAX_NAMES_IN_TOAST).join(', ')} and ${names.length - MAX_NAMES_IN_TOAST} more`;
}

function remindersEnabled() {
  return store.getSettings().reminders !== false;
}

/** Sum of today's logged counts per habit id. */
function habitCountsFor(dateKey) {
  const counts = new Map();
  for (const log of store.byDate('habitLogs', dateKey)) {
    counts.set(log.habitId, (counts.get(log.habitId) || 0) + (Number(log.count) || 0));
  }
  return counts;
}

/**
 * Should a habit be done today? Fixed schedules use their days; flexible
 * habits (custom with only a weekly count) are due until the week's target is met.
 */
function habitDueToday(habit, dateKey) {
  const flexible = habit.schedule === 'custom' && !(Array.isArray(habit.days) && habit.days.length);
  if (!flexible) return habitScheduledOn(habit, dateKey);
  const perWeek = Number(habit.timesPerWeek) || 0;
  if (!perWeek) return true;
  const weekStart = startOfWeek(dateKey, Number(store.getSettings().weekStart) || 0);
  const logs = store.inRange('habitLogs', weekStart, addDays(dateKey, -1)).filter((l) => l.habitId === habit.id);
  const perDay = new Map();
  for (const l of logs) perDay.set(l.date, (perDay.get(l.date) || 0) + (Number(l.count) || 0));
  const doneDays = Array.from(perDay.values()).filter((c) => habitDoneWith(habit, c)).length;
  return doneDays < perWeek;
}

/* ------------------------------------------------------------ Collectors */

function habitReminders(dateKey, nowMin) {
  const counts = habitCountsFor(dateKey);
  const due = store.list('habits', (hb) => !hb.archived && hb.reminderTime)
    .filter((hb) => timeToMinutes(hb.reminderTime) <= nowMin)
    .filter((hb) => habitDueToday(hb, dateKey))
    .filter((hb) => !habitDoneWith(hb, counts.get(hb.id) || 0))
    .filter((hb) => !hasFired(`habit:${hb.id}`))
    .sort((a, b) => timeToMinutes(a.reminderTime) - timeToMinutes(b.reminderTime));
  if (!due.length) return [];
  const keys = due.map((hb) => `habit:${hb.id}`);
  if (due.length === 1) {
    const hb = due[0];
    return [{
      keys,
      title: 'Habit reminder',
      message: `Time for "${hb.name}"${hb.kind === 'count' && hb.target ? ` (${hb.target}${hb.unit ? ' ' + hb.unit : ''})` : ''}.`,
      path: '/habits',
      actionLabel: 'Open habits',
    }];
  }
  return [{
    keys,
    title: 'Habit reminders',
    message: `${due.length} habits are waiting: ${listNames(due.map((hb) => hb.name))}.`,
    path: '/habits',
    actionLabel: 'Open habits',
  }];
}

function medReminders(dateKey, nowMin) {
  const logs = store.byDate('medLogs', dateKey);
  const logged = new Set(logs.map((l) => `${l.medId}|${l.time}`));
  const due = [];
  for (const med of store.list('meds', (m) => m.active !== false)) {
    if (!medScheduledOn(med, dateKey)) continue;
    for (const t of med.times || []) {
      const diff = nowMin - timeToMinutes(t);
      if (diff < 0 || diff > MED_WINDOW_MIN) continue;
      if (logged.has(`${med.id}|${t}`)) continue;
      const key = `med:${med.id}:${t}`;
      if (hasFired(key)) continue;
      due.push({ med, time: t, key });
    }
  }
  if (!due.length) return [];
  if (due.length === 1) {
    const { med, time, key } = due[0];
    const dose = [med.dose, med.unit].filter((x) => x != null && x !== '').join(' ');
    return [{
      keys: [key],
      title: 'Medication due',
      message: `${med.name}${dose ? ` ${dose}` : ''} is due at ${formatTime(time)}.${med.instructions ? ` ${med.instructions}` : ''}`,
      path: '/medications',
      actionLabel: 'Log dose',
    }];
  }
  return [{
    keys: due.map((d) => d.key),
    title: 'Medications due',
    message: `${due.length} doses are due: ${listNames(due.map((d) => d.med.name))}.`,
    path: '/medications',
    actionLabel: 'Log doses',
  }];
}

function waterReminder(dateKey, nowMin) {
  if (nowMin < WATER_START_MIN || nowMin > WATER_END_MIN) return [];
  const slot = Math.floor((nowMin - WATER_START_MIN) / WATER_INTERVAL_MIN);
  const key = `water:${slot}`;
  if (hasFired(key)) return [];
  const goal = Number(store.getSettings().waterGoalMl) || 2000;
  const drank = sum(store.byDate('water', dateKey).map((w) => Number(w.ml) || 0));
  if (drank >= goal) return [];
  const expected = goal * Math.min(1, (nowMin - WATER_START_MIN) / (WATER_END_MIN - WATER_START_MIN));
  if (drank >= expected * WATER_BEHIND_RATIO) return [];
  const behind = Math.max(0, expected - drank);
  return [{
    keys: [key],
    title: 'Time to hydrate',
    message: `You're about ${mlToDisplay(behind).toLocaleString()} ${volumeUnit()} behind your water pace. A glass now keeps you on track.`,
    path: '/water',
    actionLabel: 'Log water',
  }];
}

function eveningReminder(dateKey, nowMin) {
  if (nowMin < EVENING_MIN) return [];
  const key = 'evening';
  if (hasFired(key)) return [];
  if (store.byDate('moods', dateKey).length) return [];
  const journaled = store.byDate('journal', dateKey).length > 0;
  return [{
    keys: [key],
    title: 'Evening check-in',
    message: journaled
      ? 'How did today feel? Log your mood before the day ends.'
      : 'How did today feel? Log your mood and jot a few lines in your journal.',
    path: '/mood',
    actionLabel: 'Log mood',
  }];
}

/** Every reminder that should fire right now and has not fired yet today. */
function collectDue(now = new Date()) {
  const dateKey = today();
  const mins = nowMinutes(now);
  const collectors = [medReminders, habitReminders, waterReminder, eveningReminder];
  const out = [];
  for (const collect of collectors) {
    try {
      out.push(...collect(dateKey, mins));
    } catch (err) {
      console.error('Reminder check failed', err);
    }
  }
  return out;
}

/* ------------------------------------------------------------ Delivery */

function goTo(path) {
  location.hash = `#${path}`;
}

function canNotify() {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && Notification.permission === 'granted'
    && remindersEnabled();
}

function systemNotify(reminder) {
  if (!canNotify()) return;
  // Only use a system notification when the user is not looking at the app;
  // the in-app toast already covers the visible case.
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  try {
    const n = new Notification(reminder.title, {
      body: reminder.message,
      tag: `wellness-${reminder.keys[0]}`,
      silent: false,
    });
    n.onclick = () => {
      window.focus();
      goTo(reminder.path);
      n.close();
    };
  } catch (err) {
    console.warn('Notification could not be shown', err);
  }
}

function deliver(reminder, index = 0) {
  setTimeout(() => {
    toast(reminder.message, {
      tone: 'info',
      duration: TOAST_DURATION_MS,
      action: { label: reminder.actionLabel || 'Open', onClick: () => goTo(reminder.path) },
    });
    systemNotify(reminder);
  }, index * TOAST_STAGGER_MS);
}

/**
 * Run one reminder pass. Returns the reminders that were shown.
 * Reminders are only marked as fired when they are actually delivered.
 */
export function checkNow(now = new Date()) {
  if (!remindersEnabled()) return [];
  const due = collectDue(now);
  due.forEach((r, i) => {
    markFired(r.keys);
    deliver(r, i);
  });
  return due;
}

/* ------------------------------------------------------------ Public helpers */

/** 'unsupported' | 'default' | 'granted' | 'denied' */
export function notificationStatus() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

/**
 * Ask the browser for notification permission (must be called from a user
 * gesture, e.g. a button in Settings). Resolves with the resulting status.
 */
export async function requestNotificationPermission() {
  const status = notificationStatus();
  if (status === 'unsupported' || status === 'granted' || status === 'denied') return status;
  try {
    const result = await Notification.requestPermission();
    return result || notificationStatus();
  } catch {
    // Older browsers only support the callback form.
    return new Promise((resolve) => {
      try {
        Notification.requestPermission((r) => resolve(r || notificationStatus()));
      } catch {
        resolve(notificationStatus());
      }
    });
  }
}

/** Show a sample reminder so users can see how reminders look. */
export function sendTestReminder() {
  const reminder = {
    keys: ['test'],
    title: 'Wellness reminder',
    message: 'Reminders are working. You will see nudges like this one while the app is open.',
    path: '/settings',
    actionLabel: 'Settings',
  };
  toast(reminder.message, { tone: 'info', duration: 6000 });
  if (notificationStatus() === 'granted') {
    try {
      new Notification(reminder.title, { body: reminder.message, tag: 'wellness-test' });
    } catch (err) {
      console.warn('Notification could not be shown', err);
    }
  }
}

/**
 * Today's remaining scheduled reminders (habit reminder times and medication
 * doses still ahead), sorted by time. Useful for the dashboard and settings.
 * Returns [{ time: 'HH:MM', kind: 'habit'|'med'|'evening', label, path }]
 */
export function getUpcomingReminders({ limit = 10, now = new Date() } = {}) {
  const dateKey = today();
  const nowStr = toTime(now);
  const out = [];
  const counts = habitCountsFor(dateKey);
  for (const hb of store.list('habits', (x) => !x.archived && x.reminderTime)) {
    if (hb.reminderTime <= nowStr) continue;
    if (!habitDueToday(hb, dateKey)) continue;
    if (habitDoneWith(hb, counts.get(hb.id) || 0)) continue;
    out.push({ time: hb.reminderTime, kind: 'habit', label: hb.name, path: '/habits' });
  }
  const logged = new Set(store.byDate('medLogs', dateKey).map((l) => `${l.medId}|${l.time}`));
  for (const med of store.list('meds', (m) => m.active !== false)) {
    if (!medScheduledOn(med, dateKey)) continue;
    for (const t of med.times || []) {
      if (t <= nowStr || logged.has(`${med.id}|${t}`)) continue;
      out.push({ time: t, kind: 'med', label: med.name, path: '/medications' });
    }
  }
  const eveningTime = '20:30';
  if (nowStr < eveningTime && !store.byDate('moods', dateKey).length) {
    out.push({ time: eveningTime, kind: 'evening', label: 'Evening check-in', path: '/mood' });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time)).slice(0, limit);
}

/* ------------------------------------------------------------ Engine wiring */

let started = false;
let intervalId = null;
function tick() {
  checkNow();
}

/** Start the reminder loop. Safe to call more than once. */
export function initReminders() {
  if (started) return;
  started = true;
  setTimeout(tick, FIRST_CHECK_DELAY_MS);
  intervalId = setInterval(tick, CHECK_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });
  window.addEventListener('pagehide', () => {
    clearInterval(intervalId);
    intervalId = null;
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !intervalId) intervalId = setInterval(tick, CHECK_INTERVAL_MS);
  });
}

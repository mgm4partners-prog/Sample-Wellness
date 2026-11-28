// Persistent data store backed by localStorage.
// All data lives only in this browser. Nothing is sent anywhere.

const STORAGE_KEY = 'wellness.v1';
const SCHEMA_VERSION = 1;

export const COLLECTIONS = [
  'habits', 'habitLogs', 'goals', 'goalLogs',
  'moods', 'journal',
  'sleep', 'water', 'body',
  'workouts', 'meals', 'customFoods',
  'meditations', 'focusSessions',
  'meds', 'medLogs',
  'achievements',
];

export const DEFAULT_SETTINGS = {
  name: '',
  units: 'metric',          // 'metric' | 'imperial'
  theme: 'system',          // 'system' | 'light' | 'dark'
  accent: 'teal',           // 'teal' | 'blue' | 'violet' | 'rose' | 'amber' | 'green'
  weekStart: 1,             // 0 = Sunday, 1 = Monday
  waterGoalMl: 2000,
  sleepGoalHours: 8,
  calorieGoal: 2000,
  proteinGoalG: 100,
  carbsGoalG: 250,
  fatGoalG: 70,
  weightGoalKg: null,
  heightCm: null,
  workoutGoalPerWeek: 3,
  mindfulMinutesGoal: 10,
  focusMinutesGoal: 60,
  onboarded: false,
  reminders: true,
  dashboardWidgets: null,   // null = default set; otherwise array of widget ids
};

let state = load();
const listeners = new Set();

function emptyState() {
  const data = {};
  for (const c of COLLECTIONS) data[c] = [];
  return { version: SCHEMA_VERSION, settings: { ...DEFAULT_SETTINGS }, data };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    return migrate(JSON.parse(raw));
  } catch (err) {
    console.warn('Store: could not read saved data, starting fresh.', err);
    return emptyState();
  }
}

function migrate(saved) {
  const base = emptyState();
  if (!saved || typeof saved !== 'object') return base;
  base.settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
  for (const c of COLLECTIONS) {
    const list = saved.data && saved.data[c];
    base.data[c] = Array.isArray(list) ? list : [];
  }
  base.version = SCHEMA_VERSION;
  return base;
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 50);
}

export function flush() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Store: save failed', err);
    emit({ type: 'error', error: err });
  }
}

window.addEventListener('beforeunload', flush);

function emit(change) {
  for (const fn of listeners) {
    try { fn(change); } catch (e) { console.error(e); }
  }
}

function assertCollection(name) {
  if (!COLLECTIONS.includes(name)) throw new Error(`Unknown collection: ${name}`);
}

export function uid(prefix = '') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}${Date.now().toString(36)}${rand}`;
}

/** Subscribe to changes. Callback receives { type, collection?, item?, id? }. Returns unsubscribe. */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Return a shallow copy of all items in a collection. */
export function list(collection, filterFn) {
  assertCollection(collection);
  const items = state.data[collection].slice();
  return filterFn ? items.filter(filterFn) : items;
}

export function get(collection, id) {
  assertCollection(collection);
  return state.data[collection].find((x) => x.id === id) || null;
}

/** Return items whose `date` (YYYY-MM-DD) equals `dateKey`. */
export function byDate(collection, dateKey) {
  return list(collection, (x) => x.date === dateKey);
}

/** Return items whose `date` is within [fromKey, toKey] inclusive. */
export function inRange(collection, fromKey, toKey) {
  return list(collection, (x) => x.date >= fromKey && x.date <= toKey);
}

export function add(collection, item) {
  assertCollection(collection);
  const now = new Date().toISOString();
  const record = { id: uid(), createdAt: now, updatedAt: now, ...item };
  state.data[collection].push(record);
  persist();
  emit({ type: 'add', collection, item: record });
  return record;
}

export function update(collection, id, patch) {
  assertCollection(collection);
  const arr = state.data[collection];
  const idx = arr.findIndex((x) => x.id === id);
  if (idx === -1) return null;
  const next = { ...arr[idx], ...patch, id, updatedAt: new Date().toISOString() };
  arr[idx] = next;
  persist();
  emit({ type: 'update', collection, item: next });
  return next;
}

/** Insert or update by id. */
export function upsert(collection, item) {
  if (item.id && get(collection, item.id)) return update(collection, item.id, item);
  return add(collection, item);
}

export function remove(collection, id) {
  assertCollection(collection);
  const arr = state.data[collection];
  const idx = arr.findIndex((x) => x.id === id);
  if (idx === -1) return false;
  const [removed] = arr.splice(idx, 1);
  persist();
  emit({ type: 'remove', collection, id, item: removed });
  return true;
}

/** Remove all items matching a predicate. Returns the count removed. */
export function removeWhere(collection, predicate) {
  assertCollection(collection);
  const before = state.data[collection].length;
  state.data[collection] = state.data[collection].filter((x) => !predicate(x));
  const count = before - state.data[collection].length;
  if (count) {
    persist();
    emit({ type: 'bulk', collection });
  }
  return count;
}

/** Replace an entire collection (used by importers and demo data). */
export function replaceAll(collection, items) {
  assertCollection(collection);
  state.data[collection] = items.slice();
  persist();
  emit({ type: 'bulk', collection });
}

export function getSettings() {
  return { ...state.settings };
}

export function setting(key) {
  return state.settings[key];
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  persist();
  emit({ type: 'settings', settings: getSettings() });
  return getSettings();
}

/** Full JSON snapshot for backups. */
export function exportData() {
  return JSON.parse(JSON.stringify({ ...state, exportedAt: new Date().toISOString(), app: 'wellness' }));
}

/** Replace all data from a backup snapshot. Throws on invalid input. */
export function importData(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.data) {
    throw new Error('This file is not a Wellness backup.');
  }
  state = migrate(snapshot);
  flush();
  emit({ type: 'reset' });
}

/** Erase everything. */
export function resetAll() {
  state = emptyState();
  flush();
  emit({ type: 'reset' });
}

/** Approximate bytes used in localStorage by this app. */
export function storageSize() {
  try {
    return (localStorage.getItem(STORAGE_KEY) || '').length * 2;
  } catch {
    return 0;
  }
}

export const store = {
  list, get, byDate, inRange, add, update, upsert, remove, removeWhere, replaceAll,
  getSettings, setting, updateSettings, subscribe, exportData, importData, resetAll,
  storageSize, flush, uid,
};
export default store;

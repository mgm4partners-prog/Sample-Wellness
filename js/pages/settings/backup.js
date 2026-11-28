// Backup helpers: collection metadata, CSV export, and import validation.

import { COLLECTIONS } from '../../core/store.js';
import { toKey } from '../../core/dates.js';

export const COLLECTION_INFO = {
  habits: { label: 'Habits', icon: 'habits', children: ['habitLogs'] },
  habitLogs: { label: 'Habit check-ins', icon: 'check', parent: 'habits' },
  goals: { label: 'Goals', icon: 'target', children: ['goalLogs'] },
  goalLogs: { label: 'Goal progress', icon: 'trendUp', parent: 'goals' },
  moods: { label: 'Mood entries', icon: 'smile' },
  journal: { label: 'Journal entries', icon: 'book' },
  sleep: { label: 'Sleep logs', icon: 'moon' },
  water: { label: 'Drinks', icon: 'droplet' },
  body: { label: 'Body measurements', icon: 'scale' },
  workouts: { label: 'Workouts', icon: 'dumbbell' },
  meals: { label: 'Meals', icon: 'utensils' },
  customFoods: { label: 'Custom foods', icon: 'apple' },
  meditations: { label: 'Mindfulness sessions', icon: 'leaf' },
  focusSessions: { label: 'Focus sessions', icon: 'timer' },
  meds: { label: 'Medications', icon: 'pill', children: ['medLogs'] },
  medLogs: { label: 'Medication doses', icon: 'clock', parent: 'meds' },
  achievements: { label: 'Achievements', icon: 'trophy' },
};

export const collectionLabel = (c) => (COLLECTION_INFO[c] ? COLLECTION_INFO[c].label : c);

/** Date-stamped file name, e.g. wellness-backup-2025-01-31.json */
export function datedFilename(base, ext) {
  return `${base}-${toKey(new Date())}.${ext}`;
}

/* ------------------------------------------------------------------ Size formatting */

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/* ------------------------------------------------------------------ CSV */

const LEADING_COLUMNS = ['id', 'date', 'time'];
const TRAILING_COLUMNS = ['createdAt', 'updatedAt'];

function csvValue(value) {
  if (value == null) return '';
  if (Array.isArray(value)) {
    if (value.every((v) => v == null || typeof v !== 'object')) return value.filter((v) => v != null).join('; ');
    return JSON.stringify(value);
  }
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

function csvCell(value) {
  let text = csvValue(value);
  // Neutralise spreadsheet formula injection for text that starts with a formula character.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Ordered list of columns covering every key that appears in `records`. */
export function csvColumns(records) {
  const seen = new Set();
  for (const r of records) Object.keys(r).forEach((k) => seen.add(k));
  const lead = LEADING_COLUMNS.filter((k) => seen.has(k));
  const trail = TRAILING_COLUMNS.filter((k) => seen.has(k));
  const middle = [...seen].filter((k) => !lead.includes(k) && !trail.includes(k));
  return [...lead, ...middle, ...trail];
}

/** Convert records to RFC 4180 CSV text. Nested arrays/objects become JSON. */
export function toCSV(records) {
  const rows = records.slice().sort((a, b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')));
  const cols = csvColumns(rows);
  const lines = [cols.map(csvCell).join(',')];
  for (const r of rows) lines.push(cols.map((c) => csvCell(r[c])).join(','));
  return lines.join('\r\n') + '\r\n';
}

/* ------------------------------------------------------------------ Import validation */

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

function isPlainRecord(x) {
  return x != null && typeof x === 'object' && !Array.isArray(x) && typeof x.id === 'string' && x.id.length > 0;
}

/**
 * Parse and inspect a backup file without changing anything.
 * Returns { ok, error?, snapshot?, rows, unknown, warnings, exportedAt, settingsKeys, totals }.
 * `snapshot` is a cleaned copy containing only valid records, safe to pass to store.importData().
 */
export function analyzeBackup(text, currentCounts = {}) {
  const result = { ok: false, rows: [], unknown: [], warnings: [], exportedAt: null, settingsKeys: 0, totals: { incoming: 0, invalid: 0, current: 0 } };
  if (typeof text !== 'string' || !text.trim()) {
    result.error = 'The file is empty.';
    return result;
  }
  if (text.length > MAX_IMPORT_BYTES) {
    result.error = 'The file is too large to be a Wellness backup.';
    return result;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    result.error = 'The file is not valid JSON.';
    return result;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !parsed.data || typeof parsed.data !== 'object') {
    result.error = 'This file does not look like a Wellness backup (no "data" section found).';
    return result;
  }
  if (parsed.app && parsed.app !== 'wellness') result.warnings.push(`The file says it came from "${String(parsed.app).slice(0, 40)}", not Wellness.`);
  if (parsed.version != null && parsed.version !== 1) result.warnings.push(`Backup format version ${parsed.version} may not be fully compatible.`);

  const exported = parsed.exportedAt ? new Date(parsed.exportedAt) : null;
  if (exported && !Number.isNaN(exported.getTime())) result.exportedAt = exported;

  const clean = { version: 1, settings: {}, data: {} };
  if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
    clean.settings = { ...parsed.settings };
    result.settingsKeys = Object.keys(clean.settings).length;
  } else {
    result.warnings.push('No settings found; your current defaults will be used.');
  }

  for (const c of COLLECTIONS) {
    const list = parsed.data[c];
    const current = currentCounts[c] || 0;
    if (list == null) {
      clean.data[c] = [];
      result.rows.push({ collection: c, incoming: 0, invalid: 0, current, missing: true });
      result.totals.current += current;
      continue;
    }
    if (!Array.isArray(list)) {
      clean.data[c] = [];
      result.warnings.push(`"${collectionLabel(c)}" is not a list and will be imported as empty.`);
      result.rows.push({ collection: c, incoming: 0, invalid: 0, current, missing: true });
      result.totals.current += current;
      continue;
    }
    const valid = [];
    const ids = new Set();
    let invalid = 0;
    for (const item of list) {
      if (!isPlainRecord(item) || ids.has(item.id)) {
        invalid++;
        continue;
      }
      ids.add(item.id);
      valid.push(item);
    }
    clean.data[c] = valid;
    result.rows.push({ collection: c, incoming: valid.length, invalid, current, missing: false });
    result.totals.incoming += valid.length;
    result.totals.invalid += invalid;
    result.totals.current += current;
  }
  result.unknown = Object.keys(parsed.data).filter((k) => !COLLECTIONS.includes(k));
  if (result.unknown.length) result.warnings.push(`Unknown sections will be ignored: ${result.unknown.slice(0, 5).join(', ')}${result.unknown.length > 5 ? '…' : ''}.`);
  if (result.totals.invalid) result.warnings.push(`${result.totals.invalid} malformed or duplicate record(s) will be skipped.`);
  if (!result.totals.incoming && !result.settingsKeys) {
    result.error = 'The backup contains no records or settings.';
    return result;
  }
  result.ok = true;
  result.snapshot = clean;
  return result;
}

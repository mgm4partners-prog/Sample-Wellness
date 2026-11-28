// Medication schedule, dose logging and adherence calculations.
// Pure helpers plus the store writes for take / skip / undo.

import { store } from '../../core/store.js';
import { today, addDays, range, weekday, toTime, timeToMinutes } from '../../core/dates.js';
import { percent } from '../../core/stats.js';

export const FORMS = ['tablet', 'capsule', 'liquid', 'injection', 'inhaler', 'drops', 'cream', 'patch', 'powder', 'spray', 'other'];
export const UNITS = ['mg', 'mcg', 'g', 'ml', 'IU', 'drops', 'puffs', 'tablets', 'capsules', 'units', '%'];

/** Minutes after a scheduled time before a pending dose is shown as overdue. */
export const GRACE_MIN = 60;
/** Minutes before a scheduled time when a dose becomes "due". */
export const DUE_WINDOW_MIN = 30;

export const DEFAULT_TIMES = {
  1: ['08:00'],
  2: ['08:00', '20:00'],
  3: ['08:00', '14:00', '20:00'],
  4: ['08:00', '12:00', '16:00', '20:00'],
  5: ['07:00', '11:00', '15:00', '19:00', '23:00'],
  6: ['06:00', '10:00', '14:00', '18:00', '22:00', '02:00'],
};

const nowMinutes = (now = new Date()) => now.getHours() * 60 + now.getMinutes();

export function sortedTimes(med) {
  return (med.times || []).filter(Boolean).slice().sort();
}

export function isScheduledOn(med, key) {
  if (med.active === false) return false;
  if (med.startDate && key < med.startDate) return false;
  if (med.endDate && key > med.endDate) return false;
  const days = (med.days || []).map(Number);
  return !days.length || days.length === 7 || days.includes(weekday(key));
}

/** Days of the week as a short human string. */
export function daysText(days) {
  const d = (days || []).map(Number).sort();
  if (!d.length || d.length === 7) return 'Every day';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (d.join() === '1,2,3,4,5') return 'Weekdays';
  if (d.join() === '0,6') return 'Weekends';
  return d.map((n) => names[n]).join(', ');
}

export function doseText(med) {
  const parts = [];
  if (med.dose != null && med.dose !== '') parts.push(`${med.dose}${med.unit ? ' ' + med.unit : ''}`);
  if (med.form) parts.push(med.form);
  return parts.join(' · ');
}

function logIndex(logs) {
  const map = new Map();
  for (const l of logs) map.set(`${l.medId}|${l.date}|${l.time}`, l);
  return map;
}

/**
 * All doses scheduled on a day with their status.
 * status: 'taken' | 'skipped' | 'missed' | 'overdue' | 'due' | 'upcoming'
 */
export function dosesFor(meds, logs, key, now = new Date()) {
  const idx = logIndex(logs);
  const t = today();
  const nm = nowMinutes(now);
  const out = [];
  for (const med of meds) {
    if (!isScheduledOn(med, key)) continue;
    for (const time of sortedTimes(med)) {
      const log = idx.get(`${med.id}|${key}|${time}`) || null;
      let status;
      if (log) status = log.status;
      else if (key < t) status = 'missed';
      else if (key > t) status = 'upcoming';
      else {
        const tm = timeToMinutes(time);
        if (nm > tm + GRACE_MIN) status = 'overdue';
        else if (nm >= tm - DUE_WINDOW_MIN) status = 'due';
        else status = 'upcoming';
      }
      out.push({ med, time, log, status, date: key });
    }
  }
  // Logged doses for meds that are no longer scheduled that day still show up.
  for (const log of logs) {
    if (log.date !== key) continue;
    if (out.some((d) => d.log === log)) continue;
    const med = meds.find((m) => m.id === log.medId);
    if (med) out.push({ med, time: log.time, log, status: log.status, date: key });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time) || a.med.name.localeCompare(b.med.name));
}

/** Whether a dose counts towards adherence yet (past days, or today once its time has passed or it was logged). */
function counts(dose) {
  return dose.status !== 'upcoming' && dose.status !== 'due';
}

export function dayAdherence(meds, logs, key, now = new Date()) {
  const doses = dosesFor(meds, logs, key, now);
  const counted = doses.filter(counts);
  const taken = counted.filter((d) => d.status === 'taken').length;
  const skipped = counted.filter((d) => d.status === 'skipped').length;
  return {
    scheduled: doses.length,
    counted: counted.length,
    taken,
    skipped,
    missed: counted.length - taken - skipped,
    pending: doses.length - counted.length,
    pct: counted.length ? percent(taken, counted.length) : null,
  };
}

/** Aggregate adherence between two day keys (inclusive). */
export function adherence(meds, logs, from, to = today(), now = new Date()) {
  const tot = { counted: 0, taken: 0, skipped: 0, missed: 0 };
  for (const key of range(from, to)) {
    const d = dayAdherence(meds, logs, key, now);
    tot.counted += d.counted;
    tot.taken += d.taken;
    tot.skipped += d.skipped;
    tot.missed += d.missed;
  }
  return { ...tot, pct: tot.counted ? percent(tot.taken, tot.counted) : null };
}

export function adherenceLastDays(meds, logs, days, now = new Date()) {
  return adherence(meds, logs, addDays(today(), -(days - 1)), today(), now);
}

/** Adherence per medication over the last `days` days. */
export function perMedAdherence(meds, logs, days, now = new Date()) {
  return meds.map((med) => {
    const res = adherenceLastDays([med], logs.filter((l) => l.medId === med.id), days, now);
    return { med, ...res };
  }).filter((r) => r.counted > 0);
}

/** Next pending doses from now, looking ahead `daysAhead` days. */
export function upcomingDoses(meds, logs, limit = 6, daysAhead = 3, now = new Date()) {
  const out = [];
  const t = today();
  for (let i = 0; i <= daysAhead && out.length < limit; i++) {
    const key = addDays(t, i);
    for (const d of dosesFor(meds, logs, key, now)) {
      if (d.log) continue;
      if (i === 0 && (d.status === 'overdue')) continue;
      out.push(d);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Scheduled doses per week day average, used for days-of-supply estimates. */
export function dosesPerDay(med) {
  const perDay = sortedTimes(med).length;
  const days = (med.days || []).length;
  return days && days < 7 ? (perDay * days) / 7 : perDay;
}

export function stockInfo(med) {
  if (med.stock == null || med.stock === '') return null;
  const stock = Number(med.stock);
  const perDay = dosesPerDay(med);
  const daysLeft = perDay ? Math.floor(stock / perDay) : null;
  const threshold = med.refillAt == null || med.refillAt === '' ? null : Number(med.refillAt);
  return {
    stock,
    daysLeft,
    threshold,
    low: threshold != null ? stock <= threshold : daysLeft != null && daysLeft <= 3,
    empty: stock <= 0,
  };
}

export function lowStock(meds) {
  return meds
    .filter((m) => m.active !== false)
    .map((med) => ({ med, info: stockInfo(med) }))
    .filter((x) => x.info && x.info.low);
}

/* ------------------------------------------------------------ writes */

function adjustStock(medId, delta) {
  const med = store.get('meds', medId);
  if (!med || med.stock == null || med.stock === '') return;
  store.update('meds', medId, { stock: Math.max(0, Number(med.stock) + delta) });
}

function existingLog(medId, date, time) {
  return store.list('medLogs').find((l) => l.medId === medId && l.date === date && l.time === time) || null;
}

export function takeDose(med, date, time) {
  const prev = existingLog(med.id, date, time);
  const takenAt = date === today() ? toTime() : time;
  if (prev) {
    if (prev.status === 'taken') return prev;
    store.update('medLogs', prev.id, { status: 'taken', takenAt });
  } else {
    store.add('medLogs', { medId: med.id, date, time, takenAt, status: 'taken' });
  }
  adjustStock(med.id, -1);
  return existingLog(med.id, date, time);
}

export function skipDose(med, date, time) {
  const prev = existingLog(med.id, date, time);
  if (prev) {
    if (prev.status === 'skipped') return prev;
    store.update('medLogs', prev.id, { status: 'skipped', takenAt: null });
    if (prev.status === 'taken') adjustStock(med.id, 1);
  } else {
    store.add('medLogs', { medId: med.id, date, time, takenAt: null, status: 'skipped' });
  }
  return existingLog(med.id, date, time);
}

export function undoDose(log) {
  if (!log) return;
  store.remove('medLogs', log.id);
  if (log.status === 'taken') adjustStock(log.medId, 1);
}

/** Take every pending dose for a day at once (returns the count). */
export function takeAll(doses) {
  const pending = doses.filter((d) => !d.log);
  for (const d of pending) takeDose(d.med, d.date, d.time);
  return pending.length;
}

/** Delete a medication and its logs. */
export function deleteMed(med) {
  const logs = store.list('medLogs', (l) => l.medId === med.id);
  store.removeWhere('medLogs', (l) => l.medId === med.id);
  store.remove('meds', med.id);
  return logs;
}

// Sleep calculations: durations across midnight, debt, consistency, tag impact, cycles.

import { list, getSettings } from '../../core/store.js';
import { today, addDays, lastNDays, timeToMinutes, minutesToTime, weekday } from '../../core/dates.js';
import { mean, stdev, clamp, round } from '../../core/stats.js';

export const SLEEP_TAGS = [
  { value: 'caffeine', label: 'Caffeine' },
  { value: 'alcohol', label: 'Alcohol' },
  { value: 'late-meal', label: 'Late meal' },
  { value: 'exercise', label: 'Exercise' },
  { value: 'screen-time', label: 'Screen time' },
  { value: 'stress', label: 'Stress' },
  { value: 'nap', label: 'Daytime nap' },
  { value: 'travel', label: 'Travel' },
  { value: 'reading', label: 'Reading' },
  { value: 'meditation', label: 'Meditation' },
];

export const QUALITY_LABELS = ['Terrible', 'Poor', 'Okay', 'Good', 'Excellent'];
export const QUALITY_SYMBOLS = ['1', '2', '3', '4', '5'];

export const CYCLE_MIN = 90;
export const DEFAULT_LATENCY = 15;

const TAG_LABELS = Object.fromEntries(SLEEP_TAGS.map((t) => [t.value, t.label]));

export const tagLabel = (value) => TAG_LABELS[value] || value;
export const qualityLabel = (q) => (q ? QUALITY_LABELS[q - 1] : 'Not rated');

/** Minutes between bedtime and wake time, wrapping across midnight. */
export function computeDuration(bedtime, wakeTime) {
  if (!bedtime || !wakeTime) return null;
  const diff = (timeToMinutes(wakeTime) - timeToMinutes(bedtime) + 1440) % 1440;
  return diff === 0 ? null : diff;
}

/** Time actually asleep: time in bed minus latency. */
export function asleepMinutes(night) {
  return Math.max(0, (night.durationMin || 0) - (night.latencyMin || 0));
}

/**
 * Bedtime as minutes on a continuous evening scale so that 23:30 and 00:30
 * sit next to each other (times before noon are pushed past midnight).
 */
export function bedtimeScale(hhmm) {
  const m = timeToMinutes(hhmm);
  return m < 720 ? m + 1440 : m;
}

/** Inverse of bedtimeScale, back to 'HH:MM'. */
export const scaleToTime = (mins) => minutesToTime(mins);

/** All nights sorted newest first. */
export function allNights() {
  return list('sleep').sort((a, b) => (a.date === b.date ? (b.createdAt || '').localeCompare(a.createdAt || '') : b.date.localeCompare(a.date)));
}

/** Map of date -> night (newest entry wins when duplicates exist). */
export function nightsByDate(nights = allNights()) {
  const map = {};
  for (const n of nights) if (!map[n.date]) map[n.date] = n;
  return map;
}

export function goalMinutes() {
  return (Number(getSettings().sleepGoalHours) || 8) * 60;
}

/** Nights whose wake day falls in the last `days` days. */
export function recentNights(days, end = today(), nights = allNights()) {
  const from = addDays(end, -(days - 1));
  return nights.filter((n) => n.date >= from && n.date <= end);
}

/**
 * Sleep debt for the last `days` days. Only logged nights count.
 * Returns { debt, surplus, net, logged } in minutes.
 */
export function sleepDebt(days = 7, nights = allNights()) {
  const goal = goalMinutes();
  const byDate = nightsByDate(nights);
  let debt = 0;
  let surplus = 0;
  let logged = 0;
  for (const key of lastNDays(days)) {
    const n = byDate[key];
    if (!n || !n.durationMin) continue;
    logged++;
    const delta = goal - n.durationMin;
    if (delta > 0) debt += delta; else surplus += -delta;
  }
  return { debt, surplus, net: Math.max(0, debt - surplus), logged, days };
}

/**
 * Consistency score (0-100) from the spread of bed and wake times.
 * An average standard deviation of 0 min scores 100; 90 min or more scores 0.
 */
export function consistencyScore(days = 14, nights = allNights()) {
  const recent = recentNights(days, today(), nights).filter((n) => n.bedtime && n.wakeTime);
  if (recent.length < 3) return { score: null, bedSd: null, wakeSd: null, count: recent.length };
  const bedSd = stdev(recent.map((n) => bedtimeScale(n.bedtime)));
  const wakeSd = stdev(recent.map((n) => timeToMinutes(n.wakeTime)));
  const avgSd = (bedSd + wakeSd) / 2;
  const score = Math.round(clamp(100 - (avgSd / 90) * 100, 0, 100));
  return { score, bedSd: round(bedSd), wakeSd: round(wakeSd), count: recent.length };
}

export function consistencyLabel(score) {
  if (score == null) return 'Need 3+ nights';
  if (score >= 85) return 'Very regular';
  if (score >= 65) return 'Fairly regular';
  if (score >= 40) return 'Somewhat irregular';
  return 'Irregular';
}

/** Average bedtime / wake time as 'HH:MM'. */
export function averageTimes(nights) {
  const withTimes = nights.filter((n) => n.bedtime && n.wakeTime);
  if (!withTimes.length) return { bedtime: null, wakeTime: null };
  return {
    bedtime: scaleToTime(mean(withTimes.map((n) => bedtimeScale(n.bedtime)))),
    wakeTime: minutesToTime(mean(withTimes.map((n) => timeToMinutes(n.wakeTime)))),
  };
}

/**
 * Sleep score (0-100) for one night: duration vs goal (50), quality (30),
 * awakenings (10) and time to fall asleep (10).
 */
export function nightScore(night, goal = goalMinutes()) {
  if (!night || !night.durationMin) return null;
  const durRatio = night.durationMin / goal;
  const durPts = durRatio >= 1 ? Math.max(40, 50 - (durRatio - 1) * 40) : 50 * clamp(durRatio, 0, 1) ** 1.5;
  const qualPts = night.quality ? ((night.quality - 1) / 4) * 30 : 15;
  const wakePts = clamp(10 - (night.awakenings || 0) * 2.5, 0, 10);
  const latency = night.latencyMin ?? DEFAULT_LATENCY;
  const latPts = latency <= 20 ? 10 : clamp(10 - (latency - 20) / 4, 0, 10);
  return Math.round(durPts + qualPts + wakePts + latPts);
}

export function scoreTone(score) {
  if (score == null) return 'neutral';
  if (score >= 80) return 'success';
  if (score >= 60) return 'info';
  if (score >= 40) return 'warning';
  return 'danger';
}

/**
 * For each tag, compare nights with the tag vs nights without it.
 * Returns rows sorted by the absolute quality difference.
 */
export function tagImpact(nights = allNights(), minSamples = 2) {
  const rows = [];
  for (const tag of SLEEP_TAGS) {
    const withTag = nights.filter((n) => (n.tags || []).includes(tag.value));
    const without = nights.filter((n) => !(n.tags || []).includes(tag.value));
    if (!withTag.length) continue;
    const qWith = mean(withTag.map((n) => n.quality));
    const qWithout = mean(without.map((n) => n.quality));
    const dWith = mean(withTag.map((n) => n.durationMin));
    const dWithout = mean(without.map((n) => n.durationMin));
    const enough = withTag.length >= minSamples && without.length >= minSamples;
    rows.push({
      tag: tag.value,
      label: tag.label,
      countWith: withTag.length,
      countWithout: without.length,
      qualityWith: qWith,
      qualityWithout: qWithout,
      qualityDiff: enough && qWith != null && qWithout != null ? qWith - qWithout : null,
      durationWith: dWith,
      durationWithout: dWithout,
      durationDiff: enough && dWith != null && dWithout != null ? dWith - dWithout : null,
      enough,
    });
  }
  return rows.sort((a, b) => Math.abs(b.qualityDiff ?? -1) - Math.abs(a.qualityDiff ?? -1));
}

/** Average duration and quality per weekday (0 = Sunday) of the wake day. */
export function weekdayAverages(nights) {
  const buckets = Array.from({ length: 7 }, () => []);
  for (const n of nights) buckets[weekday(n.date)].push(n);
  return buckets.map((items, wd) => ({
    weekday: wd,
    count: items.length,
    duration: mean(items.map((n) => n.durationMin)),
    quality: mean(items.map((n) => n.quality)),
  }));
}

/** Bedtimes that let you wake at `wakeTime` after complete 90-minute cycles. */
export function bedtimesForWake(wakeTime, latency = DEFAULT_LATENCY, cycles = [6, 5, 4, 3]) {
  const wake = timeToMinutes(wakeTime);
  return cycles.map((c) => ({
    cycles: c,
    time: minutesToTime(wake - latency - c * CYCLE_MIN),
    sleepMin: c * CYCLE_MIN,
  }));
}

/** Wake times if you go to bed at `bedtime` (defaults to now). */
export function wakeTimesForBed(bedtime, latency = DEFAULT_LATENCY, cycles = [3, 4, 5, 6]) {
  const bed = timeToMinutes(bedtime);
  return cycles.map((c) => ({
    cycles: c,
    time: minutesToTime(bed + latency + c * CYCLE_MIN),
    sleepMin: c * CYCLE_MIN,
  }));
}

/** Cycle count that best matches the user's goal, used to highlight a suggestion. */
export function recommendedCycles(goal = goalMinutes()) {
  return clamp(Math.round(goal / CYCLE_MIN), 3, 6);
}

/** Typical latency from recent history, falling back to the default. */
export function typicalLatency(nights = allNights()) {
  const vals = nights.slice(0, 14).map((n) => n.latencyMin).filter((v) => v != null);
  const m = mean(vals);
  return m == null ? DEFAULT_LATENCY : Math.round(m);
}

/** Validate form values. Returns an error string or null. */
export function validateNight(values, { existingId, nights = allNights() } = {}) {
  if (!values.date) return 'Choose the date you woke up.';
  if (values.date > today()) return 'The wake date cannot be in the future.';
  if (!values.bedtime || !values.wakeTime) return 'Enter both bedtime and wake time.';
  const dur = computeDuration(values.bedtime, values.wakeTime);
  if (!dur) return 'Bedtime and wake time cannot be the same.';
  if (dur > 16 * 60) return 'That is more than 16 hours. Check the times (24-hour clock).';
  if (values.latencyMin != null && (values.latencyMin < 0 || values.latencyMin >= dur)) return 'Time to fall asleep must be shorter than the time in bed.';
  if (values.awakenings != null && (values.awakenings < 0 || values.awakenings > 30)) return 'Awakenings should be between 0 and 30.';
  const clash = nights.find((n) => n.date === values.date && n.id !== existingId);
  if (clash) return 'A night is already logged for this wake date. Edit that entry instead.';
  return null;
}

/** Normalize raw form values into a record ready for the store. */
export function toRecord(values) {
  return {
    date: values.date,
    bedtime: values.bedtime,
    wakeTime: values.wakeTime,
    durationMin: computeDuration(values.bedtime, values.wakeTime),
    quality: values.quality ? Number(values.quality) : null,
    awakenings: values.awakenings ?? 0,
    latencyMin: values.latencyMin ?? null,
    tags: Array.isArray(values.tags) ? values.tags : [],
    note: (values.note || '').trim(),
  };
}

/** Pick tips relevant to the user's recent patterns. */
export function personalTips(nights = allNights()) {
  const tips = [];
  const recent = recentNights(14, today(), nights);
  const goal = goalMinutes();
  const avgDur = mean(recent.map((n) => n.durationMin));
  const cons = consistencyScore(14, nights);
  const latency = mean(recent.map((n) => n.latencyMin));
  const tagCount = (tag) => recent.filter((n) => (n.tags || []).includes(tag)).length;

  if (avgDur != null && avgDur < goal - 30) {
    tips.push({ icon: 'clock', title: 'Protect your sleep window', text: 'You are averaging less than your goal. Try moving bedtime 15 minutes earlier each few days until you reach it.' });
  }
  if (cons.score != null && cons.score < 65) {
    tips.push({ icon: 'calendar', title: 'Keep a steady schedule', text: 'Your bed and wake times vary a lot. A consistent wake time, even on weekends, is one of the strongest levers for better sleep.' });
  }
  if (latency != null && latency > 25) {
    tips.push({ icon: 'wind', title: 'Wind down earlier', text: 'It takes you a while to fall asleep. A dim, screen-free half hour before bed and a cool room can help.' });
  }
  if (tagCount('caffeine') >= 3) {
    tips.push({ icon: 'coffee', title: 'Watch afternoon caffeine', text: 'Caffeine can linger for many hours. Consider a cut-off around early afternoon.' });
  }
  if (tagCount('screen-time') >= 3) {
    tips.push({ icon: 'eye', title: 'Screens off before bed', text: 'Bright screens late at night can delay sleepiness. Try night mode or swap for a book.' });
  }
  if (tagCount('alcohol') >= 2) {
    tips.push({ icon: 'moon', title: 'Alcohol and deep sleep', text: 'Alcohol may help you drift off but tends to fragment sleep later in the night.' });
  }
  if (tagCount('stress') >= 3) {
    tips.push({ icon: 'brain', title: 'Park your worries', text: 'Jot tomorrow\'s to-dos down before bed so your mind does not have to hold them.' });
  }
  const general = [
    { icon: 'sun', title: 'Get morning light', text: 'Daylight soon after waking helps anchor your body clock.' },
    { icon: 'bed', title: 'Bed is for sleep', text: 'If you cannot sleep after about 20 minutes, get up and do something calm until you feel sleepy.' },
    { icon: 'activity', title: 'Move during the day', text: 'Regular activity supports deeper sleep; finish intense workouts a few hours before bed.' },
  ];
  for (const g of general) if (tips.length < 4) tips.push(g);
  return tips;
}

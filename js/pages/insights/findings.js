// Aggregations and auto-generated observations for the Insights page.

import { weekday, startOfWeek, WEEKDAYS_LONG, WEEKDAYS_SHORT, formatDay, addDays } from '../../core/dates.js';
import { mean, sum, round, streaks, formatNumber } from '../../core/stats.js';
import {
  METRICS, METRIC_BY_ID, metricSeries, metricGoal, trackersLogged, habitProgress, isHabitScheduled, habitCreatedDay,
} from './metrics.js';
import { rankSuggested, MIN_PAIRS, strengthWord } from './correlations.js';

const present = (values) => values.filter((v) => v != null);

/** Summary numbers for one metric over a list of days. */
export function summarize(ds, metric, days) {
  const values = metricSeries(ds, metric, days);
  const vals = present(values);
  return {
    values,
    count: vals.length,
    mean: vals.length ? mean(vals) : null,
    total: vals.length ? sum(vals) : null,
    min: vals.length ? Math.min(...vals) : null,
    max: vals.length ? Math.max(...vals) : null,
  };
}

/** Relative change between two means, or null. */
export function changeBetween(current, previous) {
  if (current == null || previous == null || previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

/** Whether a change is good news for this metric: true, false or null (neutral). */
export function isImprovement(metric, delta) {
  if (delta == null || metric.higherIsBetter == null || Math.abs(delta) < 0.02) return null;
  return metric.higherIsBetter ? delta > 0 : delta < 0;
}

/* ---------------------------------------------------------------- Weekdays */

/** Mean value per weekday, in week order starting at `weekStart`. */
export function weekdayStats(ds, metric, days, weekStart = 1) {
  const values = metricSeries(ds, metric, days);
  const buckets = Array.from({ length: 7 }, () => []);
  values.forEach((v, i) => { if (v != null) buckets[weekday(days[i])].push(v); });
  const order = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
  return order.map((wd) => ({ weekday: wd, label: WEEKDAYS_SHORT[wd], long: WEEKDAYS_LONG[wd], mean: buckets[wd].length ? mean(buckets[wd]) : null, count: buckets[wd].length }));
}

/** Best and worst weekday for a metric (needs two weekdays with data). */
export function bestWorstWeekday(stats, metric) {
  const withData = stats.filter((s) => s.mean != null);
  if (withData.length < 2) return null;
  const sorted = withData.slice().sort((a, b) => b.mean - a.mean);
  const [high, low] = [sorted[0], sorted[sorted.length - 1]];
  if (metric.higherIsBetter === false) return { best: low, worst: high };
  return { best: high, worst: low };
}

/* ---------------------------------------------------------------- Weekly table */

/** Rows of { weekStart, days, values: { metricId: number|null } } (newest first). */
export function weeklyRows(ds, days, metrics, weekStart = 1) {
  const groups = new Map();
  for (const d of days) {
    const k = startOfWeek(d, weekStart);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  const rows = [];
  for (const [start, wDays] of groups) {
    const values = {};
    for (const m of metrics) {
      const vals = present(metricSeries(ds, m, wDays));
      values[m.id] = !vals.length ? null : m.weekly === 'total' ? sum(vals) : mean(vals);
    }
    rows.push({ weekStart: start, days: wDays, partial: wDays.length < 7, values });
  }
  return rows.reverse();
}

/* ---------------------------------------------------------------- Habits */

/** Completion rate per habit over the days it was scheduled. */
export function habitRates(ds, days) {
  return ds.habits.map((hb) => {
    const created = habitCreatedDay(hb);
    const due = days.filter((d) => isHabitScheduled(hb, d) && (!created || created <= d));
    const done = due.filter((d) => habitProgress(ds, hb, d).done).length;
    return { habit: hb, due: due.length, done, rate: due.length ? done / due.length : null };
  }).filter((x) => x.due > 0);
}

/* ---------------------------------------------------------------- Goal attainment */

const GOAL_RULES = {
  water: (v, g) => v >= g,
  sleep: (v, g) => v >= g,
  mindful: (v, g) => v >= g,
  focus: (v, g) => v >= g,
  protein: (v, g) => v >= g,
  calories: (v, g) => Math.abs(v - g) / g <= 0.1,
};

export function goalHits(ds, metric, days, settings) {
  const goal = metricGoal(metric, settings);
  const rule = GOAL_RULES[metric.id];
  if (!goal || !rule) return null;
  const vals = present(metricSeries(ds, metric, days));
  if (!vals.length) return null;
  const hits = vals.filter((v) => rule(v, goal)).length;
  return { goal, hits, logged: vals.length, rate: hits / vals.length };
}

/* ---------------------------------------------------------------- Insight cards */

const pctText = (x) => `${Math.round(Math.abs(x) * 100)}%`;

function changeInsights(ds, current, previous, periodLabel) {
  const out = [];
  for (const m of METRICS) {
    if (m.higherIsBetter == null && m.id !== 'weight') continue;
    const a = summarize(ds, m, current);
    const b = summarize(ds, m, previous);
    if (a.count < 3 || b.count < 3) continue;
    const useTotal = m.weekly === 'total';
    const cur = useTotal ? a.total / current.length : a.mean;
    const prev = useTotal ? b.total / previous.length : b.mean;
    const delta = changeBetween(cur, prev);
    if (delta == null || Math.abs(delta) < 0.05) continue;
    const good = isImprovement(m, delta);
    out.push({
      weight: Math.abs(delta),
      icon: delta > 0 ? 'trendUp' : 'trendDown',
      tone: good == null ? 'info' : good ? 'success' : 'warning',
      title: `${m.label} ${delta > 0 ? 'up' : 'down'} ${pctText(delta)}`,
      text: `Your ${useTotal ? 'daily average ' : 'average '}${m.label.toLowerCase()} ${delta > 0 ? 'rose' : 'fell'} from ${m.format(prev)} to ${m.format(cur)} compared with the previous ${periodLabel}.`,
      href: m.page,
    });
  }
  return out.sort((x, y) => y.weight - x.weight).slice(0, 4);
}

function goalInsights(ds, days, settings) {
  const out = [];
  for (const id of ['water', 'sleep', 'calories', 'protein', 'mindful', 'focus']) {
    const m = METRIC_BY_ID[id];
    const g = goalHits(ds, m, days, settings);
    if (!g || g.logged < 3) continue;
    const verb = id === 'calories' ? 'stayed within 10% of your calorie goal' : `reached your ${m.label.toLowerCase()} goal of ${m.format(g.goal)}`;
    out.push({
      weight: Math.abs(g.rate - 0.5),
      icon: g.rate >= 0.7 ? 'trophy' : 'target',
      tone: g.rate >= 0.7 ? 'success' : g.rate >= 0.4 ? 'info' : 'warning',
      title: `${m.label} goal: ${Math.round(g.rate * 100)}% of days`,
      text: `You ${verb} on ${g.hits} of ${g.logged} logged day${g.logged === 1 ? '' : 's'}.${g.rate < 0.4 ? ' A smaller, easier target may help build momentum.' : ''}`,
      href: m.page,
    });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 3);
}

function weekdayInsight(ds, days, settings) {
  for (const id of ['mood', 'energy', 'sleep']) {
    const m = METRIC_BY_ID[id];
    const stats = weekdayStats(ds, m, days, settings.weekStart ?? 1);
    if (stats.filter((s) => s.count >= 2).length < 4) continue;
    const bw = bestWorstWeekday(stats.filter((s) => s.count >= 2), m);
    if (!bw) continue;
    const spread = Math.abs(bw.best.mean - bw.worst.mean);
    if (spread < Math.abs(mean([bw.best.mean, bw.worst.mean])) * 0.06) continue;
    return {
      icon: 'calendar', tone: 'info',
      title: `${bw.best.long}s are your best ${m.label.toLowerCase()} days`,
      text: `${m.label} averages ${m.format(bw.best.mean)} on ${bw.best.long}s and ${m.format(bw.worst.mean)} on ${bw.worst.long}s. Plan something restorative for ${bw.worst.long}s.`,
      href: m.page,
    };
  }
  return null;
}

function correlationInsight(ds, days) {
  const top = rankSuggested(ds, days).find((c) => c.n >= MIN_PAIRS && c.r != null && Math.abs(c.r) >= 0.3);
  if (!top) return null;
  return {
    icon: 'activity', tone: 'accent',
    title: `${top.mx.label} and ${top.my.label.toLowerCase()} move together`,
    text: `There is ${strengthWord(top.r)} ${top.r > 0 ? 'positive' : 'negative'} link (r = ${round(top.r, 2)}) across ${top.n} days. ${top.pair.question}`,
    href: null,
  };
}

function habitInsight(ds, days) {
  const rates = habitRates(ds, days).filter((x) => x.due >= 3);
  if (!rates.length) return [];
  const sorted = rates.slice().sort((a, b) => b.rate - a.rate);
  const out = [];
  const best = sorted[0];
  out.push({
    icon: 'flame', tone: 'success',
    title: `Most consistent: ${best.habit.name}`,
    text: `Completed on ${best.done} of ${best.due} scheduled days (${Math.round(best.rate * 100)}%).`,
    href: '/habits',
  });
  const worst = sorted[sorted.length - 1];
  if (sorted.length > 1 && worst.rate < 0.5) {
    out.push({
      icon: 'help', tone: 'warning',
      title: `${worst.habit.name} needs attention`,
      text: `Done on ${worst.done} of ${worst.due} scheduled days. Try attaching it to something you already do every day.`,
      href: '/habits',
    });
  }
  return out;
}

function weightInsight(ds, days) {
  const recs = ds.bodyAll.filter((r) => r.date >= days[0] && r.date <= days[days.length - 1]);
  if (recs.length < 2) return null;
  const m = METRIC_BY_ID.weight;
  const first = recs[0];
  const last = recs[recs.length - 1];
  const delta = round((last.weightKg - first.weightKg), 2);
  const shown = round(Math.abs(m.value(ds, last.date) - m.value(ds, first.date)), 1);
  return {
    icon: 'scale', tone: 'info',
    title: delta === 0 ? 'Weight held steady' : `Weight ${delta > 0 ? 'up' : 'down'} ${m.format(shown)}`,
    text: `From ${m.format(m.value(ds, first.date))} on ${formatDay(first.date)} to ${m.format(m.value(ds, last.date))} on ${formatDay(last.date)} (${recs.length} weigh-ins).`,
    href: '/body',
  };
}

function workoutInsight(ds, days, settings) {
  const m = METRIC_BY_ID.workouts;
  const total = sum(present(metricSeries(ds, m, days)));
  if (!total && !ds.firstDate.workouts) return null;
  const perWeek = (total / days.length) * 7;
  const goal = settings.workoutGoalPerWeek || 3;
  return {
    icon: 'dumbbell', tone: perWeek >= goal ? 'success' : 'warning',
    title: `${formatNumber(perWeek, 1)} workouts per week`,
    text: perWeek >= goal
      ? `You are averaging at or above your goal of ${goal} per week. ${total} sessions in this period.`
      : `Your goal is ${goal} per week. One extra short session a week would close most of the gap.`,
    href: '/workouts',
  };
}

function loggingInsight(ds, days) {
  const loggedDays = days.filter((d) => trackersLogged(ds, d) > 0);
  if (!loggedDays.length) return null;
  const { current, longest } = streaks(loggedDays, days[days.length - 1]);
  return {
    icon: 'checkCircle', tone: loggedDays.length / days.length >= 0.7 ? 'success' : 'info',
    title: `Logged on ${loggedDays.length} of ${days.length} days`,
    text: `Current logging streak: ${current} day${current === 1 ? '' : 's'}. Longest in this period: ${longest}. More complete data makes every insight sharper.`,
    href: null,
  };
}

function moodInsight(ds, days) {
  const m = METRIC_BY_ID.mood;
  const vals = present(metricSeries(ds, m, days));
  if (vals.length < 5) return null;
  const good = vals.filter((v) => v >= 4).length;
  const low = vals.filter((v) => v <= 2).length;
  return {
    icon: good >= low ? 'smile' : 'frown', tone: good >= low * 2 ? 'success' : low > good ? 'warning' : 'info',
    title: `${good} good day${good === 1 ? '' : 's'}, ${low} tough day${low === 1 ? '' : 's'}`,
    text: low > good
      ? 'Tough days outnumbered good ones recently. Be gentle with yourself, and consider talking with someone you trust.'
      : `Your mood averaged ${m.format(mean(vals))} across ${vals.length} days with a check-in.`,
    href: '/mood',
  };
}

/** Build a ranked list of insight cards for the period. */
export function generateInsights(ds, current, previous, settings, periodLabel) {
  const cards = [
    loggingInsight(ds, current),
    ...changeInsights(ds, current, previous, periodLabel),
    correlationInsight(ds, current),
    weekdayInsight(ds, current, settings),
    ...goalInsights(ds, current, settings),
    ...habitInsight(ds, current),
    moodInsight(ds, current),
    workoutInsight(ds, current, settings),
    weightInsight(ds, current),
  ];
  return cards.filter(Boolean);
}

/** Day keys of the week containing `key`. */
export function weekDays(key, weekStart = 1) {
  const start = startOfWeek(key, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

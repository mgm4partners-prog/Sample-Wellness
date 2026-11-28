// Widgets for the Today page. Each widget renders one card from a shared context:
//   ctx = { ds, day, settings, isToday, setDay(key), state, refresh() }
// Widgets never read the store directly; quick actions write through ./actions.js
// and the page re-renders on the resulting store change.

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { button, progressBar, badge, emptyState } from '../../core/ui.js';
import { ring, sparkline } from '../../core/charts.js';
import {
  startOfWeek, addDays, range, weekday, formatTime, formatDuration, WEEKDAYS_SHORT, fromKey, today, lastNDays,
} from '../../core/dates.js';
import { sum, round, percent, formatNumber, clamp } from '../../core/stats.js';
import {
  mlToDisplay, displayToMl, volumeUnit, kgToDisplay, weightUnit, fmtVolume, isImperial,
} from '../../core/units.js';
import {
  entries, habitsForDay, habitProgress, habitSummary, medDoses, mealTotals, latestMood, weightAsOf,
  METRIC_BY_ID, metricValue, metricGoal,
} from '../insights/metrics.js';
import {
  logWater, bumpHabit, decrementHabit, setDoseStatus, openMoodCheckin, openWaterDialog, MOOD_LABELS, MOOD_SYMBOLS,
} from './actions.js';
import { quoteForDay, QUOTE_THEME_ICONS } from '../../data/quotes.js';

/* ---------------------------------------------------------------- Shared bits */

const linkButton = (href, label, iconName = 'plus') =>
  h('a', { class: 'btn btn-soft btn-sm', href }, icon(iconName, { size: 16 }), h('span', label));

const openLink = (href, label) =>
  h('a.dash-open-link', { href, 'aria-label': `Open ${label}`, title: `Open ${label}` }, icon('arrowRight', { size: 16 }));

function widgetCard(w, ctx, { headerExtra, footer } = {}, ...body) {
  return h('section', { class: ['card', 'dash-widget', `dash-w-${w.id}`, `dash-size-${w.size}`], 'aria-labelledby': `dash-h-${w.id}` },
    h('header.dash-widget-head',
      h('span.dash-widget-icon', icon(w.icon, { size: 18 })),
      h('h3.dash-widget-title', { id: `dash-h-${w.id}` }, w.title),
      h('div.dash-widget-extra', headerExtra, w.page && openLink(`#${w.page}`, w.title))),
    h('div.dash-widget-body', body),
    footer && h('footer.dash-widget-foot', footer));
}

function miniEmpty(iconName, text, action) {
  const el = emptyState({ icon: iconName, title: text.title, text: text.body, action });
  el.classList.add('dash-empty');
  return el;
}

function goalTone(value, goal) {
  if (value == null || !goal) return 'neutral';
  const r = value / goal;
  if (r >= 1) return 'success';
  if (r >= 0.5) return 'accent';
  return 'warning';
}

function stars(n, max = 5) {
  return h('span.dash-stars', { 'aria-label': `${n} of ${max}` },
    Array.from({ length: max }, (_, i) => h('span', { class: i < n ? 'is-on' : '' }, icon('star', { size: 14 }))));
}

function moodFace(score) {
  if (score == null) return 'meh';
  if (score >= 4) return 'smile';
  if (score <= 2) return 'frown';
  return 'meh';
}

/* ---------------------------------------------------------------- Quote */

function renderQuote(w, ctx) {
  const offset = ctx.state.quoteOffset || 0;
  const q = quoteForDay(ctx.day, offset);
  return widgetCard(w, ctx, {
    headerExtra: button('', {
      variant: 'ghost', size: 'sm', icon: 'refresh', attrs: { 'aria-label': 'Show another quote' },
      onClick: () => { ctx.state.quoteOffset = offset + 1; ctx.refresh(); },
    }),
  },
  h('figure.dash-quote',
    h('span.dash-quote-icon', icon(QUOTE_THEME_ICONS[q.theme] || 'sparkles', { size: 22 })),
    h('blockquote', q.text),
    h('figcaption', offset ? `Quote ${q.index + 1} of the collection` : 'Quote of the day')));
}

/* ---------------------------------------------------------------- Daily rings */

function ringItem({ label, value, goal, display, sub, color, href }) {
  const pct = goal ? clamp(value / goal, 0, 1) : 0;
  return h('a.dash-ring-item', { href, 'aria-label': `${label}: ${display}${goal ? `, ${Math.round(pct * 100)}% of goal` : ''}` },
    ring({ value: value || 0, max: goal || 1, size: 84, stroke: 8, label: goal ? `${Math.round(pct * 100)}%` : '—', color }),
    h('strong', label),
    h('small', display),
    sub && h('small.dash-ring-sub', sub));
}

function renderRings(w, ctx) {
  const { ds, day, settings } = ctx;
  const hs = habitSummary(ds, day);
  const waterMl = sum(entries(ds, 'water', day).map((x) => x.ml));
  const sleepMin = sum(entries(ds, 'sleep', day).map((x) => x.durationMin));
  const kcal = mealTotals(entries(ds, 'meals', day)).kcal;
  const mindful = round(sum(entries(ds, 'meditations', day).map((x) => x.durationSec)) / 60, 0);
  const focus = sum(entries(ds, 'focusSessions', day).map((x) => x.durationMin));
  const items = [
    { label: 'Habits', value: hs.done, goal: hs.total, display: hs.total ? `${hs.done}/${hs.total}` : 'None due', color: 'var(--accent)', href: '#/habits' },
    { label: 'Water', value: waterMl, goal: settings.waterGoalMl, display: fmtVolume(waterMl), color: 'var(--series-2)', href: '#/water' },
    { label: 'Sleep', value: sleepMin, goal: settings.sleepGoalHours * 60, display: sleepMin ? formatDuration(sleepMin) : 'Not logged', color: 'var(--series-5)', href: '#/sleep' },
    { label: 'Calories', value: kcal, goal: settings.calorieGoal, display: `${formatNumber(kcal)} kcal`, color: 'var(--series-3)', href: '#/nutrition' },
    { label: 'Mindful', value: mindful, goal: settings.mindfulMinutesGoal, display: `${mindful} min`, color: 'var(--series-6)', href: '#/mindfulness' },
    { label: 'Focus', value: focus, goal: settings.focusMinutesGoal, display: `${focus} min`, color: 'var(--series-4)', href: '#/focus' },
  ];
  const scored = items.filter((x) => x.goal);
  const met = scored.filter((x) => x.value >= x.goal).length;
  const score = scored.length ? Math.round((sum(scored.map((x) => clamp(x.value / x.goal, 0, 1))) / scored.length) * 100) : 0;
  return widgetCard(w, ctx, { headerExtra: badge(`${met}/${scored.length} goals met`, met === scored.length && met ? 'success' : 'neutral') },
    h('div.dash-rings-layout',
      h('div.dash-day-score',
        ring({ value: score, max: 100, size: 128, stroke: 12, label: `${score}`, sublabel: 'day score' }),
        h('p', score >= 100 ? 'Every goal hit. Outstanding!' : score >= 70 ? 'Strong day so far.' : score >= 30 ? 'Good progress, keep going.' : 'A fresh start. Pick one goal to move.')),
      h('div.dash-rings', items.map(ringItem))));
}

/* ---------------------------------------------------------------- Habits */

function habitRow(ctx, habit) {
  const { ds, day } = ctx;
  const p = habitProgress(ds, habit, day);
  const isCount = habit.kind === 'count';
  const color = habit.color || 'var(--accent)';
  const label = isCount ? `${habit.name}: ${p.count} of ${p.target}${habit.unit ? ` ${habit.unit}` : ''}` : habit.name;
  const main = h('button', {
    type: 'button',
    class: ['dash-habit-toggle', p.done && 'is-done'],
    style: { '--habit-color': color },
    'aria-pressed': String(p.done),
    'aria-label': isCount ? `Add one to ${label}` : `${p.done ? 'Uncheck' : 'Check'} ${habit.name}`,
    onclick: () => bumpHabit(ds, habit, day),
  }, p.done ? icon('check', { size: 16 }) : isCount ? icon('plus', { size: 16 }) : null);
  return h('li', { class: ['dash-habit', p.done && 'is-done'], style: { '--habit-color': color } },
    main,
    h('div.dash-habit-main',
      h('span.dash-habit-name', habit.name),
      isCount
        ? h('div.dash-habit-count', progressBar(p.count, p.target, { label })
          , h('small', `${p.count}/${p.target}${habit.unit ? ` ${habit.unit}` : ''}`))
        : habit.category && h('small.dash-habit-cat', habit.category)),
    isCount && p.count > 0 && button('', { variant: 'ghost', size: 'sm', icon: 'minus', attrs: { 'aria-label': `Remove one from ${habit.name}` }, onClick: () => decrementHabit(ds, habit, day) }));
}

function renderHabits(w, ctx) {
  const { ds, day } = ctx;
  if (!ds.habits.length) {
    return widgetCard(w, ctx, {}, miniEmpty('habits', { title: 'No habits yet', body: 'Create a habit and tick it off right here every day.' }, linkButton('#/habits', 'Add a habit')));
  }
  const due = habitsForDay(ds, day);
  if (!due.length) {
    return widgetCard(w, ctx, {}, miniEmpty('calendar', { title: 'Nothing scheduled', body: 'None of your habits are scheduled for this day. Enjoy the breather.' }));
  }
  const { done, total } = habitSummary(ds, day);
  const sorted = due.slice().sort((a, b) => Number(habitProgress(ds, a, day).done) - Number(habitProgress(ds, b, day).done));
  return widgetCard(w, ctx, { headerExtra: badge(`${done}/${total}`, done === total ? 'success' : 'accent') },
    progressBar(done, total, { label: 'Habits completed', tone: done === total ? 'success' : undefined }),
    h('ul.dash-habit-list', sorted.map((hb) => habitRow(ctx, hb))),
    done === total && h('p.dash-celebrate', icon('sparkles', { size: 16 }), 'All habits done for the day!'));
}

/* ---------------------------------------------------------------- Water */

function renderWater(w, ctx) {
  const { ds, day, settings } = ctx;
  const drinks = entries(ds, 'water', day);
  const total = sum(drinks.map((x) => x.ml));
  const goal = settings.waterGoalMl || 2000;
  const left = Math.max(0, goal - total);
  const step = isImperial() ? displayToMl(8) : 250;
  const presets = isImperial() ? [8, 12, 16, 20] : [250, 330, 500, 750];
  return widgetCard(w, ctx, {
    footer: h('div.dash-actions-row',
      button(`+${fmtVolume(step)}`, { variant: 'primary', size: 'sm', icon: 'droplet', onClick: () => logWater(day, Math.round(step)), attrs: { 'aria-keyshortcuts': 'W' } }),
      button('Custom', { variant: 'ghost', size: 'sm', icon: 'plus', onClick: () => openWaterDialog(day, { unitLabel: volumeUnit(), toMl: displayToMl, presets }) })),
  },
  h('div.dash-metric-row',
    ring({ value: total, max: goal, size: 96, stroke: 10, label: `${percent(total, goal)}%`, color: 'var(--series-2)' }),
    h('div.dash-metric-text',
      h('div.dash-big', fmtVolume(total)),
      h('small', `of ${fmtVolume(goal)} goal`),
      h('small', left ? `${fmtVolume(left)} to go · ${drinks.length} drink${drinks.length === 1 ? '' : 's'}` : 'Goal reached!'))),
  drinks.length > 0 && h('div.dash-drink-strip', { 'aria-label': 'Drinks logged' },
    drinks.slice(-8).map((d) => h('span.dash-drink', { title: `${d.drink || 'water'} · ${formatTime(d.time)}` }, `${mlToDisplay(d.ml)}`))));
}

/* ---------------------------------------------------------------- Sleep */

function renderSleep(w, ctx) {
  const { ds, day, settings } = ctx;
  const nights = entries(ds, 'sleep', day);
  if (!nights.length) {
    return widgetCard(w, ctx, {}, miniEmpty('moon', { title: 'No sleep logged', body: 'Log last night to see how rest shapes your day.' }, linkButton('#/sleep', 'Log sleep')));
  }
  const minutes = sum(nights.map((n) => n.durationMin));
  const goalMin = (settings.sleepGoalHours || 8) * 60;
  const main = nights.reduce((a, b) => ((b.durationMin || 0) > (a.durationMin || 0) ? b : a));
  const diff = minutes - goalMin;
  return widgetCard(w, ctx, {},
    h('div.dash-metric-row',
      ring({ value: minutes, max: goalMin, size: 96, stroke: 10, label: formatDuration(minutes), color: 'var(--series-5)' }),
      h('div.dash-metric-text',
        h('div.dash-big', formatDuration(minutes)),
        h('small', diff >= 0 ? `${formatDuration(diff)} over your ${settings.sleepGoalHours}h goal` : `${formatDuration(-diff)} short of ${settings.sleepGoalHours}h`),
        main.quality && stars(main.quality))),
    h('dl.kv.dash-kv',
      h('dt', 'Bedtime'), h('dd', main.bedtime ? formatTime(main.bedtime) : '—'),
      h('dt', 'Woke up'), h('dd', main.wakeTime ? formatTime(main.wakeTime) : '—'),
      main.awakenings != null && [h('dt', 'Awakenings'), h('dd', String(main.awakenings))],
      nights.length > 1 && [h('dt', 'Naps'), h('dd', String(nights.length - 1))]));
}

/* ---------------------------------------------------------------- Nutrition */

function macroBar(label, value, goal, tone) {
  return h('div.dash-macro',
    h('div.between', h('span', label), h('small', `${formatNumber(value)} / ${formatNumber(goal)} g`)),
    progressBar(value, goal, { label: `${label} ${Math.round(value)} of ${goal} grams`, tone }));
}

function renderNutrition(w, ctx) {
  const { ds, day, settings } = ctx;
  const meals = entries(ds, 'meals', day);
  if (!meals.length) {
    return widgetCard(w, ctx, {}, miniEmpty('utensils', { title: 'No meals logged', body: 'Track a meal to see calories and macros against your goals.' }, linkButton('#/nutrition', 'Log a meal')));
  }
  const t = mealTotals(meals);
  const goal = settings.calorieGoal || 2000;
  const left = goal - t.kcal;
  const types = ['breakfast', 'lunch', 'dinner', 'snack'];
  return widgetCard(w, ctx, {},
    h('div.dash-metric-row',
      ring({ value: t.kcal, max: goal, size: 96, stroke: 10, label: formatNumber(t.kcal), sublabel: 'kcal', color: left < 0 ? 'var(--warning)' : 'var(--series-3)' }),
      h('div.dash-metric-text',
        h('div.dash-big', `${formatNumber(Math.abs(left))} kcal`),
        h('small', left >= 0 ? 'remaining today' : 'over your goal'),
        h('div.dash-meal-tags', types.map((tp) => {
          const has = meals.some((m) => m.mealType === tp);
          return h('span', { class: ['dash-meal-tag', has && 'is-on'] }, tp[0].toUpperCase() + tp.slice(1));
        })))),
    h('div.dash-macros',
      macroBar('Protein', t.protein, settings.proteinGoalG || 100, 'success'),
      macroBar('Carbs', t.carbs, settings.carbsGoalG || 250, 'info'),
      macroBar('Fat', t.fat, settings.fatGoalG || 70, 'warning')));
}

/* ---------------------------------------------------------------- Workouts */

function renderWorkouts(w, ctx) {
  const { ds, day, settings } = ctx;
  const ws = startOfWeek(day, settings.weekStart ?? 1);
  const days = range(ws, addDays(ws, 6));
  const perDay = days.map((d) => entries(ds, 'workouts', d));
  const count = sum(perDay.map((x) => x.length));
  const goal = settings.workoutGoalPerWeek || 3;
  const todays = entries(ds, 'workouts', day);
  const minutes = sum(perDay.flat().map((x) => x.durationMin));
  return widgetCard(w, ctx, { headerExtra: badge(`${count}/${goal} this week`, count >= goal ? 'success' : 'accent') },
    h('div.dash-week-dots', { role: 'list', 'aria-label': 'Workouts this week' },
      days.map((d, i) => h('div', { role: 'listitem', class: ['dash-week-dot', perDay[i].length && 'is-on', d === day && 'is-current', d > today() && 'is-future'], title: `${WEEKDAYS_SHORT[weekday(d)]}: ${perDay[i].length} workout(s)` },
        h('span', WEEKDAYS_SHORT[weekday(d)][0]),
        h('i', perDay[i].length ? icon('check', { size: 12 }) : null)))),
    h('p.dash-muted', `${formatDuration(minutes)} active this week${count >= goal ? ' — weekly goal reached!' : `, ${goal - count} more to hit your goal`}.`),
    todays.length
      ? h('ul.dash-mini-list', todays.map((wk) => h('li',
        h('strong', wk.title || wk.type || 'Workout'),
        h('small', [wk.durationMin && formatDuration(wk.durationMin), wk.calories && `${wk.calories} kcal`, wk.intensity && `intensity ${wk.intensity}/5`].filter(Boolean).join(' · ')))))
      : h('div.dash-inline-empty', h('small', 'No workout on this day.'), linkButton('#/workouts', 'Log workout', 'dumbbell')));
}

/* ---------------------------------------------------------------- Mood */

function renderMood(w, ctx) {
  const { ds, day } = ctx;
  const latest = latestMood(ds, day);
  const count = entries(ds, 'moods', day).length;
  const checkin = button(latest ? 'Check in again' : 'Check in', { variant: latest ? 'ghost' : 'primary', size: 'sm', icon: 'smile', onClick: () => openMoodCheckin(day), attrs: { 'aria-keyshortcuts': 'M' } });
  if (!latest) {
    return widgetCard(w, ctx, { footer: h('div.dash-actions-row', checkin) },
      h('div.dash-mood-prompt',
        h('p', 'How are you feeling right now?'),
        h('div.dash-mood-quick', MOOD_SYMBOLS.map((sym, i) => h('button', {
          type: 'button', class: 'dash-mood-btn', 'aria-label': `Feeling ${MOOD_LABELS[i]}`, title: MOOD_LABELS[i],
          onclick: () => openMoodCheckin(day, { score: i + 1 }),
        }, sym)))));
  }
  return widgetCard(w, ctx, { headerExtra: count > 1 && badge(`${count} check-ins`), footer: h('div.dash-actions-row', checkin) },
    h('div.dash-mood-now',
      h('span', { class: `dash-mood-face mood-${latest.score}`, 'aria-hidden': 'true' }, icon(moodFace(latest.score), { size: 40 })),
      h('div',
        h('div.dash-big', MOOD_LABELS[latest.score - 1] || '—'),
        h('small', `${latest.time ? formatTime(latest.time) : ''}${latest.energy ? ` · energy ${latest.energy}/5` : ''}${latest.stress ? ` · stress ${latest.stress}/5` : ''}`))),
    (latest.emotions || []).length > 0 && h('div.dash-tags', latest.emotions.slice(0, 6).map((e) => badge(e, 'accent'))),
    latest.note && h('p.dash-note', latest.note));
}

/* ---------------------------------------------------------------- Mindful + focus */

function minutesWidget(w, ctx, { collection, minutesOf, goal, color, emptyHref, emptyLabel, describe }) {
  const { ds, day } = ctx;
  const items = entries(ds, collection, day);
  const minutes = round(sum(items.map(minutesOf)), 0);
  const week = lastNDays(7, day).map((d) => sum(entries(ds, collection, d).map(minutesOf)));
  return widgetCard(w, ctx, {},
    h('div.dash-metric-row',
      ring({ value: minutes, max: goal || 1, size: 80, stroke: 8, label: `${minutes}`, sublabel: 'min', color }),
      h('div.dash-metric-text',
        h('div.dash-big', `${minutes} / ${goal} min`),
        h('small', items.length ? describe(items) : 'Nothing logged yet'),
        h('div.dash-spark', sparkline(week, { width: 120, height: 26, color }), h('small', '7 days')))),
    !items.length && h('div.dash-inline-empty', linkButton(emptyHref, emptyLabel, 'play')));
}

function renderMindful(w, ctx) {
  return minutesWidget(w, ctx, {
    collection: 'meditations', minutesOf: (x) => (x.durationSec || 0) / 60, goal: ctx.settings.mindfulMinutesGoal || 10,
    color: 'var(--series-6)', emptyHref: '#/mindfulness', emptyLabel: 'Start a session',
    describe: (items) => `${items.length} session${items.length === 1 ? '' : 's'} · ${[...new Set(items.map((x) => x.type))].join(', ')}`,
  });
}

function renderFocus(w, ctx) {
  return minutesWidget(w, ctx, {
    collection: 'focusSessions', minutesOf: (x) => x.durationMin || 0, goal: ctx.settings.focusMinutesGoal || 60,
    color: 'var(--series-4)', emptyHref: '#/focus', emptyLabel: 'Start focusing',
    describe: (items) => `${items.length} session${items.length === 1 ? '' : 's'} · ${items.filter((x) => x.completed).length} completed`,
  });
}

/* ---------------------------------------------------------------- Medications */

function renderMeds(w, ctx) {
  const { ds, day } = ctx;
  if (!ds.meds.length) {
    return widgetCard(w, ctx, {}, miniEmpty('pill', { title: 'No medications', body: 'Add medications or supplements to get a daily checklist.' }, linkButton('#/medications', 'Add medication')));
  }
  const doses = medDoses(ds, day);
  if (!doses.length) return widgetCard(w, ctx, {}, miniEmpty('pill', { title: 'No doses due', body: 'Nothing is scheduled for this day.' }));
  const taken = doses.filter((d) => d.status === 'taken').length;
  return widgetCard(w, ctx, { headerExtra: badge(`${taken}/${doses.length} taken`, taken === doses.length ? 'success' : 'accent') },
    h('ul.dash-dose-list', doses.map((dose) => h('li', { class: ['dash-dose', `is-${dose.status}`] },
      h('span.dash-dose-time', formatTime(dose.time)),
      h('div.dash-dose-main',
        h('strong', dose.med.name),
        h('small', [dose.med.dose && `${dose.med.dose}${dose.med.unit ? ` ${dose.med.unit}` : ''}`, dose.med.instructions].filter(Boolean).join(' · '))),
      h('div.dash-dose-actions',
        button('', { size: 'sm', variant: dose.status === 'taken' ? 'primary' : 'secondary', icon: 'check', attrs: { 'aria-label': `Mark ${dose.med.name} at ${formatTime(dose.time)} taken`, 'aria-pressed': String(dose.status === 'taken') }, onClick: () => setDoseStatus(dose, day, 'taken') }),
        button('', { size: 'sm', variant: dose.status === 'skipped' ? 'danger' : 'ghost', icon: 'x', attrs: { 'aria-label': `Mark ${dose.med.name} at ${formatTime(dose.time)} skipped`, 'aria-pressed': String(dose.status === 'skipped') }, onClick: () => setDoseStatus(dose, day, 'skipped') }))))));
}

/* ---------------------------------------------------------------- Weight */

function renderWeight(w, ctx) {
  const { ds, day, settings } = ctx;
  const { latest, previous } = weightAsOf(ds, day);
  if (!latest) {
    return widgetCard(w, ctx, {}, miniEmpty('scale', { title: 'No weigh-ins', body: 'Record your weight to follow the trend over time.' }, linkButton('#/body', 'Add weigh-in')));
  }
  const unit = weightUnit();
  const delta = previous ? round(kgToDisplay(latest.weightKg) - kgToDisplay(previous.weightKg), 1) : null;
  const goal = settings.weightGoalKg ? kgToDisplay(settings.weightGoalKg) : null;
  const toGoal = goal != null ? round(kgToDisplay(latest.weightKg) - goal, 1) : null;
  const recent = ds.bodyAll.filter((r) => r.date <= day && r.date >= addDays(day, -60)).map((r) => kgToDisplay(r.weightKg));
  return widgetCard(w, ctx, {},
    h('div.dash-weight',
      h('div',
        h('div.dash-big', `${kgToDisplay(latest.weightKg)} ${unit}`),
        h('small', latest.date === day ? 'Logged this day' : `Last weighed ${fromKey(latest.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`)),
      recent.length > 1 && sparkline(recent, { width: 140, height: 40, color: 'var(--series-1)' })),
    h('div.dash-tags',
      delta != null && badge(`${delta > 0 ? '+' : ''}${delta} ${unit} vs previous`, delta === 0 ? 'neutral' : 'info'),
      toGoal != null && badge(Math.abs(toGoal) < 0.1 ? 'At goal weight' : `${Math.abs(toGoal)} ${unit} ${toGoal > 0 ? 'above' : 'below'} goal`, Math.abs(toGoal) < 0.5 ? 'success' : 'neutral')));
}

/* ---------------------------------------------------------------- Goals */

function goalPct(g) {
  if (g.type === 'milestones') {
    const ms = g.milestones || [];
    return ms.length ? (ms.filter((m) => m.done).length / ms.length) * 100 : 0;
  }
  const start = Number(g.start) || 0;
  const target = Number(g.target);
  const current = Number(g.current ?? start);
  if (!target || target === start) return current >= target ? 100 : 0;
  return clamp(((current - start) / (target - start)) * 100, 0, 100);
}

function renderGoals(w, ctx) {
  const active = ctx.ds.goals.filter((g) => (g.status || 'active') === 'active');
  if (!active.length) {
    return widgetCard(w, ctx, {}, miniEmpty('target', { title: 'No active goals', body: 'Set a goal and watch your progress build here.' }, linkButton('#/goals', 'Create a goal')));
  }
  const sorted = active.slice().sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'))).slice(0, 4);
  return widgetCard(w, ctx, { headerExtra: active.length > 4 && badge(`+${active.length - 4} more`) },
    h('ul.dash-goal-list', sorted.map((g) => {
      const pct = Math.round(goalPct(g));
      const daysLeft = g.deadline ? Math.round((fromKey(g.deadline) - fromKey(ctx.day)) / 86400000) : null;
      return h('li.dash-goal', { style: { '--goal-color': g.color || 'var(--accent)' } },
        h('div.between', h('strong', g.title), h('small', `${pct}%`)),
        progressBar(pct, 100, { label: `${g.title} ${pct}%` }),
        daysLeft != null && h('small', { class: daysLeft < 0 ? 'dash-overdue' : 'dash-muted' }, daysLeft < 0 ? `${-daysLeft} days overdue` : daysLeft === 0 ? 'Due today' : `${daysLeft} days left`));
    })));
}

/* ---------------------------------------------------------------- 7-day overview */

const WEEK_ROWS = ['habits', 'water', 'sleep', 'calories', 'mood', 'workouts', 'mindful', 'focus'];

function weekCellClass(m, v, goal) {
  if (v == null) return 'is-empty';
  if (m.id === 'mood') return v >= 4 ? 'is-met' : v >= 3 ? 'is-partial' : 'is-low';
  if (m.id === 'workouts') return v > 0 ? 'is-met' : 'is-empty';
  if (m.id === 'calories') return !goal ? 'is-partial' : Math.abs(v - goal) / goal <= 0.1 ? 'is-met' : v > goal ? 'is-low' : 'is-partial';
  if (m.id === 'habits') return v >= 100 ? 'is-met' : v >= 50 ? 'is-partial' : 'is-low';
  if (!goal) return 'is-partial';
  return v >= goal ? 'is-met' : v >= goal * 0.5 ? 'is-partial' : 'is-low';
}

function shortValue(m, v) {
  if (v == null) return '·';
  if (m.id === 'sleep') return `${round(v, 1)}h`;
  if (m.id === 'habits') return `${v}%`;
  if (m.id === 'mood') return MOOD_SYMBOLS[Math.round(v) - 1] || round(v, 1);
  if (m.id === 'water') return isImperial() ? `${Math.round(v)}` : `${round(v / 1000, 1)}L`;
  if (m.id === 'calories') return v >= 1000 ? `${round(v / 1000, 1)}k` : `${Math.round(v)}`;
  return `${Math.round(v)}`;
}

function renderWeek(w, ctx) {
  const { ds, day, settings } = ctx;
  const days = lastNDays(7, day);
  const rows = WEEK_ROWS.map((id) => METRIC_BY_ID[id]);
  const table = h('table.dash-week-table',
    h('caption.visually-hidden', 'Last seven days at a glance'),
    h('thead', h('tr', h('th', { scope: 'col' }, h('span.visually-hidden', 'Metric')),
      days.map((d) => h('th', { scope: 'col' },
        h('button', { type: 'button', class: ['dash-week-day', d === day && 'is-current'], 'aria-label': `View ${fromKey(d).toDateString()}`, onclick: () => ctx.setDay(d) },
          h('span', WEEKDAYS_SHORT[weekday(d)]), h('small', String(fromKey(d).getDate()))))))),
    h('tbody', rows.map((m) => {
      const goal = metricGoal(m, settings);
      return h('tr',
        h('th', { scope: 'row' }, h('a', { href: `#${m.page}` }, icon(m.icon, { size: 14 }), h('span', m.label === 'Habit completion' ? 'Habits' : m.label))),
        days.map((d) => {
          const v = metricValue(ds, m, d);
          return h('td', { class: weekCellClass(m, v, goal), title: `${m.label}: ${m.format(v)}` }, shortValue(m, v));
        }));
    })));
  const logged = days.filter((d) => WEEK_ROWS.some((id) => metricValue(ds, METRIC_BY_ID[id], d) != null)).length;
  return widgetCard(w, ctx, { headerExtra: badge(`${logged}/7 days logged`, logged >= 5 ? 'success' : 'neutral') },
    h('div.dash-week-scroll', table),
    h('div.dash-week-legend', { 'aria-hidden': 'true' },
      h('span', h('i.is-met'), 'Goal met'), h('span', h('i.is-partial'), 'Partway'), h('span', h('i.is-low'), 'Low'), h('span', h('i.is-empty'), 'No data')));
}

/* ---------------------------------------------------------------- Registry */

export const WIDGETS = [
  { id: 'quote', title: 'Quote of the day', icon: 'sparkles', size: 'wide', description: 'A short line of encouragement that changes daily.', render: renderQuote },
  { id: 'rings', title: 'Daily goals', icon: 'target', size: 'full', description: 'Rings for every daily goal plus an overall day score.', render: renderRings },
  { id: 'habits', title: 'Habits', icon: 'habits', size: 'tall', page: '/habits', description: 'Tick off the habits scheduled for this day.', render: renderHabits },
  { id: 'water', title: 'Water', icon: 'droplet', size: 'md', page: '/water', description: 'Intake against your goal with one-tap logging.', render: renderWater },
  { id: 'mood', title: 'Mood', icon: 'smile', size: 'md', page: '/mood', description: 'Latest check-in and a quick mood logger.', render: renderMood },
  { id: 'sleep', title: 'Last night', icon: 'moon', size: 'md', page: '/sleep', description: 'Sleep duration, timing and quality.', render: renderSleep },
  { id: 'nutrition', title: 'Nutrition', icon: 'utensils', size: 'md', page: '/nutrition', description: 'Calories remaining and macro progress.', render: renderNutrition },
  { id: 'workouts', title: 'Workouts', icon: 'dumbbell', size: 'md', page: '/workouts', description: 'This week versus your weekly workout goal.', render: renderWorkouts },
  { id: 'mindful', title: 'Mindfulness', icon: 'leaf', size: 'sm', page: '/mindfulness', description: 'Mindful minutes today and this week.', render: renderMindful },
  { id: 'focus', title: 'Focus', icon: 'timer', size: 'sm', page: '/focus', description: 'Deep-work minutes against your goal.', render: renderFocus },
  { id: 'meds', title: 'Medications', icon: 'pill', size: 'md', page: '/medications', description: 'Doses due with take and skip buttons.', render: renderMeds },
  { id: 'weight', title: 'Weight', icon: 'scale', size: 'sm', page: '/body', description: 'Latest weigh-in and recent trend.', render: renderWeight },
  { id: 'goals', title: 'Goals', icon: 'target', size: 'md', page: '/goals', description: 'Progress on your active goals.', render: renderGoals },
  { id: 'week', title: 'Last 7 days', icon: 'calendar', size: 'full', description: 'A compact grid of the past week for every tracker.', render: renderWeek },
];

export const DEFAULT_WIDGETS = WIDGETS.map((w) => w.id);

/** Visible widget ids in display order, ignoring unknown ids from older settings. */
export function resolveWidgetOrder(settings) {
  const saved = settings.dashboardWidgets;
  if (!Array.isArray(saved)) return DEFAULT_WIDGETS.slice();
  const known = new Set(DEFAULT_WIDGETS);
  return saved.filter((id, i) => known.has(id) && saved.indexOf(id) === i);
}

/** Render one widget, containing failures so one broken card cannot blank the page. */
export function renderWidget(id, ctx) {
  const w = WIDGETS.find((x) => x.id === id);
  if (!w) return null;
  try {
    return w.render(w, ctx);
  } catch (err) {
    console.error(`Widget ${id} failed`, err);
    return h('section', { class: ['card', 'dash-widget', 'dash-size-sm', 'dash-widget-error'] },
      h('div.dash-widget-body', h('p', `The ${w.title} card could not be shown.`)));
  }
}

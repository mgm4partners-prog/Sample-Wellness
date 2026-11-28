// Exercise library browser and the exercise detail modal
// (how-to cues, personal records and history).

import { h, mount, debounce } from '../../core/dom.js';
import { button, card, emptyState, searchBox, select, segmented, badge, statTile, chip } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { list } from '../../core/store.js';
import { formatDay, relativeDay } from '../../core/dates.js';
import { lineChart } from '../../core/charts.js';
import { kgToDisplay, weightUnit } from '../../core/units.js';
import { EXERCISES, MUSCLES, EQUIPMENT, CATEGORIES, DIFFICULTIES, MEASURES, findExercise } from '../../data/exercises.js';
import { exerciseHistory, personalRecords, allExerciseRecords, formatWeight, formatVolume, formatSet, measureOf } from './calc.js';
import { filterExercises, filterOptions, muscleOptions } from './picker.js';
import { pageModal } from './shared.js';

const PAGE_SIZE = 48;
const HISTORY_ROWS = 10;
const CHART_POINTS = 24;

const difficultyTone = (d) => (d === 'beginner' ? 'success' : d === 'advanced' ? 'danger' : 'warning');

/* ---------------------------------------------------------------- Detail modal */

function recordTiles(records, measure) {
  const unit = MEASURES[measure];
  if (measure !== 'reps') {
    return [
      statTile({ label: `Longest set`, value: records.maxReps ? records.maxReps.value : '—', unit: records.maxReps ? unit : null, icon: 'trophy', hint: records.maxReps ? relativeDay(records.maxReps.date) : 'No sets yet' }),
      statTile({ label: 'Heaviest load', value: records.maxWeight ? kgToDisplay(records.maxWeight.value) : '—', unit: records.maxWeight ? weightUnit() : null, icon: 'dumbbell', hint: records.maxWeight ? relativeDay(records.maxWeight.date) : 'Bodyweight' }),
      statTile({ label: 'Sessions', value: records.sessions, icon: 'calendar' }),
    ];
  }
  return [
    statTile({ label: 'Max weight', value: records.maxWeight ? kgToDisplay(records.maxWeight.value) : '—', unit: records.maxWeight ? weightUnit() : null, icon: 'trophy', hint: records.maxWeight ? `× ${records.maxWeight.reps} · ${relativeDay(records.maxWeight.date)}` : 'No weighted sets' }),
    statTile({ label: 'Est. 1RM (Epley)', value: records.best1RM ? kgToDisplay(records.best1RM.value) : '—', unit: records.best1RM ? weightUnit() : null, icon: 'zap', hint: records.best1RM ? relativeDay(records.best1RM.date) : 'Needs weight and reps' }),
    statTile({ label: 'Best volume', value: records.maxVolume ? formatVolume(records.maxVolume.value) : '—', icon: 'barChart', hint: records.maxVolume ? relativeDay(records.maxVolume.date) : 'Weight × reps per session' }),
    statTile({ label: 'Most reps', value: records.maxReps ? records.maxReps.value : '—', icon: 'activity', hint: `${records.sessions} session${records.sessions === 1 ? '' : 's'}` }),
  ];
}

function progressChart(history, measure) {
  const points = history.slice(0, CHART_POINTS).reverse();
  if (points.length < 2) return h('p.muted.text-sm', 'Log this exercise at least twice to see a progress chart.');
  const labels = points.map((p) => formatDay(p.date, { weekday: false }));
  if (measure !== 'reps' || !points.some((p) => p.best1RM)) {
    return lineChart({ labels, series: [{ name: `Best set (${MEASURES[measure]})`, values: points.map((p) => p.maxReps || null) }], height: 180 });
  }
  return lineChart({
    labels,
    height: 180,
    series: [
      { name: 'Est. 1RM', values: points.map((p) => (p.best1RM ? kgToDisplay(p.best1RM) : null)) },
      { name: 'Top set', values: points.map((p) => (p.maxWeight ? kgToDisplay(p.maxWeight) : null)) },
    ],
  });
}

function historyList(history, name) {
  if (!history.length) return h('p.muted.text-sm', 'No sessions logged yet.');
  return h('ul.wk-history',
    history.slice(0, HISTORY_ROWS).map((entry) => h('li',
      h('div.between',
        h('strong', formatDay(entry.date)),
        h('span.faint.text-sm', entry.title || '')),
      h('div.wk-set-chips', entry.sets.map((st) => h('span.wk-set-chip', formatSet(st, name)))))),
    history.length > HISTORY_ROWS ? h('li.faint.text-sm', `and ${history.length - HISTORY_ROWS} earlier sessions`) : null);
}

/**
 * Show one exercise. handlers = { onLog(name), onStartLive(name) }.
 */
export function openExerciseDetail(name, { onLog, onStartLive } = {}) {
  const lib = findExercise(name);
  const measure = measureOf(name);
  const history = exerciseHistory(list('workouts'), lib ? lib.name : name);
  const records = personalRecords(history);

  const body = h('div.stack-lg.wk-ex-detail',
    lib
      ? h('div.stack',
        h('div.cluster',
          badge(MUSCLES[lib.muscle], 'accent'),
          badge(EQUIPMENT[lib.equipment], 'neutral'),
          badge(CATEGORIES[lib.category], 'info'),
          badge(DIFFICULTIES[lib.difficulty], difficultyTone(lib.difficulty))),
        lib.secondary.length ? h('p.muted.text-sm', `Also works: ${lib.secondary.map((m) => MUSCLES[m]).join(', ')}`) : null,
        h('div',
          h('h3.wk-subhead', 'How to'),
          h('ol.wk-cues', lib.cues.map((c) => h('li', c)))),
        measure !== 'reps' ? h('p.faint.text-sm', `Logged in ${measure} per set.`) : null)
      : h('p.muted', 'Custom exercise (not in the library).'),
    h('section',
      h('h3.wk-subhead', 'Personal records'),
      h('div.wk-record-grid', recordTiles(records, measure))),
    h('section',
      h('h3.wk-subhead', 'Progress'),
      progressChart(history, measure)),
    h('section',
      h('h3.wk-subhead', 'History'),
      historyList(history, name)));

  const m = pageModal({
    title: lib ? lib.name : name,
    size: 'lg',
    body,
    actions: [
      onLog && button('Log with this', { variant: 'ghost', icon: 'edit', onClick: () => { m.close(); onLog(lib ? lib.name : name); } }),
      onStartLive && button('Start live', { variant: 'primary', icon: 'play', onClick: () => { m.close(); onStartLive(lib ? lib.name : name); } }),
    ].filter(Boolean),
  });
  return m;
}

/* ---------------------------------------------------------------- Library tab */

function exerciseCard(ex, record, onOpen) {
  const pr = record && record.records;
  let prText = null;
  if (pr) {
    if (pr.maxWeight) prText = `PR ${formatWeight(pr.maxWeight.value)} × ${pr.maxWeight.reps}`;
    else if (pr.maxReps) prText = `Best ${pr.maxReps.value} ${MEASURES[ex.measure] || 'reps'}`;
  }
  return h('button.wk-lib-card', { type: 'button', onclick: () => onOpen(ex.name) },
    h('div.wk-lib-name', ex.name),
    h('div.wk-lib-meta', `${MUSCLES[ex.muscle]} · ${EQUIPMENT[ex.equipment]}`),
    h('div.cluster.wk-lib-tags',
      badge(CATEGORIES[ex.category], ex.category === 'strength' ? 'accent' : ex.category === 'cardio' ? 'info' : 'neutral'),
      badge(DIFFICULTIES[ex.difficulty], difficultyTone(ex.difficulty))),
    pr ? h('div.wk-lib-pr', icon('trophy', { size: 14 }), h('span', prText || `${pr.sessions} sessions`), h('span.faint', ` · ${pr.sessions}×`)) : null);
}

/**
 * viewState.lib = { q, muscle, equipment, category, difficulty, logged, limit }
 * handlers = { onOpenExercise(name) }
 */
export function renderLibraryTab(container, viewState, handlers) {
  const f = viewState.lib;
  const records = new Map(allExerciseRecords(list('workouts')).map((r) => [r.name.toLowerCase(), r]));
  const customNames = Array.from(records.values()).filter((r) => !findExercise(r.name));
  const resultsSlot = h('div');
  const countEl = h('span.muted.text-sm');

  function renderResults() {
    let items = filterExercises(EXERCISES, f);
    if (f.logged) items = items.filter((ex) => records.has(ex.name.toLowerCase()));
    const limit = f.limit || PAGE_SIZE;
    countEl.textContent = `${items.length} of ${EXERCISES.length} exercises`;
    const showCustom = customNames.length && !f.muscle && !f.equipment && !f.category && !f.difficulty;
    mount(resultsSlot,
      items.length
        ? h('div.wk-lib-grid', items.slice(0, limit).map((ex) => exerciseCard(ex, records.get(ex.name.toLowerCase()), handlers.onOpenExercise)))
        : card({}, emptyState({ icon: 'search', title: 'No exercises match', text: 'Clear a filter or try another search term.' })),
      items.length > limit
        ? h('div.wk-center', button(`Show more (${items.length - limit})`, { variant: 'secondary', icon: 'chevronDown', onClick: () => { f.limit = limit + PAGE_SIZE; renderResults(); } }))
        : null,
      showCustom ? h('section.wk-section',
        h('h3.section-title', 'Your custom exercises'),
        h('div.cluster', customNames
          .filter((r) => !f.q || r.name.toLowerCase().includes(f.q.toLowerCase()))
          .map((r) => chip(r.name, { onClick: () => handlers.onOpenExercise(r.name) })))) : null);
  }

  const reset = () => { f.limit = PAGE_SIZE; renderResults(); };
  const onSearch = debounce((value) => { f.q = value; reset(); }, 120);
  const loggedToggle = h('label.check.wk-logged-toggle',
    h('input', { type: 'checkbox', checked: !!f.logged, onchange: (e) => { f.logged = e.target.checked; reset(); } }),
    h('span', 'Only exercises I have logged'));

  mount(container,
    h('div.wk-toolbar.wk-lib-toolbar',
      searchBox(onSearch, { placeholder: 'Search exercises', value: f.q || '' }),
      h('div.wk-lib-filters',
        select('muscle', muscleOptions(), f.muscle, { onChange: (e) => { f.muscle = e.target.value; reset(); } }),
        select('equipment', filterOptions(EQUIPMENT, 'All equipment'), f.equipment, { onChange: (e) => { f.equipment = e.target.value; reset(); } }),
        select('difficulty', filterOptions(DIFFICULTIES, 'Any level'), f.difficulty, { onChange: (e) => { f.difficulty = e.target.value; reset(); } })),
      h('div.wk-lib-row',
        segmented([{ value: '', label: 'All' }, ...Object.entries(CATEGORIES).map(([value, label]) => ({ value, label }))], f.category, (v) => { f.category = v; reset(); }),
        loggedToggle,
        countEl)),
    resultsSlot);
  renderResults();
}

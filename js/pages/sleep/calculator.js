// Bedtime calculator based on 90-minute sleep cycles.

import { h, mount } from '../../core/dom.js';
import { toTime, formatTime, formatDuration } from '../../core/dates.js';
import { card, field, input, segmented, badge } from '../../core/ui.js';
import { bedtimesForWake, wakeTimesForBed, recommendedCycles, typicalLatency, CYCLE_MIN } from './model.js';

/**
 * Build the calculator card. `state` keeps the chosen mode and times between
 * re-renders of the page so the user's input is not lost.
 */
export function calculatorCard(state) {
  const results = h('div.sleep-calc-results', { 'aria-live': 'polite' });
  const latency = typicalLatency();
  if (state.calcLatency == null) state.calcLatency = latency;

  const timeInput = input('calcTime', { type: 'time', value: state.calcMode === 'wake' ? state.calcWake : state.calcBed });
  const latencyInput = input('calcLatency', { type: 'number', value: state.calcLatency, min: 0, max: 90, step: 1 });
  const timeField = field(state.calcMode === 'wake' ? 'I want to wake up at' : 'I am going to bed at', timeInput);

  const draw = () => {
    const mins = Number(latencyInput.value);
    state.calcLatency = Number.isFinite(mins) && mins >= 0 ? Math.min(mins, 90) : latency;
    const value = timeInput.value;
    if (!value) {
      mount(results, h('p.sleep-muted', 'Pick a time to see suggestions.'));
      return;
    }
    if (state.calcMode === 'wake') state.calcWake = value; else state.calcBed = value;
    const rows = state.calcMode === 'wake'
      ? bedtimesForWake(value, state.calcLatency)
      : wakeTimesForBed(value, state.calcLatency);
    const best = recommendedCycles();
    mount(results,
      h('p.sleep-calc-lead', state.calcMode === 'wake' ? 'Try to be in bed at one of these times:' : 'Set an alarm for one of these times:'),
      h('ul.sleep-calc-list', rows.map((r) => h('li', { class: ['sleep-calc-option', r.cycles === best && 'is-best'] },
        h('strong.sleep-calc-time', formatTime(r.time)),
        h('span.sleep-calc-meta', `${r.cycles} cycles · ${formatDuration(r.sleepMin)} asleep`),
        r.cycles === best && badge('Matches your goal', 'accent')))),
      h('p.sleep-calc-foot', `Includes ${state.calcLatency} min to fall asleep. One cycle is about ${CYCLE_MIN} minutes; waking between cycles tends to feel easier.`));
  };

  const modeControl = segmented(
    [{ value: 'wake', label: 'Wake up at' }, { value: 'bed', label: 'Sleep now / at' }],
    state.calcMode,
    (mode) => {
      state.calcMode = mode;
      if (mode === 'bed' && !state.calcBedTouched) state.calcBed = toTime();
      timeInput.value = mode === 'wake' ? state.calcWake : state.calcBed;
      timeField.querySelector('.field-label').textContent = mode === 'wake' ? 'I want to wake up at' : 'I am going to bed at';
      draw();
    },
    { name: 'sleep-calc-mode' },
  );

  timeInput.addEventListener('input', () => {
    if (state.calcMode === 'bed') state.calcBedTouched = true;
    draw();
  });
  latencyInput.addEventListener('input', draw);
  draw();

  return card({ title: 'Bedtime calculator', subtitle: 'Plan around full sleep cycles', icon: 'bed', className: 'sleep-calc' },
    h('div.sleep-calc-controls', modeControl,
      h('div.sleep-calc-inputs', timeField, field('Minutes to fall asleep', latencyInput))),
    results);
}

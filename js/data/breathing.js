// Breathing patterns for the Mindfulness breathing exercise.
//
// Each phase has:
//   kind   'inhale' | 'hold' | 'exhale' | 'rest'   (rest = hold with empty lungs)
//   sec    duration in seconds (decimals allowed)
//   label  short text shown in the circle
//   scale  target circle scale at the end of the phase (0.5 = empty, 1 = full)
//
// The circle animates to `scale` over `sec` seconds, so holds keep the previous scale.

const FULL = 1;
const EMPTY = 0.5;

export const BREATHING_PATTERNS = [
  {
    id: 'box',
    name: 'Box breathing',
    short: '4 · 4 · 4 · 4',
    level: 'Beginner',
    description: 'Four equal sides: breathe in, hold, breathe out, hold. A steady, square rhythm that is easy to remember and gives the mind something simple to follow.',
    benefits: ['Steadies attention under pressure', 'Evens out an irregular breath', 'Easy to do anywhere, eyes open or closed'],
    tip: 'Keep the holds soft. If four seconds feels long, the circle still works at your own pace — just follow its shape.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in', scale: FULL },
      { kind: 'hold', sec: 4, label: 'Hold', scale: FULL },
      { kind: 'exhale', sec: 4, label: 'Breathe out', scale: EMPTY },
      { kind: 'rest', sec: 4, label: 'Hold', scale: EMPTY },
    ],
  },
  {
    id: '478',
    name: '4-7-8 relaxing breath',
    short: '4 · 7 · 8',
    level: 'Intermediate',
    description: 'Inhale quietly through the nose for four, hold for seven, then exhale slowly through the mouth for eight. The long exhale makes this a favourite before sleep.',
    benefits: ['Encourages a slower, calmer state', 'Helpful as part of a bedtime routine', 'Lengthens the exhale gently'],
    tip: 'Start with four cycles. If the hold feels strained, shorten everything proportionally rather than forcing it.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in', scale: FULL },
      { kind: 'hold', sec: 7, label: 'Hold', scale: FULL },
      { kind: 'exhale', sec: 8, label: 'Breathe out', scale: EMPTY },
    ],
  },
  {
    id: 'coherent',
    name: 'Coherent breathing',
    short: '5.5 · 5.5',
    level: 'Beginner',
    description: 'Breathe in and out for about five and a half seconds each — roughly five and a half breaths per minute. Smooth, continuous and without pauses.',
    benefits: ['A balanced, even rhythm', 'Comfortable for longer sessions', 'Good daily practice to build the habit'],
    tip: 'Let the inhale turn into the exhale like a slow wave, without a pause at the top or bottom.',
    phases: [
      { kind: 'inhale', sec: 5.5, label: 'Breathe in', scale: FULL },
      { kind: 'exhale', sec: 5.5, label: 'Breathe out', scale: EMPTY },
    ],
  },
  {
    id: 'sigh',
    name: 'Physiological sigh',
    short: '2 + 1 · 6',
    level: 'Beginner',
    description: 'A deep inhale through the nose, a short second sip of air on top, then a long, unhurried exhale through the mouth. Just a few rounds can feel like a reset.',
    benefits: ['Quick reset when you feel wound up', 'Works in under a minute', 'Emphasises a long, complete exhale'],
    tip: 'The second inhale is small — just topping up the lungs. Make the exhale long and relaxed, like a quiet sigh.',
    phases: [
      { kind: 'inhale', sec: 2, label: 'Breathe in', scale: 0.92 },
      { kind: 'inhale', sec: 1, label: 'Sip more in', scale: FULL },
      { kind: 'exhale', sec: 6, label: 'Long sigh out', scale: EMPTY },
      { kind: 'rest', sec: 1, label: 'Rest', scale: EMPTY },
    ],
  },
  {
    id: 'triangle',
    name: 'Triangle breathing',
    short: '4 · 4 · 4',
    level: 'Beginner',
    description: 'Three equal sides: in, hold, out. Simpler than box breathing because there is no hold on empty lungs.',
    benefits: ['Gentle introduction to breath holds', 'Calm, predictable pace', 'Works well with eyes open at a desk'],
    tip: 'Picture tracing the edges of a triangle as you go — up one side, across the top, down the other.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in', scale: FULL },
      { kind: 'hold', sec: 4, label: 'Hold', scale: FULL },
      { kind: 'exhale', sec: 4, label: 'Breathe out', scale: EMPTY },
    ],
  },
  {
    id: 'extended-exhale',
    name: 'Extended exhale',
    short: '4 · 8',
    level: 'Beginner',
    description: 'Breathe out for twice as long as you breathe in. A simple way to slow everything down without any holds.',
    benefits: ['Slows the overall breathing rate', 'No holds, so it feels easy', 'Pairs well with relaxing the shoulders'],
    tip: 'Exhale through softly pursed lips or the nose. Let the belly fall naturally as the air leaves.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in', scale: FULL },
      { kind: 'exhale', sec: 8, label: 'Breathe out slowly', scale: EMPTY },
    ],
  },
  {
    id: 'equal',
    name: 'Equal breathing',
    short: '4 · 4',
    level: 'Beginner',
    description: 'Inhale and exhale for the same count. A neutral, grounding rhythm that is good as a warm-up for other patterns.',
    benefits: ['Simple and grounding', 'Good warm-up before meditation', 'Helps notice the natural breath'],
    tip: 'Breathe through the nose if that is comfortable. Once it feels easy, try the coherent pattern.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in', scale: FULL },
      { kind: 'exhale', sec: 4, label: 'Breathe out', scale: EMPTY },
    ],
  },
  {
    id: 'calm',
    name: 'Calming breath',
    short: '4 · 2 · 6',
    level: 'Beginner',
    description: 'A short pause at the top of the breath followed by a longer exhale. A middle ground between equal breathing and 4-7-8.',
    benefits: ['Softens tension in the body', 'Short pause aids focus', 'Comfortable for most people'],
    tip: 'Drop the shoulders on every exhale. Notice the small moment of stillness after each breath out.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in', scale: FULL },
      { kind: 'hold', sec: 2, label: 'Pause', scale: FULL },
      { kind: 'exhale', sec: 6, label: 'Breathe out', scale: EMPTY },
    ],
  },
  {
    id: 'pursed-lip',
    name: 'Pursed-lip breathing',
    short: '2 · 4',
    level: 'Beginner',
    description: 'Inhale through the nose for two, then breathe out through gently pursed lips — as if cooling soup — for four.',
    benefits: ['Slows a quick, shallow breath', 'Short counts are easy to follow', 'Useful during or after activity'],
    tip: 'Keep the exhale gentle, not forced. The lips create a little resistance that naturally lengthens it.',
    phases: [
      { kind: 'inhale', sec: 2, label: 'In through nose', scale: FULL },
      { kind: 'exhale', sec: 4, label: 'Out through lips', scale: EMPTY },
    ],
  },
  {
    id: 'energize',
    name: 'Energising breath',
    short: '4 · 1 · 2',
    level: 'Intermediate',
    description: 'A full inhale, a brief pause and a brisk exhale. A brighter rhythm for a mid-afternoon slump — sit upright and keep it relaxed.',
    benefits: ['Feels refreshing and alert', 'Short sessions are enough', 'Good before focused work'],
    tip: 'Stop and return to normal breathing if you feel light-headed. One or two minutes is plenty.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in fully', scale: FULL },
      { kind: 'hold', sec: 1, label: 'Pause', scale: FULL },
      { kind: 'exhale', sec: 2, label: 'Breathe out', scale: EMPTY },
    ],
  },
  {
    id: 'sleep-2to1',
    name: 'Wind-down breath',
    short: '4 · 2 · 7 · 1',
    level: 'Intermediate',
    description: 'Inhale, short hold, a long exhale and a moment of rest. Designed to be done lying down as the last thing before sleep.',
    benefits: ['Very slow pace for winding down', 'Rest phase encourages letting go', 'Pairs with the sleep meditations'],
    tip: 'Lie on your back with one hand on the belly. If you drift off part-way, that is perfectly fine.',
    phases: [
      { kind: 'inhale', sec: 4, label: 'Breathe in', scale: FULL },
      { kind: 'hold', sec: 2, label: 'Hold', scale: FULL },
      { kind: 'exhale', sec: 7, label: 'Breathe out', scale: EMPTY },
      { kind: 'rest', sec: 1, label: 'Rest', scale: EMPTY },
    ],
  },
];

/** Preset session lengths offered in the breathing setup, in minutes. */
export const BREATHING_DURATIONS = [1, 2, 3, 5, 10, 15];

/** Seconds in one full cycle of a pattern. */
export function cycleSeconds(pattern) {
  return pattern.phases.reduce((a, p) => a + p.sec, 0);
}

/** Breaths per minute for a pattern (one cycle = one breath). */
export function breathsPerMinute(pattern) {
  return Math.round((60 / cycleSeconds(pattern)) * 10) / 10;
}

export function getPattern(id) {
  return BREATHING_PATTERNS.find((p) => p.id === id) || BREATHING_PATTERNS[0];
}

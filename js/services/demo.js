// Demo data generator. Produces realistic, internally consistent, entirely
// fictional sample data for every collection (except achievements) using a
// seeded PRNG so the same seed always yields the same history.

import store, { COLLECTIONS } from '../core/store.js';
import { today, addDays, lastNDays, weekday, fromKey, minutesToTime, timeToMinutes } from '../core/dates.js';
import { clamp, round } from '../core/stats.js';

const DEFAULT_SEED = 20240117;

/* ------------------------------------------------------------------ PRNG */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createRandom(seed) {
  const next = mulberry32(seed);
  const rnd = {
    next,
    float: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    gauss(mean = 0, sd = 1) {
      const u = Math.max(next(), 1e-9);
      const v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    weighted(entries) {
      const total = entries.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [value, w] of entries) {
        r -= w;
        if (r <= 0) return value;
      }
      return entries[entries.length - 1][0];
    },
    sample(arr, n) {
      const copy = arr.slice();
      const out = [];
      while (copy.length && out.length < n) out.push(copy.splice(Math.floor(next() * copy.length), 1)[0]);
      return out;
    },
  };
  return rnd;
}

/* ------------------------------------------------------------------ Record helpers */

function createFactory() {
  let seq = 0;
  const id = (prefix) => `demo-${prefix}-${(++seq).toString(36).padStart(4, '0')}`;
  const stamp = (date, time = '12:00') => {
    const d = fromKey(date);
    const mins = timeToMinutes(time);
    d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
    return d.toISOString();
  };
  const record = (prefix, date, time, fields) => {
    const at = stamp(date, time);
    return { id: id(prefix), createdAt: at, updatedAt: at, ...fields };
  };
  return { id, stamp, record };
}

const clampScore = (v) => clamp(Math.round(v), 1, 5);
const roundTo = (v, step) => Math.round(v / step) * step;
const isWeekend = (key) => {
  const wd = weekday(key);
  return wd === 0 || wd === 6;
};

/* ------------------------------------------------------------------ Reference content */

const FOODS = {
  oats: { name: 'Rolled oats', qty: 50, unit: 'g', kcal: 190, protein: 6.5, carbs: 33, fat: 3.5, fiber: 5 },
  berries: { name: 'Mixed berries', qty: 100, unit: 'g', kcal: 50, protein: 1, carbs: 12, fat: 0.3, fiber: 4 },
  milk: { name: 'Semi-skimmed milk', qty: 200, unit: 'ml', kcal: 98, protein: 7, carbs: 10, fat: 3.4, fiber: 0 },
  eggs: { name: 'Eggs', qty: 2, unit: 'large', kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0 },
  toast: { name: 'Wholegrain toast', qty: 2, unit: 'slice', kcal: 160, protein: 8, carbs: 28, fat: 2, fiber: 4.5 },
  butter: { name: 'Butter', qty: 10, unit: 'g', kcal: 72, protein: 0.1, carbs: 0, fat: 8.1, fiber: 0 },
  yogurt: { name: 'Greek yogurt', qty: 170, unit: 'g', kcal: 165, protein: 17, carbs: 6, fat: 8, fiber: 0 },
  granola: { name: 'Granola', qty: 40, unit: 'g', kcal: 180, protein: 4, carbs: 26, fat: 7, fiber: 3 },
  honey: { name: 'Honey', qty: 1, unit: 'tbsp', kcal: 64, protein: 0, carbs: 17, fat: 0, fiber: 0 },
  banana: { name: 'Banana', qty: 1, unit: 'medium', kcal: 105, protein: 1.3, carbs: 27, fat: 0.4, fiber: 3.1 },
  spinach: { name: 'Spinach', qty: 30, unit: 'g', kcal: 7, protein: 0.9, carbs: 1.1, fat: 0.1, fiber: 0.7 },
  proteinPowder: { name: 'Whey protein', qty: 30, unit: 'g', kcal: 120, protein: 24, carbs: 3, fat: 1.5, fiber: 0 },
  chicken: { name: 'Grilled chicken breast', qty: 150, unit: 'g', kcal: 248, protein: 46, carbs: 0, fat: 5.4, fiber: 0 },
  salad: { name: 'Mixed salad leaves', qty: 80, unit: 'g', kcal: 15, protein: 1.2, carbs: 2.5, fat: 0.2, fiber: 1.5 },
  oliveOil: { name: 'Olive oil', qty: 1, unit: 'tbsp', kcal: 119, protein: 0, carbs: 0, fat: 13.5, fiber: 0 },
  quinoa: { name: 'Cooked quinoa', qty: 150, unit: 'g', kcal: 180, protein: 6.6, carbs: 32, fat: 2.9, fiber: 4.2 },
  lentilSoup: { name: 'Lentil soup', qty: 350, unit: 'ml', kcal: 230, protein: 14, carbs: 36, fat: 3.5, fiber: 10 },
  bread: { name: 'Sourdough bread', qty: 1, unit: 'slice', kcal: 120, protein: 4.5, carbs: 23, fat: 0.8, fiber: 1.2 },
  wrap: { name: 'Turkey & hummus wrap', qty: 1, unit: 'wrap', kcal: 410, protein: 28, carbs: 42, fat: 13, fiber: 6 },
  rice: { name: 'Cooked brown rice', qty: 180, unit: 'g', kcal: 220, protein: 4.6, carbs: 46, fat: 1.8, fiber: 3.2 },
  beans: { name: 'Black beans', qty: 120, unit: 'g', kcal: 160, protein: 10, carbs: 28, fat: 0.6, fiber: 10 },
  avocado: { name: 'Avocado', qty: 0.5, unit: 'fruit', kcal: 120, protein: 1.5, carbs: 6, fat: 11, fiber: 5 },
  salmon: { name: 'Baked salmon', qty: 140, unit: 'g', kcal: 290, protein: 31, carbs: 0, fat: 18, fiber: 0 },
  broccoli: { name: 'Steamed broccoli', qty: 120, unit: 'g', kcal: 42, protein: 3.4, carbs: 8, fat: 0.4, fiber: 3.8 },
  potatoes: { name: 'Roast potatoes', qty: 200, unit: 'g', kcal: 260, protein: 5, carbs: 42, fat: 8, fiber: 4 },
  pasta: { name: 'Wholewheat pasta', qty: 200, unit: 'g', kcal: 300, protein: 12, carbs: 58, fat: 2, fiber: 8 },
  bolognese: { name: 'Bolognese sauce', qty: 180, unit: 'g', kcal: 230, protein: 17, carbs: 10, fat: 13, fiber: 2.5 },
  tofu: { name: 'Firm tofu', qty: 150, unit: 'g', kcal: 216, protein: 24, carbs: 4, fat: 12, fiber: 3 },
  stirFryVeg: { name: 'Stir-fry vegetables', qty: 200, unit: 'g', kcal: 70, protein: 4, carbs: 12, fat: 0.6, fiber: 5 },
  noodles: { name: 'Egg noodles', qty: 150, unit: 'g', kcal: 207, protein: 7, carbs: 38, fat: 3, fiber: 2 },
  curry: { name: 'Chickpea curry', qty: 300, unit: 'g', kcal: 380, protein: 15, carbs: 45, fat: 15, fiber: 12 },
  apple: { name: 'Apple', qty: 1, unit: 'medium', kcal: 95, protein: 0.5, carbs: 25, fat: 0.3, fiber: 4.4 },
  peanutButter: { name: 'Peanut butter', qty: 1, unit: 'tbsp', kcal: 95, protein: 3.5, carbs: 3, fat: 8, fiber: 1 },
  almonds: { name: 'Almonds', qty: 28, unit: 'g', kcal: 164, protein: 6, carbs: 6, fat: 14, fiber: 3.5 },
  proteinBar: { name: 'Protein bar', qty: 1, unit: 'bar', kcal: 200, protein: 20, carbs: 22, fat: 7, fiber: 5 },
  darkChocolate: { name: 'Dark chocolate', qty: 20, unit: 'g', kcal: 120, protein: 1.6, carbs: 9, fat: 8.6, fiber: 2.2 },
  carrots: { name: 'Carrot sticks & hummus', qty: 1, unit: 'pot', kcal: 150, protein: 5, carbs: 14, fat: 8, fiber: 5 },
  cheese: { name: 'Cheddar cheese', qty: 30, unit: 'g', kcal: 121, protein: 7.5, carbs: 0.4, fat: 10, fiber: 0 },
  crackers: { name: 'Rye crackers', qty: 3, unit: 'piece', kcal: 105, protein: 3, carbs: 20, fat: 0.6, fiber: 4.5 },
};

const MEAL_PLANS = {
  breakfast: [
    { items: ['oats', 'berries', 'milk'], note: '' },
    { items: ['eggs', 'toast', 'butter'], note: '' },
    { items: ['yogurt', 'granola', 'honey'], note: '' },
    { items: ['banana', 'spinach', 'proteinPowder', 'milk'], note: 'Green smoothie' },
  ],
  lunch: [
    { items: ['chicken', 'salad', 'quinoa', 'oliveOil'], note: '' },
    { items: ['lentilSoup', 'bread'], note: '' },
    { items: ['wrap', 'apple'], note: '' },
    { items: ['rice', 'beans', 'avocado'], note: 'Burrito bowl' },
  ],
  dinner: [
    { items: ['salmon', 'rice', 'broccoli'], note: '' },
    { items: ['pasta', 'bolognese', 'salad'], note: '' },
    { items: ['tofu', 'stirFryVeg', 'noodles'], note: '' },
    { items: ['chicken', 'potatoes', 'broccoli'], note: '' },
    { items: ['curry', 'rice'], note: 'Batch-cooked on Sunday' },
  ],
  snack: [
    { items: ['apple', 'peanutButter'] },
    { items: ['almonds'] },
    { items: ['banana'] },
    { items: ['proteinBar'] },
    { items: ['darkChocolate'] },
    { items: ['carrots'] },
    { items: ['cheese', 'crackers'] },
  ],
};

const CUSTOM_FOODS = [
  { name: 'Overnight oats (homemade)', serving: 1, unit: 'jar', kcal: 340, protein: 14, carbs: 52, fat: 9, fiber: 8, category: 'Breakfast' },
  { name: 'Green smoothie', serving: 1, unit: 'glass', kcal: 260, protein: 22, carbs: 32, fat: 5, fiber: 5, category: 'Drinks' },
  { name: 'Protein pancakes', serving: 3, unit: 'pancake', kcal: 310, protein: 26, carbs: 30, fat: 9, fiber: 3, category: 'Breakfast' },
  { name: 'Veggie chili', serving: 1, unit: 'bowl', kcal: 360, protein: 18, carbs: 50, fat: 8, fiber: 15, category: 'Dinner' },
  { name: 'Trail mix', serving: 40, unit: 'g', kcal: 190, protein: 5, carbs: 18, fat: 12, fiber: 3, category: 'Snacks' },
];

const STRENGTH_PLANS = [
  {
    title: 'Upper body',
    exercises: [
      { name: 'Bench press', base: 50, step: 2.5, reps: [8, 10] },
      { name: 'Bent-over row', base: 45, step: 2.5, reps: [8, 10] },
      { name: 'Overhead press', base: 30, step: 1.25, reps: [8, 10] },
      { name: 'Lat pulldown', base: 45, step: 2.5, reps: [10, 12] },
      { name: 'Bicep curl', base: 10, step: 1, reps: [10, 12] },
    ],
  },
  {
    title: 'Lower body',
    exercises: [
      { name: 'Back squat', base: 60, step: 2.5, reps: [6, 8] },
      { name: 'Romanian deadlift', base: 55, step: 2.5, reps: [8, 10] },
      { name: 'Walking lunge', base: 12, step: 1, reps: [10, 12] },
      { name: 'Leg press', base: 100, step: 5, reps: [10, 12] },
      { name: 'Calf raise', base: 40, step: 2.5, reps: [12, 15] },
    ],
  },
  {
    title: 'Full body',
    exercises: [
      { name: 'Deadlift', base: 80, step: 2.5, reps: [5, 5] },
      { name: 'Push-up', base: 0, step: 0, reps: [12, 20] },
      { name: 'Goblet squat', base: 20, step: 2, reps: [10, 12] },
      { name: 'Dumbbell row', base: 20, step: 2, reps: [10, 12] },
      { name: 'Plank (seconds)', base: 0, step: 0, reps: [40, 60] },
    ],
  },
];

const EMOTIONS_BY_SCORE = {
  1: ['drained', 'anxious', 'frustrated', 'sad', 'overwhelmed'],
  2: ['tired', 'stressed', 'restless', 'bored', 'irritable'],
  3: ['calm', 'okay', 'focused', 'neutral', 'reflective'],
  4: ['content', 'motivated', 'grateful', 'relaxed', 'hopeful'],
  5: ['joyful', 'energized', 'proud', 'inspired', 'peaceful'],
};

const MOOD_FACTORS = ['sleep', 'work', 'exercise', 'family', 'friends', 'weather', 'health', 'food', 'relaxation', 'study', 'nature', 'news'];

const SLEEP_TAGS = ['late caffeine', 'screen time', 'exercised', 'stressful day', 'read before bed', 'vivid dreams', 'noisy night', 'cool room', 'late meal'];

const FOCUS_LABELS = ['Deep work', 'Writing', 'Study', 'Planning', 'Inbox zero', 'Reading', 'Project research', 'Design review'];

const MEDITATION_TECHNIQUES = {
  meditation: ['Mindful breathing', 'Loving-kindness', 'Open awareness', 'Noting practice'],
  breathing: ['Box breathing', '4-7-8 breathing', 'Coherent breathing'],
  'body-scan': ['Full body scan', 'Progressive relaxation'],
  sleep: ['Wind-down', 'Sleep visualisation'],
};

const JOURNAL_PROMPTS = [
  'What made today meaningful?',
  'What is one thing you learned this week?',
  'What drained your energy today, and what restored it?',
  'Describe a small win from today.',
  'What would you tell yourself from a month ago?',
  'What are you looking forward to?',
  'Where did you notice tension in your body today?',
  'What habit is getting easier?',
];

const GRATITUDE = [
  'A slow cup of coffee before anyone else was up',
  'Sunshine on the walk home',
  'A long phone call with an old friend',
  'Clean sheets',
  'A colleague who helped without being asked',
  'Finishing a book I had been putting off',
  'A good playlist on the run',
  'Leftovers that tasted even better the next day',
  'A quiet evening with nothing scheduled',
  'Fresh bread from the corner bakery',
  'Feeling strong during the workout',
  'The neighbour\'s dog greeting me at the gate',
  'A tidy desk at the end of the day',
  'Rain against the window while reading',
  'Laughing at dinner',
  'A message from family',
  'Getting to bed on time',
  'The first warm day in a while',
];

const JOURNAL_OPENERS = {
  good: [
    'Today felt light in a way I want to remember.',
    'A genuinely good day, without anything dramatic happening.',
    'Woke up rested and it set the tone for everything else.',
    'I had more energy than usual and actually used it well.',
  ],
  okay: [
    'An ordinary day, which is not a bad thing.',
    'Nothing special to report, but I kept most of my routines going.',
    'Steady day. Some things went to plan, some did not.',
    'The day passed quickly and I am only now catching my breath.',
  ],
  low: [
    'Not my best day, and that is fine to admit.',
    'Felt flat for most of the afternoon.',
    'Tired from the start and never quite caught up.',
    'A heavier day than I expected.',
  ],
};

const JOURNAL_MIDDLES = {
  workout: [
    'The workout was hard at the start but my legs warmed up after ten minutes.',
    'Training felt strong today; I added a little weight and it still moved well.',
    'I almost skipped the session, then went anyway and felt better for it.',
  ],
  noWorkout: [
    'Took a rest day from training and went for a gentle walk instead.',
    'No workout today, and I tried not to feel guilty about it.',
  ],
  sleepGood: [
    'Getting to bed earlier is clearly paying off.',
    'A full night of sleep makes such a difference to my patience.',
  ],
  sleepPoor: [
    'Short sleep last night and I could feel it by mid-morning.',
    'Woke up a few times overnight; I want to keep screens out of the bedroom.',
  ],
  meditation: [
    'Ten quiet minutes of breathing in the morning helped me start slower.',
    'Meditation was restless today, but I sat through it.',
  ],
  work: [
    'Work was busy; I protected one focus block and got the important thing done.',
    'Too many small tasks at work, so I wrote a list and tackled them one at a time.',
    'Had a productive planning session and feel clearer about the week.',
  ],
  food: [
    'Cooked a proper dinner instead of grabbing something on the way home.',
    'Ate more vegetables than usual and noticed I was less sluggish after lunch.',
  ],
};

const JOURNAL_CLOSERS = [
  'Tomorrow I want to get outside before lunch.',
  'Plan for tomorrow: same routine, a bit earlier bedtime.',
  'Going to read for twenty minutes and switch off.',
  'Small steps. Keep going.',
  'Note to self: drink more water in the afternoon.',
  'Grateful for the people around me.',
  'I want to keep this momentum into the weekend.',
];

const JOURNAL_TITLES = {
  good: ['A bright day', 'Good momentum', 'Feeling strong', 'Small wins add up', 'Easy and calm'],
  okay: ['Steady', 'Middle of the week', 'Keeping the routine', 'Quiet progress', 'Notes from today'],
  low: ['Running on empty', 'A slower day', 'Rest and reset', 'Being kind to myself', 'Off day'],
};

/* ------------------------------------------------------------------ Generators */

function genSleep(ctx) {
  const { rnd, keys, record } = ctx;
  const sleep = [];
  const byDate = {};
  keys.forEach((date) => {
    if (rnd.chance(0.06)) return;
    const weekend = isWeekend(date);
    const prevWeekend = isWeekend(addDays(date, -1));
    const bed = (prevWeekend ? 1410 : 1375) + rnd.gauss(0, 28);
    const wake = 1440 + (weekend ? 485 : 410) + rnd.gauss(0, weekend ? 30 : 12);
    const latencyMin = Math.round(clamp(rnd.gauss(15, 8), 3, 55));
    const awakenings = rnd.weighted([[0, 4], [1, 4], [2, 2], [3, 1]]);
    const durationMin = Math.round(wake - bed - latencyMin - awakenings * rnd.int(3, 10));
    const tags = [];
    if (rnd.chance(0.25)) tags.push(...rnd.sample(SLEEP_TAGS, rnd.int(1, 2)));
    const hours = durationMin / 60;
    let q = 3 + (hours - 7) * 1.1 - awakenings * 0.35 - (latencyMin > 25 ? 0.5 : 0) + rnd.gauss(0, 0.5);
    if (tags.includes('late caffeine') || tags.includes('stressful day')) q -= 0.6;
    if (tags.includes('read before bed') || tags.includes('cool room')) q += 0.4;
    const quality = clampScore(q);
    const bedtime = minutesToTime(roundTo(bed, 5));
    const wakeTime = minutesToTime(roundTo(wake, 5));
    const note = quality <= 2 && rnd.chance(0.4) ? rnd.pick(['Mind was racing.', 'Too warm in the room.', 'Woke before the alarm.', 'Hard to switch off after a late call.'])
      : quality >= 5 && rnd.chance(0.3) ? rnd.pick(['Slept straight through.', 'Felt fully rested.', 'Best sleep in a while.']) : '';
    const rec = record('sleep', date, wakeTime, { date, bedtime, wakeTime, durationMin, quality, awakenings, latencyMin, tags, note });
    sleep.push(rec);
    byDate[date] = rec;
  });
  return { sleep, byDate };
}

function genWorkouts(ctx) {
  const { rnd, keys, record, progress } = ctx;
  const workouts = [];
  const byDate = {};
  const plan = { 1: 'strength', 2: 'run', 3: 'yoga', 4: 'strength', 6: 'run', 0: 'walk' };
  let strengthIndex = 0;
  keys.forEach((date) => {
    const wd = weekday(date);
    let type = plan[wd];
    if (!type) {
      if (rnd.chance(0.2)) type = 'cycle';
      else return;
    }
    const adherence = 0.74 + 0.1 * progress(date);
    if (!rnd.chance(type === 'walk' ? 0.6 : adherence)) return;
    if (type === 'run' && wd === 6 && rnd.chance(0.3)) type = rnd.pick(['cycle', 'swim', 'hiit']);
    const time = minutesToTime(roundTo(wd === 0 || wd === 6 ? rnd.int(510, 630) : rnd.pick([rnd.int(380, 420), rnd.int(1050, 1110)]), 5));
    const w = buildWorkout(type, date, ctx, strengthIndex);
    if (type === 'strength') strengthIndex++;
    const rec = record('wo', date, time, { date, time, ...w, templateId: null });
    workouts.push(rec);
    (byDate[date] = byDate[date] || []).push(rec);
  });
  return { workouts, byDate };
}

function buildWorkout(type, date, ctx, strengthIndex) {
  const { rnd, progress } = ctx;
  const p = progress(date);
  const intensity = clampScore(rnd.gauss(3.3, 0.8));
  switch (type) {
    case 'strength': {
      const planDef = STRENGTH_PLANS[strengthIndex % 2 === 0 ? 0 : 1];
      const usePlan = rnd.chance(0.15) ? STRENGTH_PLANS[2] : planDef;
      const levels = Math.floor(p * 5);
      const exercises = usePlan.exercises.slice(0, rnd.int(4, 5)).map((ex) => {
        const setCount = rnd.int(3, 4);
        const weightKg = ex.base ? round(ex.base + ex.step * levels, 2) : null;
        const sets = Array.from({ length: setCount }, (_, i) => ({
          reps: clamp(rnd.int(ex.reps[0], ex.reps[1]) - (i === setCount - 1 && rnd.chance(0.3) ? 2 : 0), 1, 60),
          weightKg,
          done: !(i === setCount - 1 && rnd.chance(0.07)),
        }));
        return { name: ex.name, sets };
      });
      const durationMin = roundTo(rnd.int(45, 70), 5);
      return { type, title: usePlan.title, durationMin, calories: Math.round(durationMin * rnd.float(5.5, 7)), distanceKm: null, intensity, exercises, note: rnd.chance(0.15) ? rnd.pick(['New best on the first lift.', 'Short rests, good pump.', 'Form felt solid today.']) : '' };
    }
    case 'run': {
      const long = weekday(date) === 6;
      const distanceKm = round(long ? rnd.float(7, 10) + p * 2 : rnd.float(4, 6.5), 2);
      const paceMin = rnd.gauss(5.9 - p * 0.3, 0.2);
      const durationMin = Math.round(distanceKm * paceMin);
      return { type, title: long ? 'Long run' : rnd.pick(['Easy run', 'Tempo run', 'Interval run']), durationMin, calories: Math.round(distanceKm * rnd.float(62, 70)), distanceKm, intensity: long ? Math.max(intensity, 3) : intensity, exercises: [], note: rnd.chance(0.12) ? rnd.pick(['Negative split.', 'Windy along the river.', 'Legs felt heavy for the first 2 km.']) : '' };
    }
    case 'yoga': {
      const durationMin = rnd.pick([30, 45, 60]);
      return { type, title: rnd.pick(['Vinyasa flow', 'Yin yoga', 'Mobility flow']), durationMin, calories: Math.round(durationMin * 3.5), distanceKm: null, intensity: clamp(intensity - 1, 1, 3), exercises: [], note: '' };
    }
    case 'walk': {
      const distanceKm = round(rnd.float(3, 7), 2);
      const durationMin = Math.round(distanceKm * rnd.float(11, 13));
      return { type, title: rnd.pick(['Park walk', 'Evening walk', 'Hike']), durationMin, calories: Math.round(durationMin * 4.2), distanceKm, intensity: clamp(intensity - 1, 1, 3), exercises: [], note: '' };
    }
    case 'cycle': {
      const distanceKm = round(rnd.float(15, 35), 1);
      const durationMin = Math.round((distanceKm / rnd.float(20, 25)) * 60);
      return { type, title: 'Bike ride', durationMin, calories: Math.round(durationMin * 8), distanceKm, intensity, exercises: [], note: '' };
    }
    case 'swim': {
      const distanceKm = round(rnd.float(1, 1.8), 2);
      const durationMin = Math.round(distanceKm * rnd.float(26, 32));
      return { type, title: 'Pool swim', durationMin, calories: Math.round(durationMin * 9), distanceKm, intensity, exercises: [], note: '' };
    }
    default: {
      const durationMin = rnd.pick([20, 25, 30]);
      return { type: 'hiit', title: 'HIIT circuit', durationMin, calories: Math.round(durationMin * 11), distanceKm: null, intensity: Math.max(intensity, 4), exercises: [], note: '' };
    }
  }
}

function genMeditations(ctx) {
  const { rnd, keys, record, progress } = ctx;
  const meditations = [];
  const byDate = {};
  keys.forEach((date) => {
    if (!rnd.chance(0.5 + 0.2 * progress(date))) return;
    const sessions = rnd.chance(0.12) ? 2 : 1;
    for (let i = 0; i < sessions; i++) {
      const evening = sessions === 2 ? i === 1 : rnd.chance(0.35);
      const type = evening ? rnd.weighted([['sleep', 3], ['body-scan', 3], ['meditation', 2], ['breathing', 1]]) : rnd.weighted([['meditation', 6], ['breathing', 3], ['body-scan', 1]]);
      const time = minutesToTime(roundTo(evening ? rnd.int(1260, 1350) : rnd.int(400, 470), 5));
      const durationSec = rnd.pick(type === 'breathing' ? [180, 300, 300, 420] : [300, 600, 600, 900, 1200]);
      const moodBefore = clampScore(rnd.gauss(3, 0.8));
      const moodAfter = clampScore(moodBefore + rnd.weighted([[0, 4], [1, 5], [2, 1]]));
      const rec = record('med-s', date, time, { date, time, type, technique: rnd.pick(MEDITATION_TECHNIQUES[type]), durationSec, moodBefore, moodAfter, note: rnd.chance(0.1) ? rnd.pick(['Mind wandered a lot, kept coming back.', 'Very settling.', 'Noticed tight shoulders.']) : '' });
      meditations.push(rec);
      (byDate[date] = byDate[date] || []).push(rec);
    }
  });
  return { meditations, byDate };
}

function genMoods(ctx, sleepByDate, workoutsByDate, meditationsByDate) {
  const { rnd, keys, record } = ctx;
  const moods = [];
  const byDate = {};
  keys.forEach((date) => {
    if (rnd.chance(0.07)) return;
    const s = sleepByDate[date];
    const sleepEffect = s ? (s.quality - 3) * 0.45 + (s.durationMin / 60 - 7) * 0.2 : -0.2;
    const activeEffect = (workoutsByDate[date] ? 0.35 : 0) + (meditationsByDate[date] ? 0.2 : 0);
    const weekendEffect = isWeekend(date) ? 0.25 : 0;
    const entries = rnd.chance(0.3) ? 2 : 1;
    for (let i = 0; i < entries; i++) {
      const time = entries === 2 && i === 0 ? minutesToTime(roundTo(rnd.int(450, 600), 5)) : minutesToTime(roundTo(rnd.int(1140, 1320), 5));
      const score = clampScore(3.1 + sleepEffect + activeEffect + weekendEffect + rnd.gauss(0, 0.6));
      const energy = clampScore(3 + (s ? (s.durationMin / 60 - 7) * 0.7 + (s.quality - 3) * 0.3 : -0.5) + (workoutsByDate[date] ? 0.3 : 0) + rnd.gauss(0, 0.6));
      const stress = clampScore(2.8 - (isWeekend(date) ? 0.7 : 0) - (meditationsByDate[date] ? 0.3 : 0) - (score - 3) * 0.4 + rnd.gauss(0, 0.7));
      const emotions = rnd.sample(EMOTIONS_BY_SCORE[score], rnd.int(1, 3));
      const factors = [];
      if (s && Math.abs(s.quality - 3) >= 1) factors.push('sleep');
      if (workoutsByDate[date]) factors.push('exercise');
      if (!isWeekend(date) && rnd.chance(0.5)) factors.push('work');
      if (isWeekend(date) && rnd.chance(0.5)) factors.push(rnd.pick(['family', 'friends', 'nature']));
      if (rnd.chance(0.3)) factors.push(rnd.pick(MOOD_FACTORS));
      const note = rnd.chance(0.18) ? moodNote(score, rnd) : '';
      const rec = record('mood', date, time, { date, time, score, energy, stress, emotions, factors: [...new Set(factors)], note });
      moods.push(rec);
      (byDate[date] = byDate[date] || []).push(rec);
    }
  });
  return { moods, byDate };
}

function moodNote(score, rnd) {
  if (score >= 4) return rnd.pick(['Productive and upbeat.', 'Great chat over lunch.', 'Felt proud of my progress.', 'Lots of sunshine today.']);
  if (score <= 2) return rnd.pick(['Long day, need an early night.', 'Feeling a bit overwhelmed.', 'Headache in the afternoon.', 'Missed my workout and felt it.']);
  return rnd.pick(['Fine overall.', 'A bit tired but okay.', 'Busy, steady day.']);
}

function genJournal(ctx, sleepByDate, workoutsByDate, meditationsByDate, moodsByDate) {
  const { rnd, keys, record } = ctx;
  const journal = [];
  let gap = 0;
  keys.forEach((date, i) => {
    gap++;
    const isLast = i === keys.length - 1;
    if (!isLast && !(gap >= 2 && rnd.chance(gap >= 4 ? 0.9 : 0.45))) return;
    if (isLast && rnd.chance(0.5)) return;
    gap = 0;
    const dayMoods = moodsByDate[date] || [];
    const moodScore = dayMoods.length ? dayMoods[dayMoods.length - 1].score : null;
    const tone = moodScore == null ? 'okay' : moodScore >= 4 ? 'good' : moodScore <= 2 ? 'low' : 'okay';
    const sentences = [rnd.pick(JOURNAL_OPENERS[tone])];
    const s = sleepByDate[date];
    const tags = new Set(['reflection']);
    if (s && s.quality >= 4 && rnd.chance(0.6)) { sentences.push(rnd.pick(JOURNAL_MIDDLES.sleepGood)); tags.add('sleep'); }
    if (s && s.quality <= 2) { sentences.push(rnd.pick(JOURNAL_MIDDLES.sleepPoor)); tags.add('sleep'); }
    if (workoutsByDate[date]) { sentences.push(rnd.pick(JOURNAL_MIDDLES.workout)); tags.add('fitness'); }
    else if (rnd.chance(0.3)) sentences.push(rnd.pick(JOURNAL_MIDDLES.noWorkout));
    if (meditationsByDate[date] && rnd.chance(0.5)) { sentences.push(rnd.pick(JOURNAL_MIDDLES.meditation)); tags.add('mindfulness'); }
    if (!isWeekend(date) && rnd.chance(0.6)) { sentences.push(rnd.pick(JOURNAL_MIDDLES.work)); tags.add('work'); }
    if (rnd.chance(0.3)) { sentences.push(rnd.pick(JOURNAL_MIDDLES.food)); tags.add('health'); }
    sentences.push(rnd.pick(JOURNAL_CLOSERS));
    const usePrompt = rnd.chance(0.35);
    const prompt = usePrompt ? rnd.pick(JOURNAL_PROMPTS) : '';
    const paragraphs = [sentences.slice(0, Math.ceil(sentences.length / 2)).join(' '), sentences.slice(Math.ceil(sentences.length / 2)).join(' ')].filter(Boolean);
    const gratitude = rnd.chance(0.7) ? rnd.sample(GRATITUDE, rnd.int(1, 3)) : [];
    if (gratitude.length) tags.add('gratitude');
    const time = minutesToTime(roundTo(rnd.int(1230, 1350), 5));
    journal.push(record('jr', date, time, {
      date,
      title: rnd.pick(JOURNAL_TITLES[tone]),
      body: paragraphs.join('\n\n'),
      tags: [...tags],
      gratitude,
      prompt,
      mood: moodScore,
      pinned: false,
    }));
  });
  const pinCandidates = journal.filter((j) => j.mood >= 4);
  rnd.sample(pinCandidates, 2).forEach((j) => { j.pinned = true; });
  return journal;
}

function genWater(ctx) {
  const { rnd, keys, record, todayKey } = ctx;
  const water = [];
  const countByDate = {};
  const nowMin = timeToMinutes(ctx.nowTime);
  keys.forEach((date) => {
    if (rnd.chance(0.04)) return;
    const target = rnd.gauss(1850, 320);
    let total = 0;
    let t = rnd.int(420, 480);
    let n = 0;
    while (total < target && t < 1320) {
      if (date === todayKey && t > nowMin) break;
      const drink = t < 660 && n === 0 && rnd.chance(0.7) ? 'coffee'
        : rnd.weighted([['water', 12], ['tea', 3], ['coffee', 1], ['juice', 0.5], ['milk', 0.5], ['other', 0.3]]);
      const ml = drink === 'water' ? rnd.pick([250, 250, 330, 500, 500]) : drink === 'coffee' ? rnd.pick([150, 200, 250]) : drink === 'tea' ? 250 : drink === 'juice' ? 200 : drink === 'milk' ? 200 : 330;
      const time = minutesToTime(roundTo(t, 5));
      water.push(record('wt', date, time, { date, time, ml, drink }));
      total += ml;
      n++;
      t += rnd.int(55, 120);
    }
    countByDate[date] = n;
  });
  return { water, countByDate };
}

function genBody(ctx, workoutsByDate) {
  const { rnd, keys, record, progress } = ctx;
  const body = [];
  const startWeight = 81.2;
  const totalLoss = 3.4 * Math.min(1, keys.length / 90);
  const weights = [];
  keys.forEach((date, i) => {
    const p = progress(date);
    const trendWeight = startWeight - totalLoss * (p * 0.85 + 0.15 * Math.sin(p * Math.PI / 2));
    const weekendBump = weekday(date) === 1 ? 0.3 : 0;
    const weigh = i === 0 || i === keys.length - 1 || rnd.chance(0.72);
    const weekly = weekday(date) === 0 || i === 0;
    const biweekly = weekly && (i < 7 || Math.floor(i / 7) % 2 === 0);
    const workout = workoutsByDate[date];
    const steps = Math.round(clamp(rnd.gauss(workout ? 10500 : 7200, 1800) + (workout && workout.some((w) => ['run', 'walk'].includes(w.type)) ? 4000 : 0), 2500, 24000));
    const weightKg = weigh ? round(trendWeight + weekendBump + rnd.gauss(0, 0.3), 1) : null;
    if (weightKg != null) weights.push({ date, weightKg });
    const rec = {
      date,
      weightKg,
      bodyFatPct: weekly ? round(23.5 - 2.1 * p + rnd.gauss(0, 0.3), 1) : null,
      waistCm: biweekly ? round(89 - 3.2 * p + rnd.gauss(0, 0.4), 1) : null,
      hipCm: biweekly ? round(101 - 1.5 * p + rnd.gauss(0, 0.4), 1) : null,
      chestCm: biweekly ? round(101 + 0.6 * p + rnd.gauss(0, 0.4), 1) : null,
      armCm: biweekly ? round(33 + 0.7 * p + rnd.gauss(0, 0.2), 1) : null,
      thighCm: biweekly ? round(57 - 0.8 * p + rnd.gauss(0, 0.3), 1) : null,
      restingHr: rnd.chance(0.8) ? Math.round(clamp(rnd.gauss(64 - 5 * p, 2), 48, 85)) : null,
      systolic: weekly ? Math.round(rnd.gauss(122 - 4 * p, 4)) : null,
      diastolic: weekly ? Math.round(rnd.gauss(79 - 3 * p, 3)) : null,
      steps: date === ctx.todayKey ? Math.round(steps * clamp(timeToMinutes(ctx.nowTime) / 1320, 0.1, 1)) : steps,
      note: weekly && rnd.chance(0.25) ? rnd.pick(['Measured first thing in the morning.', 'Clothes feel looser.', 'After a salty dinner last night.']) : '',
    };
    body.push(record('bd', date, '07:00', rec));
  });
  return { body, weights, startWeight };
}

function genMeals(ctx) {
  const { rnd, keys, record, todayKey } = ctx;
  const meals = [];
  const nowMin = timeToMinutes(ctx.nowTime);
  const slots = [
    { mealType: 'breakfast', at: [420, 510], p: 0.95 },
    { mealType: 'snack', at: [620, 680], p: 0.35 },
    { mealType: 'lunch', at: [730, 800], p: 0.95 },
    { mealType: 'snack', at: [930, 990], p: 0.65 },
    { mealType: 'dinner', at: [1110, 1200], p: 0.94 },
  ];
  keys.forEach((date) => {
    if (rnd.chance(0.06)) return;
    for (const slot of slots) {
      if (!rnd.chance(slot.p)) continue;
      const mins = roundTo(rnd.int(slot.at[0], slot.at[1]), 5);
      if (date === todayKey && mins > nowMin) continue;
      const planDef = rnd.pick(MEAL_PLANS[slot.mealType]);
      const scale = rnd.pick([1, 1.1, 1.2, 1.25, 1.35, 1.5]);
      const items = planDef.items.map((key) => scaleFood(FOODS[key], scale));
      const time = minutesToTime(mins);
      meals.push(record('ml', date, time, { date, time, mealType: slot.mealType, items, note: planDef.note || '' }));
    }
  });
  return meals;
}

function scaleFood(food, scale) {
  const r1 = (v) => round(v * scale, 1);
  const qty = food.unit === 'g' || food.unit === 'ml' ? Math.round(food.qty * scale) : round(food.qty * scale, 2);
  return { name: food.name, qty, unit: food.unit, kcal: Math.round(food.kcal * scale), protein: r1(food.protein), carbs: r1(food.carbs), fat: r1(food.fat), fiber: r1(food.fiber) };
}

function genFocus(ctx) {
  const { rnd, keys, record, todayKey } = ctx;
  const focusSessions = [];
  const nowMin = timeToMinutes(ctx.nowTime);
  keys.forEach((date) => {
    const weekend = isWeekend(date);
    if (weekend && !rnd.chance(0.25)) return;
    if (!weekend && rnd.chance(0.08)) return;
    const count = weekend ? 1 : rnd.int(2, 4);
    let t = rnd.int(530, 570);
    for (let i = 0; i < count; i++) {
      const planned = rnd.weighted([[25, 5], [50, 3], [90, 1]]);
      const completed = rnd.chance(0.86);
      const durationMin = completed ? planned : Math.max(5, Math.round(planned * rnd.float(0.3, 0.8)));
      if (date === todayKey && t + durationMin > nowMin) break;
      const interruptions = completed ? rnd.weighted([[0, 6], [1, 3], [2, 1]]) : rnd.int(1, 4);
      const time = minutesToTime(roundTo(t, 5));
      focusSessions.push(record('fc', date, time, { date, time, label: rnd.pick(FOCUS_LABELS), durationMin, completed, interruptions }));
      t += durationMin + rnd.int(10, 90);
      if (i === 1) t = Math.max(t, 820);
    }
  });
  return focusSessions;
}

function genMeds(ctx) {
  const { rnd, keys, record, todayKey, startKey } = ctx;
  const allDays = [0, 1, 2, 3, 4, 5, 6];
  const pastStart = addDays(startKey, -40);
  const allergyStart = addDays(startKey, Math.min(10, keys.length - 1));
  const allergyEnd = addDays(startKey, Math.min(38, keys.length - 1));
  const defs = [
    { name: 'Vitamin D3', dose: 1000, unit: 'IU', form: 'softgel', times: ['08:00'], days: allDays, startDate: pastStart, endDate: null, instructions: 'Take with breakfast.', color: '#ca8a04', active: true, stock: 46, refillAt: 14, adherence: 0.9 },
    { name: 'Magnesium glycinate', dose: 200, unit: 'mg', form: 'capsule', times: ['21:30'], days: allDays, startDate: pastStart, endDate: null, instructions: 'Take in the evening, about an hour before bed.', color: '#7c3aed', active: true, stock: 22, refillAt: 10, adherence: 0.82 },
    { name: 'Omega-3 fish oil', dose: 1000, unit: 'mg', form: 'softgel', times: ['08:00', '19:00'], days: [1, 2, 3, 4, 5], startDate: addDays(startKey, 5), endDate: null, instructions: 'Take with food.', color: '#0891b2', active: true, stock: 9, refillAt: 12, adherence: 0.8 },
    { name: 'Antihistamine', dose: 10, unit: 'mg', form: 'tablet', times: ['07:30'], days: allDays, startDate: allergyStart, endDate: allergyEnd, instructions: 'During pollen season only.', color: '#db2777', active: false, stock: 4, refillAt: 0, adherence: 0.93 },
  ];
  const meds = [];
  const medLogs = [];
  const nowMin = timeToMinutes(ctx.nowTime);
  for (const def of defs) {
    const { adherence, ...fields } = def;
    const med = record('rx', fields.startDate, '09:00', fields);
    meds.push(med);
    keys.forEach((date) => {
      if (date < fields.startDate || (fields.endDate && date > fields.endDate)) return;
      if (!fields.days.includes(weekday(date))) return;
      for (const time of fields.times) {
        const scheduled = timeToMinutes(time);
        if (date === todayKey && scheduled > nowMin) continue;
        const roll = rnd.next();
        const adj = isWeekend(date) ? adherence - 0.06 : adherence;
        if (roll < adj) {
          const takenAt = minutesToTime(scheduled + Math.round(clamp(rnd.gauss(12, 15), -15, 90)));
          medLogs.push(record('rxl', date, takenAt, { medId: med.id, date, time, takenAt, status: 'taken' }));
        } else if (roll < adj + 0.05) {
          medLogs.push(record('rxl', date, time, { medId: med.id, date, time, takenAt: null, status: 'skipped' }));
        }
      }
    });
  }
  return { meds, medLogs };
}

function genHabits(ctx, links) {
  const { rnd, keys, record, startKey, progress, todayKey } = ctx;
  const weekdays = [1, 2, 3, 4, 5];
  const defs = [
    { name: 'Morning walk', icon: 'footprints', color: '#16a34a', kind: 'check', target: 1, unit: '', schedule: 'daily', days: [0, 1, 2, 3, 4, 5, 6], timesPerWeek: 7, category: 'Fitness', reminderTime: '07:15', note: 'At least 15 minutes outside.', base: 0.76 },
    { name: 'Workout', icon: 'dumbbell', color: '#ea580c', kind: 'check', target: 1, unit: '', schedule: 'custom', days: [1, 2, 4, 6], timesPerWeek: 4, category: 'Fitness', reminderTime: '17:30', note: 'Strength on Mon/Thu, runs on Tue/Sat.', link: 'workout' },
    { name: 'Meditate', icon: 'leaf', color: '#0891b2', kind: 'check', target: 1, unit: '', schedule: 'daily', days: [0, 1, 2, 3, 4, 5, 6], timesPerWeek: 7, category: 'Mind', reminderTime: '07:00', note: '', link: 'meditation' },
    { name: 'Drink 8 glasses of water', icon: 'droplet', color: '#2563eb', kind: 'count', target: 8, unit: 'glasses', schedule: 'daily', days: [0, 1, 2, 3, 4, 5, 6], timesPerWeek: 7, category: 'Health', reminderTime: null, note: 'Counts every drink logged.', link: 'water' },
    { name: 'Read 20 pages', icon: 'book', color: '#7c3aed', kind: 'check', target: 1, unit: '', schedule: 'daily', days: [0, 1, 2, 3, 4, 5, 6], timesPerWeek: 7, category: 'Growth', reminderTime: '21:00', note: '', base: 0.72 },
    { name: 'Stretch', icon: 'activity', color: '#db2777', kind: 'count', target: 10, unit: 'minutes', schedule: 'weekdays', days: weekdays, timesPerWeek: 5, category: 'Fitness', reminderTime: '12:30', note: 'A short mobility routine at lunchtime.', base: 0.8 },
    { name: 'No screens after 22:00', icon: 'moon', color: '#4f46e5', kind: 'check', target: 1, unit: '', schedule: 'daily', days: [0, 1, 2, 3, 4, 5, 6], timesPerWeek: 7, category: 'Sleep', reminderTime: '21:45', note: '', base: 0.7 },
  ];
  const habits = [];
  const habitLogs = [];
  const nowMin = timeToMinutes(ctx.nowTime);
  defs.forEach((def, order) => {
    const { base, link, ...fields } = def;
    const habit = record('hb', startKey, '08:00', { ...fields, archived: false, order });
    habits.push(habit);
    keys.forEach((date) => {
      if (!fields.days.includes(weekday(date))) return;
      if (date === todayKey && fields.reminderTime && timeToMinutes(fields.reminderTime) > nowMin) return;
      let count = 0;
      if (link === 'workout') count = links.workoutsByDate[date] ? 1 : 0;
      else if (link === 'meditation') count = links.meditationsByDate[date] ? 1 : 0;
      else if (link === 'water') count = Math.min(links.waterCountByDate[date] || 0, 12);
      else {
        const p = base + 0.08 * progress(date) - (isWeekend(date) ? 0.06 : 0);
        if (rnd.chance(p)) count = fields.kind === 'count' ? Math.max(fields.target, rnd.int(fields.target, fields.target + 5)) : 1;
        else if (fields.kind === 'count' && rnd.chance(0.4)) count = rnd.int(1, fields.target - 1);
      }
      if (count > 0) habitLogs.push(record('hl', date, '20:00', { habitId: habit.id, date, count, note: '' }));
    });
  });
  return { habits, habitLogs };
}

function genGoals(ctx, data) {
  const { rnd, keys, record, startKey, todayKey } = ctx;
  const goals = [];
  const goalLogs = [];
  const runs = data.workouts.filter((w) => w.type === 'run' && w.distanceKm);
  const runTotal = round(runs.reduce((s, w) => s + w.distanceKm, 0), 1);

  const runGoal = record('gl', startKey, '09:00', {
    title: 'Run 150 km this season', category: 'Fitness', type: 'numeric', unit: 'km', start: 0,
    target: Math.max(30, Math.round((150 * keys.length) / 90 / 10) * 10), current: runTotal,
    startDate: startKey, deadline: addDays(todayKey, 21), milestones: [], status: 'active', note: 'Steady, easy miles. Long run on Saturdays.', color: '#ea580c',
  });
  goals.push(runGoal);
  let cumulative = 0;
  for (const w of runs) {
    cumulative = round(cumulative + w.distanceKm, 1);
    goalLogs.push(record('gll', w.date, w.time, { goalId: runGoal.id, date: w.date, value: cumulative, note: w.title }));
  }

  const firstWeight = data.weights[0];
  const lastWeight = data.weights[data.weights.length - 1];
  const weightGoal = record('gl', startKey, '09:05', {
    title: 'Reach a healthy weight', category: 'Health', type: 'numeric', unit: 'kg', start: firstWeight.weightKg,
    target: 76, current: lastWeight.weightKg, startDate: startKey, deadline: addDays(todayKey, 60), milestones: [], status: 'active',
    note: 'Slow and sustainable: about 0.3 kg per week.', color: '#16a34a',
  });
  goals.push(weightGoal);
  data.weights.filter((wt, i) => i === 0 || weekday(wt.date) === 0 || wt === lastWeight).forEach((wt) => {
    goalLogs.push(record('gll', wt.date, '07:05', { goalId: weightGoal.id, date: wt.date, value: wt.weightKg, note: '' }));
  });

  const bookDays = keys.filter(() => rnd.chance(0.035)).slice(0, 5);
  const bookTitles = ['Finished a novel', 'Finished a book on habits', 'Finished a travel memoir', 'Finished a history book', 'Finished a short story collection'];
  const booksGoal = record('gl', startKey, '09:10', {
    title: 'Read 8 books', category: 'Growth', type: 'numeric', unit: 'books', start: 0, target: 8, current: bookDays.length,
    startDate: startKey, deadline: addDays(todayKey, 75), milestones: [], status: 'active', note: '', color: '#7c3aed',
  });
  goals.push(booksGoal);
  bookDays.forEach((date, i) => goalLogs.push(record('gll', date, '21:30', { goalId: booksGoal.id, date, value: i + 1, note: bookTitles[i] })));

  const msId = (n) => `demo-ms-${n}`;
  const milestoneTitles = ['Run 5 km without stopping', 'Run 7.5 km comfortably', 'Sign up for a local 10K', 'Complete a 10 km training run', 'Race day'];
  const longest = runs.reduce((m, w) => Math.max(m, w.distanceKm), 0);
  const doneFlags = [true, longest >= 7.5, true, longest >= 10, false];
  const raceGoal = record('gl', startKey, '09:15', {
    title: 'Finish a 10K race', category: 'Fitness', type: 'milestones', unit: 'steps', start: 0, target: milestoneTitles.length,
    current: doneFlags.filter(Boolean).length, startDate: startKey, deadline: addDays(todayKey, 35),
    milestones: milestoneTitles.map((title, i) => ({ id: msId(i + 1), title, done: doneFlags[i] })), status: 'active', note: '', color: '#2563eb',
  });
  goals.push(raceGoal);
  let msCount = 0;
  doneFlags.forEach((done, i) => {
    if (!done) return;
    msCount++;
    const date = keys[Math.min(keys.length - 1, Math.floor(((i + 1) * keys.length) / 6))];
    goalLogs.push(record('gll', date, '18:00', { goalId: raceGoal.id, date, value: msCount, note: milestoneTitles[i] }));
  });

  const sessions = data.meditations.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const medDays = [...new Set(sessions.map((m) => m.date))];
  const completedDate = medDays[Math.min(29, medDays.length - 1)] || todayKey;
  const meditateGoal = record('gl', startKey, '09:20', {
    title: 'Meditate on 30 different days', category: 'Mind', type: 'numeric', unit: 'days', start: 0, target: 30,
    current: Math.min(30, medDays.length), startDate: startKey, deadline: addDays(startKey, 60), milestones: [],
    status: medDays.length >= 30 ? 'completed' : 'active', note: '', color: '#0891b2',
  });
  goals.push(meditateGoal);
  medDays.slice(0, 30).forEach((date, i) => {
    if ((i + 1) % 5 === 0 || date === completedDate) goalLogs.push(record('gll', date, '07:30', { goalId: meditateGoal.id, date, value: i + 1, note: '' }));
  });

  const caffeineStart = addDays(startKey, Math.min(3, keys.length - 1));
  const caffeineGoal = record('gl', caffeineStart, '10:00', {
    title: 'No coffee after noon for a month', category: 'Sleep', type: 'numeric', unit: 'days', start: 0, target: 30, current: 9,
    startDate: caffeineStart, deadline: addDays(caffeineStart, 30), milestones: [], status: 'abandoned',
    note: 'Paused: too hard during a busy stretch at work. Will try again later.', color: '#db2777',
  });
  goals.push(caffeineGoal);
  goalLogs.push(record('gll', addDays(caffeineStart, 9), '20:00', { goalId: caffeineGoal.id, date: addDays(caffeineStart, 9), value: 9, note: '' }));

  return { goals, goalLogs };
}

/* ------------------------------------------------------------------ Public API */

/**
 * Fill every collection (except achievements) with deterministic fictional data
 * covering the last `days` days. Replaces existing records in those collections.
 * Returns a summary { [collection]: count }.
 */
export function generateDemoData({ days = 90, seed = DEFAULT_SEED } = {}) {
  const span = clamp(Math.round(Number(days) || 90), 14, 365);
  const rnd = createRandom(seed);
  const { record } = createFactory();
  const todayKey = today();
  const keys = lastNDays(span, todayKey);
  const startKey = keys[0];
  const now = new Date();
  const ctx = {
    rnd, record, keys, startKey, todayKey,
    nowTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    progress: (date) => (keys.length > 1 ? keys.indexOf(date) / (keys.length - 1) : 1),
  };

  const { sleep, byDate: sleepByDate } = genSleep(ctx);
  const { workouts, byDate: workoutsByDate } = genWorkouts(ctx);
  const { meditations, byDate: meditationsByDate } = genMeditations(ctx);
  const { moods, byDate: moodsByDate } = genMoods(ctx, sleepByDate, workoutsByDate, meditationsByDate);
  const journal = genJournal(ctx, sleepByDate, workoutsByDate, meditationsByDate, moodsByDate);
  const { water, countByDate: waterCountByDate } = genWater(ctx);
  const { body, weights } = genBody(ctx, workoutsByDate);
  const meals = genMeals(ctx);
  const focusSessions = genFocus(ctx);
  const { meds, medLogs } = genMeds(ctx);
  const { habits, habitLogs } = genHabits(ctx, { workoutsByDate, meditationsByDate, waterCountByDate });
  const { goals, goalLogs } = genGoals(ctx, { workouts, weights, meditations });
  const customFoods = CUSTOM_FOODS.map((f) => record('cf', startKey, '12:00', { ...f }));

  const data = {
    habits, habitLogs, goals, goalLogs, moods, journal, sleep, water, body,
    workouts, meals, customFoods, meditations, focusSessions, meds, medLogs,
  };
  const summary = {};
  for (const [collection, items] of Object.entries(data)) {
    store.replaceAll(collection, items);
    summary[collection] = items.length;
  }

  const settings = store.getSettings();
  const patch = {};
  if (settings.heightCm == null) patch.heightCm = 178;
  if (settings.weightGoalKg == null) patch.weightGoalKg = 76;
  if (Object.keys(patch).length) store.updateSettings(patch);
  store.flush();
  return summary;
}

/** True when any collection other than achievements holds at least one record. */
export function hasAnyData() {
  return COLLECTIONS.some((c) => c !== 'achievements' && store.list(c).length > 0);
}

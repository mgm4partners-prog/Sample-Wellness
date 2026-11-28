// Achievement catalogue. Each definition measures one number from the
// evaluation context (see buildContext in js/services/achievements.js) and
// unlocks when that number reaches `target`. `define()` derives the
// check(ctx) and progress(ctx) functions every achievement exposes.

export const TIERS = {
  bronze: { id: 'bronze', label: 'Bronze', points: 10, rank: 1 },
  silver: { id: 'silver', label: 'Silver', points: 25, rank: 2 },
  gold: { id: 'gold', label: 'Gold', points: 50, rank: 3 },
  platinum: { id: 'platinum', label: 'Platinum', points: 100, rank: 4 },
};

export const TIER_ORDER = ['bronze', 'silver', 'gold', 'platinum'];

export const CATEGORIES = {
  habits: { id: 'habits', label: 'Habits', icon: 'habits', path: '/habits' },
  goals: { id: 'goals', label: 'Goals', icon: 'target', path: '/goals' },
  mood: { id: 'mood', label: 'Mood', icon: 'smile', path: '/mood' },
  journal: { id: 'journal', label: 'Journal', icon: 'book', path: '/journal' },
  sleep: { id: 'sleep', label: 'Sleep', icon: 'moon', path: '/sleep' },
  water: { id: 'water', label: 'Water', icon: 'droplet', path: '/water' },
  nutrition: { id: 'nutrition', label: 'Nutrition', icon: 'apple', path: '/nutrition' },
  workouts: { id: 'workouts', label: 'Workouts', icon: 'dumbbell', path: '/workouts' },
  body: { id: 'body', label: 'Body', icon: 'scale', path: '/body' },
  mindfulness: { id: 'mindfulness', label: 'Mindfulness', icon: 'leaf', path: '/mindfulness' },
  focus: { id: 'focus', label: 'Focus', icon: 'timer', path: '/focus' },
  medications: { id: 'medications', label: 'Medications', icon: 'pill', path: '/medications' },
  general: { id: 'general', label: 'Consistency', icon: 'star', path: '/' },
};

export const CATEGORY_ORDER = Object.keys(CATEGORIES);

const roundTo = (v, digits = 0) => {
  const f = 10 ** digits;
  return Math.round((Number(v) || 0) * f) / f;
};

/**
 * Normalise a definition: adds points, check() and progress().
 * `metric(ctx)` returns a number; the achievement unlocks at metric >= target.
 */
function define(def) {
  const { metric, target, digits = 0 } = def;
  return Object.freeze({
    unit: '',
    hint: '',
    ...def,
    points: TIERS[def.tier].points,
    check: (ctx) => metric(ctx) >= target,
    progress: (ctx) => ({ value: Math.min(roundTo(metric(ctx), digits), target), target }),
  });
}

/* ------------------------------------------------------------------ Habits */

const HABITS = [
  {
    key: 'habit-blueprint', title: 'Blueprint', icon: 'habits', tier: 'bronze',
    description: 'Create your first habit.',
    hint: 'Open Habits and add something small you want to repeat.',
    metric: (c) => c.count('habits'), target: 1,
  },
  {
    key: 'habit-first-tick', title: 'First Tick', icon: 'check', tier: 'bronze',
    description: 'Complete a habit for the first time.',
    hint: 'Mark any habit as done today.',
    metric: (c) => c.habits.completions, target: 1,
  },
  {
    key: 'habit-collection', title: 'Habit Stack', icon: 'list', tier: 'silver',
    description: 'Keep five active habits at the same time.',
    hint: 'Pair new habits with existing routines to make them stick.',
    metric: (c) => c.habits.activeCount, target: 5,
  },
  {
    key: 'habit-week', title: 'Week Warrior', icon: 'flame', tier: 'bronze',
    description: 'Reach a 7-day streak on any habit.',
    hint: 'Streaks count scheduled days, so rest days never break them.',
    metric: (c) => c.habits.bestStreak, target: 7, unit: 'days',
  },
  {
    key: 'habit-month', title: 'Rooted', icon: 'flame', tier: 'gold',
    description: 'Reach a 30-day streak on any habit.',
    hint: 'A month of repetition is where habits start to feel automatic.',
    metric: (c) => c.habits.bestStreak, target: 30, unit: 'days',
  },
  {
    key: 'habit-hundred-streak', title: 'Unbreakable', icon: 'flame', tier: 'platinum',
    description: 'Reach a 100-day streak on any habit.',
    hint: 'Protect the streak on hard days with a minimum version of the habit.',
    metric: (c) => c.habits.bestStreak, target: 100, unit: 'days',
  },
  {
    key: 'habit-perfect-day', title: 'Perfect Day', icon: 'checkCircle', tier: 'bronze',
    description: 'Complete every habit scheduled for a day.',
    hint: 'Finish all of today\'s scheduled habits.',
    metric: (c) => c.habits.perfectDays.length, target: 1,
  },
  {
    key: 'habit-perfect-week', title: 'Flawless Week', icon: 'sparkles', tier: 'gold',
    description: 'Seven perfect habit days in a row.',
    hint: 'Keep the list short enough that every day can be a perfect day.',
    metric: (c) => c.habits.perfectStreak, target: 7, unit: 'days',
  },
  {
    key: 'habit-100', title: 'Centurion', icon: 'award', tier: 'silver',
    description: 'Log 100 habit completions.',
    metric: (c) => c.habits.completions, target: 100,
  },
  {
    key: 'habit-500', title: 'Creature of Habit', icon: 'trophy', tier: 'gold',
    description: 'Log 500 habit completions.',
    metric: (c) => c.habits.completions, target: 500,
  },
];

/* ------------------------------------------------------------------- Goals */

const GOALS = [
  {
    key: 'goal-set', title: 'Eyes on the Prize', icon: 'target', tier: 'bronze',
    description: 'Set your first goal.',
    hint: 'Make it specific and give it a deadline.',
    metric: (c) => c.count('goals'), target: 1,
  },
  {
    key: 'goal-updates', title: 'Progress Report', icon: 'trendUp', tier: 'bronze',
    description: 'Record 10 progress updates on your goals.',
    metric: (c) => c.count('goalLogs'), target: 10,
  },
  {
    key: 'goal-milestones', title: 'Stepping Stones', icon: 'checkCircle', tier: 'silver',
    description: 'Tick off 10 goal milestones.',
    hint: 'Break big goals into milestones you can finish in a week.',
    metric: (c) => c.goals.milestonesDone, target: 10,
  },
  {
    key: 'goal-complete', title: 'Mission Accomplished', icon: 'award', tier: 'silver',
    description: 'Complete a goal.',
    metric: (c) => c.goals.completed, target: 1,
  },
  {
    key: 'goal-ahead', title: 'Ahead of Schedule', icon: 'clock', tier: 'gold',
    description: 'Complete a goal before its deadline.',
    metric: (c) => c.goals.completedEarly, target: 1,
  },
  {
    key: 'goal-five', title: 'Goal Getter', icon: 'trophy', tier: 'gold',
    description: 'Complete five goals.',
    metric: (c) => c.goals.completed, target: 5,
  },
  {
    key: 'goal-ten', title: 'Visionary', icon: 'star', tier: 'platinum',
    description: 'Complete ten goals.',
    metric: (c) => c.goals.completed, target: 10,
  },
];

/* -------------------------------------------------------------------- Mood */

const MOOD = [
  {
    key: 'mood-first', title: 'Checking In', icon: 'smile', tier: 'bronze',
    description: 'Log your first mood.',
    metric: (c) => c.count('moods'), target: 1,
  },
  {
    key: 'mood-early', title: 'Morning Pulse', icon: 'sun', tier: 'bronze',
    description: 'Log a mood before 8:00 in the morning.',
    metric: (c) => c.count('moods', (m) => m.time && m.time < '08:00'), target: 1,
  },
  {
    key: 'mood-week', title: 'Self-Aware', icon: 'calendar', tier: 'bronze',
    description: 'Log your mood 7 days in a row.',
    metric: (c) => c.longest(c.days('moods')), target: 7, unit: 'days',
  },
  {
    key: 'mood-30', title: 'Mood Mapper', icon: 'chart', tier: 'silver',
    description: 'Log 30 mood check-ins.',
    metric: (c) => c.count('moods'), target: 30,
  },
  {
    key: 'mood-vocabulary', title: 'Emotional Vocabulary', icon: 'tag', tier: 'silver',
    description: 'Name 15 different emotions in your check-ins.',
    hint: 'Try picking more specific emotions than just "good" or "bad".',
    metric: (c) => c.distinct('moods', (m) => m.emotions || []), target: 15,
  },
  {
    key: 'mood-bright-week', title: 'Bright Week', icon: 'sun', tier: 'silver',
    description: 'Average a good mood (4+) for 7 days in a row.',
    metric: (c) => c.mood.goodStreak, target: 7, unit: 'days',
  },
  {
    key: 'mood-month', title: 'Steady Observer', icon: 'flame', tier: 'gold',
    description: 'Log your mood 30 days in a row.',
    metric: (c) => c.longest(c.days('moods')), target: 30, unit: 'days',
  },
  {
    key: 'mood-100-days', title: 'Inner Weather Report', icon: 'brain', tier: 'gold',
    description: 'Log your mood on 100 different days.',
    metric: (c) => c.days('moods').length, target: 100, unit: 'days',
  },
];

/* ----------------------------------------------------------------- Journal */

const JOURNAL = [
  {
    key: 'journal-first', title: 'Dear Diary', icon: 'book', tier: 'bronze',
    description: 'Write your first journal entry.',
    metric: (c) => c.count('journal'), target: 1,
  },
  {
    key: 'journal-10', title: 'Storyteller', icon: 'edit', tier: 'bronze',
    description: 'Write 10 journal entries.',
    metric: (c) => c.count('journal'), target: 10,
  },
  {
    key: 'journal-tags', title: 'Librarian', icon: 'tag', tier: 'bronze',
    description: 'Use 10 different tags across your journal.',
    metric: (c) => c.distinct('journal', (j) => j.tags || []), target: 10,
  },
  {
    key: 'journal-longform', title: 'Long-form Thinker', icon: 'book', tier: 'silver',
    description: 'Write a single entry of 500 words or more.',
    metric: (c) => c.journal.longestEntry, target: 500, unit: 'words',
  },
  {
    key: 'journal-week', title: 'Daily Pages', icon: 'calendar', tier: 'silver',
    description: 'Journal 7 days in a row.',
    metric: (c) => c.longest(c.days('journal')), target: 7, unit: 'days',
  },
  {
    key: 'journal-50', title: 'Chronicler', icon: 'book', tier: 'silver',
    description: 'Write 50 journal entries.',
    metric: (c) => c.count('journal'), target: 50,
  },
  {
    key: 'journal-gratitude', title: 'Grateful Heart', icon: 'heart', tier: 'gold',
    description: 'Record 100 things you are grateful for.',
    hint: 'Add gratitude items to your journal entries.',
    metric: (c) => c.journal.gratitude, target: 100,
  },
  {
    key: 'journal-words', title: 'Novelist', icon: 'edit', tier: 'gold',
    description: 'Write 10,000 words in your journal.',
    metric: (c) => c.journal.words, target: 10000, unit: 'words',
  },
  {
    key: 'journal-month', title: 'Habitual Writer', icon: 'flame', tier: 'gold',
    description: 'Journal 30 days in a row.',
    metric: (c) => c.longest(c.days('journal')), target: 30, unit: 'days',
  },
];

/* ------------------------------------------------------------------- Sleep */

const SLEEP = [
  {
    key: 'sleep-first', title: 'Lights Out', icon: 'moon', tier: 'bronze',
    description: 'Log your first night of sleep.',
    metric: (c) => c.count('sleep'), target: 1,
  },
  {
    key: 'sleep-goal-week', title: 'Well Rested', icon: 'bed', tier: 'silver',
    description: 'Meet your sleep goal 7 nights in a row.',
    hint: 'Your sleep goal lives in Settings.',
    metric: (c) => c.sleep.goalStreak, target: 7, unit: 'nights',
  },
  {
    key: 'sleep-log-streak', title: 'Night Watch', icon: 'calendar', tier: 'silver',
    description: 'Log sleep 14 nights in a row.',
    metric: (c) => c.longest(c.days('sleep')), target: 14, unit: 'nights',
  },
  {
    key: 'sleep-quality', title: 'Sweet Dreams', icon: 'star', tier: 'silver',
    description: 'Rate 10 nights with top sleep quality.',
    metric: (c) => c.count('sleep', (x) => Number(x.quality) >= 5), target: 10, unit: 'nights',
  },
  {
    key: 'sleep-rhythm', title: 'Circadian Rhythm', icon: 'clock', tier: 'gold',
    description: 'Go to bed within the same hour for 7 nights in a row.',
    hint: 'A consistent bedtime is one of the strongest levers for better sleep.',
    metric: (c) => c.sleep.consistentStreak, target: 7, unit: 'nights',
  },
  {
    key: 'sleep-goal-30', title: 'Dream Keeper', icon: 'moon', tier: 'gold',
    description: 'Meet your sleep goal on 30 nights.',
    metric: (c) => c.sleep.goalNights, target: 30, unit: 'nights',
  },
  {
    key: 'sleep-100', title: 'Sleep Scientist', icon: 'chart', tier: 'gold',
    description: 'Log 100 nights of sleep.',
    metric: (c) => c.count('sleep'), target: 100, unit: 'nights',
  },
];

/* ------------------------------------------------------------------- Water */

const WATER = [
  {
    key: 'water-first', title: 'First Sip', icon: 'droplet', tier: 'bronze',
    description: 'Log your first drink.',
    metric: (c) => c.count('water'), target: 1,
  },
  {
    key: 'water-goal', title: 'Hydrated', icon: 'droplet', tier: 'bronze',
    description: 'Reach your daily water goal.',
    metric: (c) => c.water.goalDays.length, target: 1,
  },
  {
    key: 'water-variety', title: 'Drinks Menu', icon: 'coffee', tier: 'bronze',
    description: 'Log four different kinds of drinks.',
    metric: (c) => c.distinct('water', (w) => w.drink || 'water'), target: 4,
  },
  {
    key: 'water-week', title: 'Hydration Habit', icon: 'flame', tier: 'silver',
    description: 'Reach your water goal 7 days in a row.',
    metric: (c) => c.longest(c.water.goalDays), target: 7, unit: 'days',
  },
  {
    key: 'water-100l', title: 'Reservoir', icon: 'droplet', tier: 'silver',
    description: 'Drink 100 litres in total.',
    metric: (c) => c.total('water', 'ml') / 1000, target: 100, unit: 'L', digits: 1,
  },
  {
    key: 'water-30', title: 'Wellspring', icon: 'award', tier: 'gold',
    description: 'Reach your water goal on 30 days.',
    metric: (c) => c.water.goalDays.length, target: 30, unit: 'days',
  },
  {
    key: 'water-1000l', title: 'Ocean', icon: 'wind', tier: 'platinum',
    description: 'Drink 1,000 litres in total.',
    metric: (c) => c.total('water', 'ml') / 1000, target: 1000, unit: 'L', digits: 1,
  },
];

/* --------------------------------------------------------------- Nutrition */

const NUTRITION = [
  {
    key: 'meal-first', title: 'Bon Appétit', icon: 'utensils', tier: 'bronze',
    description: 'Log your first meal.',
    metric: (c) => c.count('meals'), target: 1,
  },
  {
    key: 'meal-full-day', title: 'Three Square Meals', icon: 'utensils', tier: 'bronze',
    description: 'Log breakfast, lunch and dinner on the same day.',
    metric: (c) => c.nutrition.fullDays, target: 1,
  },
  {
    key: 'custom-foods', title: 'Recipe Box', icon: 'list', tier: 'bronze',
    description: 'Save five custom foods.',
    metric: (c) => c.count('customFoods'), target: 5,
  },
  {
    key: 'meal-week', title: 'Mindful Eater', icon: 'calendar', tier: 'silver',
    description: 'Log meals 7 days in a row.',
    metric: (c) => c.longest(c.days('meals')), target: 7, unit: 'days',
  },
  {
    key: 'protein-goal', title: 'Protein Pro', icon: 'zap', tier: 'silver',
    description: 'Hit your protein goal on 7 days.',
    metric: (c) => c.nutrition.proteinDays, target: 7, unit: 'days',
  },
  {
    key: 'fiber-days', title: 'Fibre Fan', icon: 'leaf', tier: 'silver',
    description: 'Eat 25 g of fibre or more on 10 days.',
    metric: (c) => c.nutrition.fiberDays, target: 10, unit: 'days',
  },
  {
    key: 'meal-100', title: 'Food Diarist', icon: 'book', tier: 'silver',
    description: 'Log 100 meals.',
    metric: (c) => c.count('meals'), target: 100,
  },
  {
    key: 'calorie-target', title: 'Balanced Plate', icon: 'target', tier: 'gold',
    description: 'Land within 10% of your calorie goal on 14 days.',
    metric: (c) => c.nutrition.onTargetDays, target: 14, unit: 'days',
  },
  {
    key: 'food-variety', title: 'Eat the Rainbow', icon: 'apple', tier: 'gold',
    description: 'Log 50 different foods.',
    metric: (c) => c.nutrition.distinctFoods, target: 50, unit: 'foods',
  },
];

/* ---------------------------------------------------------------- Workouts */

const WORKOUTS = [
  {
    key: 'workout-first', title: 'First Rep', icon: 'dumbbell', tier: 'bronze',
    description: 'Log your first workout.',
    metric: (c) => c.count('workouts'), target: 1,
  },
  {
    key: 'workout-10', title: 'Getting Moving', icon: 'activity', tier: 'bronze',
    description: 'Log 10 workouts.',
    metric: (c) => c.count('workouts'), target: 10,
  },
  {
    key: 'workout-variety', title: 'Cross Trainer', icon: 'grid', tier: 'silver',
    description: 'Try five different workout types.',
    metric: (c) => c.distinct('workouts', (w) => w.type || 'other'), target: 5, unit: 'types',
  },
  {
    key: 'workout-long', title: 'Endurance', icon: 'clock', tier: 'silver',
    description: 'Complete a single workout of 2 hours or more.',
    metric: (c) => c.workouts.longestMin, target: 120, unit: 'min',
  },
  {
    key: 'workout-minutes', title: 'Thousand Minutes', icon: 'timer', tier: 'silver',
    description: 'Exercise for 1,000 minutes in total.',
    metric: (c) => c.total('workouts', 'durationMin'), target: 1000, unit: 'min',
  },
  {
    key: 'workout-50', title: 'Athlete', icon: 'award', tier: 'silver',
    description: 'Log 50 workouts.',
    metric: (c) => c.count('workouts'), target: 50,
  },
  {
    key: 'workout-weeks', title: 'Training Block', icon: 'calendar', tier: 'gold',
    description: 'Hit your weekly workout goal 4 weeks in a row.',
    hint: 'Your weekly workout goal lives in Settings.',
    metric: (c) => c.workouts.goalWeekStreak, target: 4, unit: 'weeks',
  },
  {
    key: 'workout-distance', title: 'Century Distance', icon: 'footprints', tier: 'gold',
    description: 'Cover 100 km across your workouts.',
    metric: (c) => c.total('workouts', 'distanceKm'), target: 100, unit: 'km', digits: 1,
  },
  {
    key: 'workout-volume', title: 'Heavy Lifter', icon: 'dumbbell', tier: 'gold',
    description: 'Lift 10,000 kg of total volume (reps × weight).',
    metric: (c) => c.workouts.volumeKg, target: 10000, unit: 'kg',
  },
  {
    key: 'workout-200', title: 'Iron Will', icon: 'trophy', tier: 'platinum',
    description: 'Log 200 workouts.',
    metric: (c) => c.count('workouts'), target: 200,
  },
];

/* -------------------------------------------------------------------- Body */

const BODY = [
  {
    key: 'body-first', title: 'Baseline', icon: 'scale', tier: 'bronze',
    description: 'Record your first body measurement.',
    metric: (c) => c.count('body'), target: 1,
  },
  {
    key: 'body-tape', title: 'Tape Measure', icon: 'ruler', tier: 'bronze',
    description: 'Log waist, hip and chest in one entry.',
    metric: (c) => c.count('body', (b) => b.waistCm && b.hipCm && b.chestCm), target: 1,
  },
  {
    key: 'body-bp', title: 'Under Pressure', icon: 'heart', tier: 'bronze',
    description: 'Record 10 blood pressure readings.',
    metric: (c) => c.count('body', (b) => b.systolic && b.diastolic), target: 10,
  },
  {
    key: 'body-30', title: 'Tracking Trends', icon: 'chart', tier: 'silver',
    description: 'Record 30 body entries.',
    metric: (c) => c.count('body'), target: 30,
  },
  {
    key: 'steps-10', title: 'Ten Thousand', icon: 'footprints', tier: 'silver',
    description: 'Walk 10,000 steps on 10 days.',
    metric: (c) => c.body.stepDays, target: 10, unit: 'days',
  },
  {
    key: 'steps-50', title: 'Wanderer', icon: 'footprints', tier: 'gold',
    description: 'Walk 10,000 steps on 50 days.',
    metric: (c) => c.body.stepDays, target: 50, unit: 'days',
  },
  {
    key: 'weight-goal', title: 'Goal Weight', icon: 'target', tier: 'platinum',
    description: 'Reach the goal weight set in Settings.',
    hint: 'Set a goal weight in Settings, then log your weight over time.',
    metric: (c) => c.body.weightGoalPct, target: 100, unit: '%',
  },
];

/* ------------------------------------------------------------- Mindfulness */

const MINDFULNESS = [
  {
    key: 'mind-first', title: 'Deep Breath', icon: 'wind', tier: 'bronze',
    description: 'Complete your first mindfulness session.',
    metric: (c) => c.count('meditations'), target: 1,
  },
  {
    key: 'mind-hour', title: 'Calm Hour', icon: 'leaf', tier: 'bronze',
    description: 'Practise for 60 minutes in total.',
    metric: (c) => c.mindful.minutes, target: 60, unit: 'min',
  },
  {
    key: 'mind-variety', title: 'Explorer of Stillness', icon: 'sparkles', tier: 'silver',
    description: 'Try meditation, breathing, body scan and sleep sessions.',
    metric: (c) => c.distinct('meditations', (m) => m.type), target: 4, unit: 'types',
  },
  {
    key: 'mind-uplift', title: 'Uplifted', icon: 'smile', tier: 'silver',
    description: 'Finish 10 sessions feeling better than when you started.',
    metric: (c) => c.count('meditations', (m) => m.moodBefore != null && m.moodAfter != null && Number(m.moodAfter) > Number(m.moodBefore)), target: 10,
  },
  {
    key: 'mind-week', title: 'Zen Week', icon: 'calendar', tier: 'silver',
    description: 'Practise mindfulness 7 days in a row.',
    metric: (c) => c.longest(c.days('meditations')), target: 7, unit: 'days',
  },
  {
    key: 'mind-600', title: 'Ten Hours of Calm', icon: 'leaf', tier: 'silver',
    description: 'Practise for 600 minutes in total.',
    metric: (c) => c.mindful.minutes, target: 600, unit: 'min',
  },
  {
    key: 'mind-month', title: 'Still Waters', icon: 'flame', tier: 'gold',
    description: 'Practise mindfulness 30 days in a row.',
    metric: (c) => c.longest(c.days('meditations')), target: 30, unit: 'days',
  },
  {
    key: 'mind-3000', title: 'Monk Mode', icon: 'brain', tier: 'gold',
    description: 'Practise for 50 hours in total.',
    metric: (c) => c.mindful.minutes, target: 3000, unit: 'min',
  },
];

/* ------------------------------------------------------------------- Focus */

const FOCUS = [
  {
    key: 'focus-first', title: 'In the Zone', icon: 'timer', tier: 'bronze',
    description: 'Complete your first focus session.',
    metric: (c) => c.focus.completed, target: 1,
  },
  {
    key: 'focus-week', title: 'Deep Worker', icon: 'calendar', tier: 'silver',
    description: 'Complete focus sessions 7 days in a row.',
    metric: (c) => c.longest(c.focus.days), target: 7, unit: 'days',
  },
  {
    key: 'focus-undisturbed', title: 'Do Not Disturb', icon: 'mute', tier: 'silver',
    description: 'Complete 10 sessions with zero interruptions.',
    metric: (c) => c.focus.clean, target: 10,
  },
  {
    key: 'focus-25', title: 'Pomodoro Pro', icon: 'clock', tier: 'silver',
    description: 'Complete 25 focus sessions.',
    metric: (c) => c.focus.completed, target: 25,
  },
  {
    key: 'focus-10h', title: 'Ten Focused Hours', icon: 'zap', tier: 'silver',
    description: 'Accumulate 10 hours of completed focus time.',
    metric: (c) => c.focus.minutes / 60, target: 10, unit: 'h', digits: 1,
  },
  {
    key: 'focus-deep-day', title: 'Flow State', icon: 'brain', tier: 'gold',
    description: 'Focus for 4 hours or more in a single day.',
    metric: (c) => c.focus.bestDayMin, target: 240, unit: 'min',
  },
  {
    key: 'focus-100h', title: 'Master of Attention', icon: 'trophy', tier: 'platinum',
    description: 'Accumulate 100 hours of completed focus time.',
    metric: (c) => c.focus.minutes / 60, target: 100, unit: 'h', digits: 1,
  },
];

/* ------------------------------------------------------------- Medications */

const MEDICATIONS = [
  {
    key: 'med-added', title: 'Medicine Cabinet', icon: 'pill', tier: 'bronze',
    description: 'Add your first medication or supplement.',
    metric: (c) => c.count('meds'), target: 1,
  },
  {
    key: 'med-first-dose', title: 'On the Dot', icon: 'check', tier: 'bronze',
    description: 'Mark your first dose as taken.',
    metric: (c) => c.meds.taken, target: 1,
  },
  {
    key: 'med-100', title: 'Reliable', icon: 'award', tier: 'silver',
    description: 'Take 100 scheduled doses.',
    metric: (c) => c.meds.taken, target: 100, unit: 'doses',
  },
  {
    key: 'med-week', title: 'Perfect Adherence', icon: 'checkCircle', tier: 'gold',
    description: 'Take every scheduled dose 7 days in a row.',
    metric: (c) => c.longest(c.meds.perfectDays), target: 7, unit: 'days',
  },
  {
    key: 'med-month', title: 'Clockwork', icon: 'clock', tier: 'platinum',
    description: 'Take every scheduled dose 30 days in a row.',
    metric: (c) => c.longest(c.meds.perfectDays), target: 30, unit: 'days',
  },
];

/* -------------------------------------------------------- General & meta */

const GENERAL = [
  {
    key: 'general-hello', title: 'Hello, Wellness', icon: 'sparkles', tier: 'bronze',
    description: 'Log anything for the first time.',
    metric: (c) => c.activeDays.length, target: 1, unit: 'days',
  },
  {
    key: 'general-explorer', title: 'Explorer', icon: 'search', tier: 'bronze',
    description: 'Log entries in six different areas of the app.',
    metric: (c) => c.areasUsed, target: 6, unit: 'areas',
  },
  {
    key: 'general-night-owl', title: 'Night Owl', icon: 'moon', tier: 'bronze',
    description: 'Log something after 11 PM.',
    metric: (c) => c.timeOfDay.lateEntries, target: 1,
  },
  {
    key: 'general-early-bird', title: 'Early Bird', icon: 'sun', tier: 'bronze',
    description: 'Log something before 6 AM.',
    metric: (c) => c.timeOfDay.earlyEntries, target: 1,
  },
  {
    key: 'general-week', title: 'Showing Up', icon: 'flame', tier: 'silver',
    description: 'Log something 7 days in a row.',
    metric: (c) => c.longest(c.activeDays), target: 7, unit: 'days',
  },
  {
    key: 'general-month', title: 'Committed', icon: 'flame', tier: 'gold',
    description: 'Log something 30 days in a row.',
    metric: (c) => c.longest(c.activeDays), target: 30, unit: 'days',
  },
  {
    key: 'general-renaissance', title: 'Renaissance', icon: 'grid', tier: 'gold',
    description: 'Log entries in all twelve areas of the app.',
    metric: (c) => c.areasUsed, target: 12, unit: 'areas',
  },
  {
    key: 'general-hundred', title: 'Hundred Days', icon: 'trophy', tier: 'platinum',
    description: 'Log something 100 days in a row.',
    metric: (c) => c.longest(c.activeDays), target: 100, unit: 'days',
  },
  {
    key: 'general-year', title: 'Year of Wellness', icon: 'calendar', tier: 'platinum',
    description: 'Log something on 365 different days.',
    metric: (c) => c.activeDays.length, target: 365, unit: 'days',
  },
  {
    key: 'meta-collector', title: 'Collector', icon: 'gift', tier: 'gold',
    description: 'Unlock 25 achievements.',
    metric: (c) => c.unlockedCount(), target: 25,
  },
  {
    key: 'meta-completionist', title: 'Completionist', icon: 'award', tier: 'platinum',
    description: 'Unlock 60 achievements.',
    metric: (c) => c.unlockedCount(), target: 60,
  },
];

const GROUPS = {
  habits: HABITS,
  goals: GOALS,
  mood: MOOD,
  journal: JOURNAL,
  sleep: SLEEP,
  water: WATER,
  nutrition: NUTRITION,
  workouts: WORKOUTS,
  body: BODY,
  mindfulness: MINDFULNESS,
  focus: FOCUS,
  medications: MEDICATIONS,
  general: GENERAL,
};

/** Every achievement, grouped by category order and normalised. Meta achievements come last. */
export const ACHIEVEMENTS = Object.freeze(
  Object.entries(GROUPS).flatMap(([category, defs]) => defs.map((d) => define({ ...d, category }))),
);

export const ACHIEVEMENT_MAP = new Map(ACHIEVEMENTS.map((a) => [a.key, a]));

export const MAX_POINTS = ACHIEVEMENTS.reduce((acc, a) => acc + a.points, 0);

/** Level ladder: minimum points per level. */
export const LEVELS = Object.freeze([
  { min: 0, name: 'Newcomer' },
  { min: 30, name: 'Seedling' },
  { min: 80, name: 'Sprout' },
  { min: 150, name: 'Sapling' },
  { min: 250, name: 'Explorer' },
  { min: 380, name: 'Pathfinder' },
  { min: 550, name: 'Achiever' },
  { min: 760, name: 'Trailblazer' },
  { min: 1000, name: 'Champion' },
  { min: 1300, name: 'Virtuoso' },
  { min: 1650, name: 'Luminary' },
  { min: 2050, name: 'Sage' },
  { min: 2500, name: 'Legend' },
  { min: 3000, name: 'Paragon' },
  { min: 3500, name: 'Transcendent' },
]);

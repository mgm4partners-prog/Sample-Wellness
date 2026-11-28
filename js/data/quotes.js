// Original short motivational lines for the "quote of the day" widget.
// Each entry has the text and a theme tag used to pick an icon.

export const QUOTES = [
  { text: 'Small steps still move you forward.', theme: 'progress' },
  { text: 'Rest is part of the work, not a break from it.', theme: 'rest' },
  { text: 'A glass of water is a tiny act of self-respect.', theme: 'body' },
  { text: 'You do not need a perfect day to have a good one.', theme: 'mind' },
  { text: 'Consistency beats intensity when the race is long.', theme: 'progress' },
  { text: 'Breathe in for four, out for six. Begin again.', theme: 'mind' },
  { text: 'Progress hides in the days you almost skipped.', theme: 'progress' },
  { text: 'Your body keeps the score of every kind choice.', theme: 'body' },
  { text: 'Notice one good thing. Then notice another.', theme: 'mind' },
  { text: 'An early night is a gift to tomorrow you.', theme: 'rest' },
  { text: 'Motion changes emotion. Take a short walk.', theme: 'body' },
  { text: 'Start where you are, with what you have today.', theme: 'progress' },
  { text: 'You are allowed to grow slowly.', theme: 'mind' },
  { text: 'Five minutes of focus is better than an hour of worry.', theme: 'focus' },
  { text: 'Habits are votes for the person you want to become.', theme: 'progress' },
  { text: 'Feed yourself like someone you care about.', theme: 'body' },
  { text: 'The pause before reacting is where your power lives.', theme: 'mind' },
  { text: 'Sleep is the quiet engine behind every good day.', theme: 'rest' },
  { text: 'Do the next right thing, then the one after it.', theme: 'progress' },
  { text: 'A calm mind sees more options.', theme: 'mind' },
  { text: 'Strong is built one ordinary rep at a time.', theme: 'body' },
  { text: 'Missing once is an accident. Missing twice is a choice. Return today.', theme: 'progress' },
  { text: 'Let today be lighter than yesterday.', theme: 'mind' },
  { text: 'Deep work starts with one closed tab.', theme: 'focus' },
  { text: 'Your pace is still a pace.', theme: 'progress' },
  { text: 'Stretch what feels tight, including your thinking.', theme: 'body' },
  { text: 'Gratitude turns enough into plenty.', theme: 'mind' },
  { text: 'Protect your mornings and your evenings will thank you.', theme: 'rest' },
  { text: 'One honest check-in beats a week of guessing.', theme: 'mind' },
  { text: 'Energy is managed, not found.', theme: 'body' },
  { text: 'Be curious about your patterns, not critical of them.', theme: 'mind' },
  { text: 'The best workout is the one you actually do.', theme: 'body' },
  { text: 'Celebrate the streak, forgive the gap.', theme: 'progress' },
  { text: 'Quiet minutes add up to a quieter mind.', theme: 'mind' },
  { text: 'Single-tasking is a superpower in a noisy world.', theme: 'focus' },
  { text: 'Tired is information, not failure.', theme: 'rest' },
  { text: 'Make the healthy choice the easy choice.', theme: 'progress' },
  { text: 'You can reset at any hour of the day.', theme: 'mind' },
  { text: 'Fuel, move, rest, repeat.', theme: 'body' },
  { text: 'Write it down and let your mind put it down.', theme: 'mind' },
  { text: 'Attention is the currency of a good life. Spend it well.', theme: 'focus' },
  { text: 'Your future self is built from today\'s defaults.', theme: 'progress' },
  { text: 'Slow breathing tells your body it is safe.', theme: 'mind' },
  { text: 'Screens off, lights low, sleep follows.', theme: 'rest' },
  { text: 'A short walk can solve a long problem.', theme: 'body' },
  { text: 'Effort counts even when results are quiet.', theme: 'progress' },
  { text: 'Kindness to yourself is not a reward. It is a requirement.', theme: 'mind' },
  { text: 'Finish one thing before you start the next.', theme: 'focus' },
  { text: 'Hydrate first, decide second.', theme: 'body' },
  { text: 'Rhythm matters more than willpower.', theme: 'progress' },
  { text: 'A messy journal page is still a clear head.', theme: 'mind' },
  { text: 'Recovery days are training days for patience.', theme: 'rest' },
  { text: 'Look how far you have come before you look ahead.', theme: 'progress' },
  { text: 'Feelings are weather. You are the sky.', theme: 'mind' },
  { text: 'Every meal is a fresh start.', theme: 'body' },
  { text: 'Guard the first hour of focus like a treasure.', theme: 'focus' },
  { text: 'Good enough, done today, beats perfect someday.', theme: 'progress' },
  { text: 'Unclench your jaw. Drop your shoulders. Carry on.', theme: 'mind' },
  { text: 'The bed is for sleep. Let it be simple.', theme: 'rest' },
  { text: 'Tiny wins compound into big change.', theme: 'progress' },
  { text: 'You showed up. That already counts.', theme: 'mind' },
  { text: 'Move a little more than you did yesterday.', theme: 'body' },
];

export const QUOTE_THEME_ICONS = {
  progress: 'trendUp',
  rest: 'moon',
  body: 'heart',
  mind: 'brain',
  focus: 'timer',
};

/** Deterministic quote for a day key; `offset` lets the user browse to neighbours. */
export function quoteForDay(dayKey, offset = 0) {
  let hash = 0;
  for (const ch of dayKey) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const n = QUOTES.length;
  const index = (((hash + offset) % n) + n) % n;
  return { ...QUOTES[index], index };
}

export default QUOTES;

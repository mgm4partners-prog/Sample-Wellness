// Emotion wheel and mood reference data used by the Mood and Journal pages.
// Colors reference CSS custom properties so they follow the light/dark theme;
// the --mood-* and --emo-* tokens are defined in the page stylesheets.

/** The five-point mood scale. */
export const MOOD_LEVELS = [
  { score: 1, emoji: '😞', label: 'Awful', color: 'var(--mood-1)' },
  { score: 2, emoji: '😕', label: 'Low', color: 'var(--mood-2)' },
  { score: 3, emoji: '😐', label: 'Okay', color: 'var(--mood-3)' },
  { score: 4, emoji: '🙂', label: 'Good', color: 'var(--mood-4)' },
  { score: 5, emoji: '😄', label: 'Great', color: 'var(--mood-5)' },
];

export const ENERGY_LEVELS = [
  { score: 1, symbol: '🪫', label: 'Drained' },
  { score: 2, symbol: '😴', label: 'Tired' },
  { score: 3, symbol: '🙂', label: 'Steady' },
  { score: 4, symbol: '⚡', label: 'Energized' },
  { score: 5, symbol: '🚀', label: 'Buzzing' },
];

export const STRESS_LEVELS = [
  { score: 1, symbol: '🌿', label: 'Calm' },
  { score: 2, symbol: '😌', label: 'Relaxed' },
  { score: 3, symbol: '😶', label: 'Some' },
  { score: 4, symbol: '😣', label: 'Stressed' },
  { score: 5, symbol: '🌋', label: 'Overwhelmed' },
];

/**
 * Core emotions with related, more specific feelings.
 * valence: +1 pleasant, 0 mixed, -1 unpleasant.
 */
export const EMOTION_WHEEL = [
  {
    id: 'joy', label: 'Joy', valence: 1, color: 'var(--emo-joy)',
    feelings: ['Happy', 'Cheerful', 'Content', 'Proud', 'Playful', 'Optimistic', 'Excited', 'Delighted', 'Amused'],
  },
  {
    id: 'love', label: 'Love', valence: 1, color: 'var(--emo-love)',
    feelings: ['Grateful', 'Caring', 'Connected', 'Affectionate', 'Appreciated', 'Compassionate', 'Trusting', 'Close'],
  },
  {
    id: 'calm', label: 'Calm', valence: 1, color: 'var(--emo-calm)',
    feelings: ['Peaceful', 'Relaxed', 'Safe', 'Balanced', 'Grounded', 'Relieved', 'Patient', 'Centered'],
  },
  {
    id: 'surprise', label: 'Surprise', valence: 0, color: 'var(--emo-surprise)',
    feelings: ['Amazed', 'Curious', 'Inspired', 'Confused', 'Startled', 'Moved', 'Awed'],
  },
  {
    id: 'sadness', label: 'Sadness', valence: -1, color: 'var(--emo-sadness)',
    feelings: ['Sad', 'Lonely', 'Disappointed', 'Hurt', 'Hopeless', 'Nostalgic', 'Empty', 'Grieving'],
  },
  {
    id: 'fear', label: 'Fear', valence: -1, color: 'var(--emo-fear)',
    feelings: ['Anxious', 'Worried', 'Nervous', 'Insecure', 'Overwhelmed', 'Scared', 'Restless', 'Vulnerable'],
  },
  {
    id: 'anger', label: 'Anger', valence: -1, color: 'var(--emo-anger)',
    feelings: ['Frustrated', 'Irritated', 'Annoyed', 'Resentful', 'Jealous', 'Impatient', 'Bitter', 'Defensive'],
  },
  {
    id: 'tired', label: 'Low energy', valence: -1, color: 'var(--emo-tired)',
    feelings: ['Tired', 'Bored', 'Unmotivated', 'Numb', 'Drained', 'Foggy', 'Burned out'],
  },
];

/** Things that commonly influence mood, grouped for display. */
export const FACTOR_GROUPS = [
  { id: 'body', label: 'Body', factors: ['Sleep', 'Exercise', 'Food', 'Health', 'Weather', 'Outdoors'] },
  { id: 'people', label: 'People', factors: ['Family', 'Friends', 'Partner', 'Social', 'Alone time', 'Pets'] },
  { id: 'life', label: 'Life', factors: ['Work', 'Study', 'Money', 'Chores', 'Commute', 'Travel'] },
  { id: 'mind', label: 'Mind', factors: ['Hobbies', 'Music', 'Reading', 'Meditation', 'Screen time', 'News'] },
];

export const FACTORS = FACTOR_GROUPS.flatMap((g) => g.factors);

/** Map of feeling label -> core emotion object. */
const FEELING_INDEX = new Map();
for (const core of EMOTION_WHEEL) {
  FEELING_INDEX.set(core.label.toLowerCase(), core);
  for (const f of core.feelings) FEELING_INDEX.set(f.toLowerCase(), core);
}

/** Find the core emotion a feeling belongs to (null for custom feelings). */
export function coreOf(feeling) {
  return FEELING_INDEX.get(String(feeling || '').toLowerCase()) || null;
}

/** Mood level object for a score (rounded). Returns null when score is empty. */
export function moodLevel(score) {
  if (score == null || isNaN(score)) return null;
  const idx = Math.min(5, Math.max(1, Math.round(score))) - 1;
  return MOOD_LEVELS[idx];
}

export const moodEmoji = (score) => (moodLevel(score) ? moodLevel(score).emoji : '');
export const moodLabel = (score) => (moodLevel(score) ? moodLevel(score).label : '');
export const moodColor = (score) => (moodLevel(score) ? moodLevel(score).color : 'var(--surface-3)');

export function levelLabel(levels, score) {
  const lv = levels.find((l) => l.score === Math.round(score));
  return lv ? lv.label : '';
}

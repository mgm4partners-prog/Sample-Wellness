// Shared constants for the Workouts page.

export const WORKOUT_TYPES = [
  { value: 'strength', label: 'Strength', icon: 'dumbbell', met: 5.0, distance: false, builder: true, color: 'var(--series-1)' },
  { value: 'run', label: 'Run', icon: 'footprints', met: 9.8, distance: true, builder: false, color: 'var(--series-2)' },
  { value: 'walk', label: 'Walk', icon: 'footprints', met: 3.8, distance: true, builder: false, color: 'var(--series-6)' },
  { value: 'cycle', label: 'Cycle', icon: 'activity', met: 7.5, distance: true, builder: false, color: 'var(--series-3)' },
  { value: 'swim', label: 'Swim', icon: 'droplet', met: 7.0, distance: true, builder: false, color: 'var(--info)' },
  { value: 'yoga', label: 'Yoga & mobility', icon: 'leaf', met: 2.8, distance: false, builder: true, color: 'var(--series-5)' },
  { value: 'hiit', label: 'HIIT', icon: 'flame', met: 8.0, distance: false, builder: true, color: 'var(--series-4)' },
  { value: 'sport', label: 'Sport', icon: 'trophy', met: 6.5, distance: false, builder: false, color: 'var(--warning)' },
  { value: 'other', label: 'Other', icon: 'zap', met: 4.0, distance: false, builder: true, color: 'var(--text-faint)' },
];

const TYPE_MAP = new Map(WORKOUT_TYPES.map((t) => [t.value, t]));

export function typeInfo(value) {
  return TYPE_MAP.get(value) || TYPE_MAP.get('other');
}

export const INTENSITY_LABELS = ['Very easy', 'Easy', 'Moderate', 'Hard', 'All out'];

/** Multiplier applied to a type's base MET for intensity 1..5. */
export const INTENSITY_FACTORS = [0.7, 0.85, 1, 1.15, 1.3];

export const DEFAULT_REST_SEC = 90;
export const REST_STEP_SEC = 15;
export const DEFAULT_BODY_WEIGHT_KG = 70;

/** Setting keys this page owns (stored alongside app settings). */
export const SETTINGS_TEMPLATES = 'workoutTemplates';
export const SETTINGS_REST = 'workoutRestSec';

/** localStorage key for an in-progress live session. */
export const LIVE_STORAGE_KEY = 'wellness.workouts.live';

export const TABS = [
  { id: 'log', label: 'Log', icon: 'list' },
  { id: 'templates', label: 'Routines', icon: 'copy' },
  { id: 'library', label: 'Exercises', icon: 'book' },
  { id: 'stats', label: 'Stats', icon: 'chart' },
];

export const STATS_RANGES = [
  { value: '4', label: '4 wk' },
  { value: '12', label: '12 wk' },
  { value: '26', label: '6 mo' },
  { value: '52', label: '1 yr' },
];

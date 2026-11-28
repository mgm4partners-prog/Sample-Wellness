// Goal field definitions shared by the Settings "Goals" tab and onboarding.
// Values are stored in metric; each field converts to and from the user's units.

import {
  isImperial, mlToDisplay, displayToMl, kgToDisplay, displayToKg, cmToDisplay, displayToCm,
  volumeUnit, weightUnit, lengthUnit,
} from '../../core/units.js';
import { round } from '../../core/stats.js';

const identity = (v) => v;

/**
 * Each definition:
 *   key        settings key (metric value)
 *   label      field label
 *   group      section heading in the Goals tab
 *   unit()     unit label for display
 *   toDisplay  metric -> display value
 *   fromDisplay display -> metric value
 *   min/max    metric bounds used for validation
 *   step()     input step in display units
 *   optional   empty allowed (stored as null)
 *   integer    round stored value to an integer
 *   hint       short help text
 */
export const GOAL_FIELDS = [
  {
    key: 'waterGoalMl', label: 'Daily water', group: 'Hydration & sleep', icon: 'droplet',
    unit: volumeUnit, toDisplay: mlToDisplay, fromDisplay: displayToMl,
    min: 250, max: 10000, step: () => (isImperial() ? 1 : 50), integer: true,
    hint: 'A common starting point is about 2,000 ml (68 oz).',
  },
  {
    key: 'sleepGoalHours', label: 'Sleep per night', group: 'Hydration & sleep', icon: 'moon',
    unit: () => 'hours', toDisplay: identity, fromDisplay: Number,
    min: 4, max: 12, step: () => 0.25,
    hint: 'Most adults do well with 7 to 9 hours.',
  },
  {
    key: 'calorieGoal', label: 'Daily calories', group: 'Nutrition', icon: 'utensils',
    unit: () => 'kcal', toDisplay: identity, fromDisplay: Number,
    min: 800, max: 6000, step: () => 10, integer: true,
  },
  {
    key: 'proteinGoalG', label: 'Protein', group: 'Nutrition', icon: 'apple',
    unit: () => 'g', toDisplay: identity, fromDisplay: Number,
    min: 0, max: 400, step: () => 1, integer: true,
  },
  {
    key: 'carbsGoalG', label: 'Carbohydrates', group: 'Nutrition', icon: 'apple',
    unit: () => 'g', toDisplay: identity, fromDisplay: Number,
    min: 0, max: 800, step: () => 1, integer: true,
  },
  {
    key: 'fatGoalG', label: 'Fat', group: 'Nutrition', icon: 'apple',
    unit: () => 'g', toDisplay: identity, fromDisplay: Number,
    min: 0, max: 300, step: () => 1, integer: true,
  },
  {
    key: 'workoutGoalPerWeek', label: 'Workouts per week', group: 'Activity', icon: 'dumbbell',
    unit: () => 'per week', toDisplay: identity, fromDisplay: Number,
    min: 0, max: 14, step: () => 1, integer: true,
  },
  {
    key: 'mindfulMinutesGoal', label: 'Mindful minutes per day', group: 'Mind', icon: 'leaf',
    unit: () => 'min', toDisplay: identity, fromDisplay: Number,
    min: 0, max: 240, step: () => 1, integer: true,
  },
  {
    key: 'focusMinutesGoal', label: 'Focus minutes per day', group: 'Mind', icon: 'timer',
    unit: () => 'min', toDisplay: identity, fromDisplay: Number,
    min: 0, max: 720, step: () => 5, integer: true,
  },
  {
    key: 'weightGoalKg', label: 'Target weight', group: 'Body', icon: 'scale',
    unit: weightUnit, toDisplay: kgToDisplay, fromDisplay: displayToKg,
    min: 25, max: 350, step: () => 0.1, optional: true,
    hint: 'Optional. Leave empty if you are not tracking a weight target.',
  },
  {
    key: 'heightCm', label: 'Height', group: 'Body', icon: 'ruler',
    unit: lengthUnit, toDisplay: cmToDisplay, fromDisplay: displayToCm,
    min: 80, max: 250, step: () => 0.1, optional: true,
    hint: 'Optional. Used to calculate BMI on the Body page.',
  },
];

export const GOAL_GROUPS = [...new Set(GOAL_FIELDS.map((f) => f.group))];

export function goalField(key) {
  return GOAL_FIELDS.find((f) => f.key === key);
}

/** Format a metric bound in display units for messages. */
function displayBound(def, metric) {
  const v = def.toDisplay(metric);
  return `${round(v, 1).toLocaleString()} ${def.unit()}`;
}

/**
 * Validate one display-unit value. Returns { value, error } where value is
 * the metric value to store (or null for an empty optional field).
 */
export function parseGoalValue(def, raw) {
  const text = raw == null ? '' : String(raw).trim();
  if (text === '') {
    if (def.optional) return { value: null, error: null };
    return { value: null, error: `${def.label} is required.` };
  }
  const num = Number(text);
  if (!Number.isFinite(num)) return { value: null, error: `${def.label} must be a number.` };
  let metric = def.fromDisplay(num);
  const tolerance = 1e-6 * Math.max(1, Math.abs(def.max));
  if (metric < def.min - tolerance || metric > def.max + tolerance) {
    return { value: null, error: `${def.label} must be between ${displayBound(def, def.min)} and ${displayBound(def, def.max)}.` };
  }
  metric = def.integer ? Math.round(metric) : round(metric, 2);
  return { value: metric, error: null };
}

/** Validate a map of { key: rawDisplayValue }. Returns { values, errors }. */
export function validateGoals(raw) {
  const values = {};
  const errors = {};
  for (const [key, input] of Object.entries(raw)) {
    const def = goalField(key);
    if (!def) continue;
    const { value, error } = parseGoalValue(def, input);
    if (error) errors[key] = error;
    else values[key] = value;
  }
  return { values, errors };
}

/** Display value for an input (empty string for null). */
export function displayGoalValue(def, metric) {
  if (metric == null || metric === '') return '';
  const v = def.toDisplay(metric);
  return v == null ? '' : String(round(v, 2));
}

/** Input attributes (min/max/step) expressed in display units. */
export function inputBounds(def) {
  return {
    min: String(Math.floor(def.toDisplay(def.min) * 100) / 100),
    max: String(Math.ceil(def.toDisplay(def.max) * 100) / 100),
    step: String(def.step()),
  };
}

/** Energy implied by macro targets, in kcal. */
export function macroCalories({ proteinGoalG = 0, carbsGoalG = 0, fatGoalG = 0 }) {
  return Math.round((proteinGoalG || 0) * 4 + (carbsGoalG || 0) * 4 + (fatGoalG || 0) * 9);
}

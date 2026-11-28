// Shared constants for the nutrition page.

export const MEAL_TYPES = [
  { id: 'breakfast', label: 'Breakfast', icon: 'coffee', time: '08:00' },
  { id: 'lunch', label: 'Lunch', icon: 'utensils', time: '12:30' },
  { id: 'dinner', label: 'Dinner', icon: 'flame', time: '19:00' },
  { id: 'snack', label: 'Snacks', icon: 'apple', time: '15:30' },
];

export const MEAL_TYPE_IDS = MEAL_TYPES.map((m) => m.id);

export const MEAL_TYPE_OPTIONS = MEAL_TYPES.map((m) => ({ value: m.id, label: m.label }));

/** Macronutrients with their goal setting key, display color and energy density. */
export const MACROS = [
  { key: 'protein', label: 'Protein', short: 'P', goalKey: 'proteinGoalG', color: 'var(--series-2)', kcalPerGram: 4 },
  { key: 'carbs', label: 'Carbs', short: 'C', goalKey: 'carbsGoalG', color: 'var(--series-3)', kcalPerGram: 4 },
  { key: 'fat', label: 'Fat', short: 'F', goalKey: 'fatGoalG', color: 'var(--series-4)', kcalPerGram: 9 },
];

export const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

export const NUTRIENT_LABELS = {
  kcal: 'Calories',
  protein: 'Protein',
  carbs: 'Carbs',
  fat: 'Fat',
  fiber: 'Fiber',
};

export const KCAL_COLOR = 'var(--accent)';
export const FIBER_COLOR = 'var(--series-6)';

/** Dietary fiber guideline: about 14 g for every 1,000 kcal eaten. */
export const FIBER_PER_1000_KCAL = 14;

export const ACTIVITY_LEVELS = [
  { value: '1.2', label: 'Sedentary — little or no exercise' },
  { value: '1.375', label: 'Light — exercise 1-3 days/week' },
  { value: '1.55', label: 'Moderate — exercise 3-5 days/week' },
  { value: '1.725', label: 'Active — hard exercise 6-7 days/week' },
  { value: '1.9', label: 'Very active — physical job or 2x training' },
];

/** Calorie adjustment relative to maintenance; ~7,700 kcal per kg of body weight. */
export const GOAL_PACES = [
  { value: '-750', label: 'Lose ~0.75 kg / week' },
  { value: '-500', label: 'Lose ~0.5 kg / week' },
  { value: '-250', label: 'Lose ~0.25 kg / week' },
  { value: '0', label: 'Maintain weight' },
  { value: '250', label: 'Gain ~0.25 kg / week' },
  { value: '500', label: 'Gain ~0.5 kg / week' },
];

/** Macro split presets as percentages of calories. */
export const MACRO_PRESETS = [
  { id: 'balanced', label: 'Balanced', protein: 25, carbs: 45, fat: 30 },
  { id: 'high-protein', label: 'High protein', protein: 35, carbs: 35, fat: 30 },
  { id: 'lower-carb', label: 'Lower carb', protein: 30, carbs: 25, fat: 45 },
  { id: 'endurance', label: 'Endurance', protein: 20, carbs: 55, fat: 25 },
];

/** Never suggest a daily target below this many kcal. */
export const MIN_SAFE_CALORIES = 1200;

export const RECENT_LIMIT = 12;
export const FREQUENT_LIMIT = 12;
export const HISTORY_DAYS = 90;
export const PICKER_PAGE_SIZE = 50;

export function mealTypeInfo(id) {
  return MEAL_TYPES.find((m) => m.id === id) || MEAL_TYPES[3];
}

/** Pick a sensible default meal type for a clock time. */
export function guessMealType(hhmm) {
  const hour = Number(String(hhmm || '').split(':')[0]);
  if (Number.isNaN(hour)) return 'snack';
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}

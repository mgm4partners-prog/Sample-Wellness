// Nutrition goal editor with a Mifflin-St Jeor calorie and macro calculator.

import { h, mount } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { field, input, select, row, formModal, toast, button, segmented } from '../../core/ui.js';
import { formatNumber } from '../../core/stats.js';
import { kgToDisplay, displayToKg, cmToDisplay, displayToCm, weightUnit, lengthUnit } from '../../core/units.js';
import { ACTIVITY_LEVELS, GOAL_PACES, MACRO_PRESETS, MACROS, MIN_SAFE_CALORIES } from './constants.js';
import { gramsFromSplit, kcalFromMacros, macroSplit, suggestGoals, fiberTarget, num } from './calc.js';
import { latestWeightKg } from './meals-data.js';
import { scoped } from './widgets.js';

const PROTEIN_OPTIONS = [
  { value: '0.8', label: '0.8 g/kg — general minimum' },
  { value: '1.2', label: '1.2 g/kg — active adults' },
  { value: '1.6', label: '1.6 g/kg — strength training' },
  { value: '2.0', label: '2.0 g/kg — high, during a cut' },
];

const FAT_OPTIONS = [
  { value: '25', label: '25% of calories' },
  { value: '30', label: '30% of calories' },
  { value: '35', label: '35% of calories' },
];

/** Live summary of how the macro grams relate to the calorie goal. */
function macroSummary(form) {
  const grams = { protein: num(form.proteinGoalG.value), carbs: num(form.carbsGoalG.value), fat: num(form.fatGoalG.value) };
  const fromMacros = kcalFromMacros(grams);
  const goal = num(form.calorieGoal.value);
  const split = macroSplit(grams);
  const diff = fromMacros - goal;
  const balanced = !goal || Math.abs(diff) <= Math.max(50, goal * 0.05);
  return h('div.nutri-goal-summary',
    h('div.nutri-goal-split', MACROS.map((m) => h('span.nutri-goal-split-item',
      h('span.legend-swatch', { style: { background: m.color } }),
      `${m.label} ${split[m.key]}%`))),
    h('p', { class: balanced ? 'nutri-muted' : 'nutri-warn-text' },
      fromMacros
        ? `Macros add up to ${formatNumber(fromMacros)} kcal${goal ? (balanced ? ', matching your calorie goal.' : ` — ${formatNumber(Math.abs(diff))} kcal ${diff > 0 ? 'above' : 'below'} your calorie goal.`) : '.'}`
        : 'Set macro targets in grams, or apply a preset.'),
    h('p.nutri-muted', `Suggested fiber: about ${fiberTarget(goal)} g per day.`));
}

function calculatorSection(onApply) {
  const weightKg = latestWeightKg();
  const heightCm = store.getSettings().heightCm;
  let sex = 'female';
  const result = h('div.nutri-calc-result');

  const fields = {
    age: input('calcAge', { type: 'number', min: 15, max: 100, step: 1, placeholder: 'Years' }),
    height: input('calcHeight', { type: 'number', min: 1, step: 0.1, value: heightCm ? cmToDisplay(heightCm) : '', placeholder: lengthUnit() }),
    weight: input('calcWeight', { type: 'number', min: 1, step: 0.1, value: weightKg ? kgToDisplay(weightKg) : '', placeholder: weightUnit() }),
    activity: select('calcActivity', ACTIVITY_LEVELS, '1.375'),
    pace: select('calcPace', GOAL_PACES, '0'),
    protein: select('calcProtein', PROTEIN_OPTIONS, '1.6'),
    fat: select('calcFat', FAT_OPTIONS, '30'),
  };

  const compute = () => suggestGoals({
    sex,
    age: num(fields.age.value),
    heightCm: displayToCm(fields.height.value),
    weightKg: displayToKg(fields.weight.value),
    activity: num(fields.activity.value),
    pace: num(fields.pace.value),
    proteinPerKg: num(fields.protein.value),
    fatPct: num(fields.fat.value),
  });

  const draw = () => {
    const res = compute();
    if (!res) {
      mount(result, h('p.nutri-muted', 'Enter age, height and weight to see an estimate.'));
      return;
    }
    mount(result,
      h('dl.kv',
        h('dt', 'Resting metabolism (BMR)'), h('dd', `${formatNumber(res.bmr)} kcal`),
        h('dt', 'Maintenance (TDEE)'), h('dd', `${formatNumber(res.maintenance)} kcal`),
        h('dt', 'Daily target'), h('dd', h('strong', `${formatNumber(res.calories)} kcal`)),
        h('dt', 'Protein · Carbs · Fat'), h('dd', `${res.protein} g · ${res.carbs} g · ${res.fat} g`)),
      res.clamped && h('p.nutri-warn-text', `The target was raised to stay above ${formatNumber(Math.max(MIN_SAFE_CALORIES, Math.min(res.bmr, res.maintenance)))} kcal. Very low intakes are best done with professional guidance.`),
      button('Use these goals', { variant: 'soft', icon: 'check', onClick: () => onApply(res) }));
  };

  Object.values(fields).forEach((el) => {
    el.addEventListener('input', draw);
    el.addEventListener('change', draw);
  });

  const section = h('details.nutri-calc', { open: !store.getSettings().calorieGoal || undefined },
    h('summary', 'Calculate goals from your body'),
    h('div.nutri-calc-body',
      h('p.nutri-form-hint', 'Uses the Mifflin-St Jeor equation multiplied by your activity level. Your age, sex and activity are only used for this estimate and are not saved.'),
      field('Sex', segmented([{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }], sex, (v) => { sex = v; draw(); }, { name: 'nutri-calc-sex' })),
      row(
        field('Age', fields.age),
        field(`Height (${lengthUnit()})`, fields.height, { hint: heightCm ? 'From settings' : null }),
        field(`Weight (${weightUnit()})`, fields.weight, { hint: weightKg ? 'Latest body entry' : null })),
      field('Activity level', fields.activity),
      row(field('Goal', fields.pace), field('Protein', fields.protein), field('Fat', fields.fat)),
      result));
  draw();
  return section;
}

/** Open the goal editor. */
export function openGoalsEditor() {
  const s = store.getSettings();
  const summary = h('div.nutri-goal-summary-wrap');
  const formRefresh = (form) => mount(summary, macroSummary(form));

  const kcalInput = input('calorieGoal', { type: 'number', value: s.calorieGoal, min: 800, max: 8000, step: 10, required: true });
  const proteinInput = input('proteinGoalG', { type: 'number', value: s.proteinGoalG, min: 0, max: 600, step: 1, required: true });
  const carbsInput = input('carbsGoalG', { type: 'number', value: s.carbsGoalG, min: 0, max: 1200, step: 1, required: true });
  const fatInput = input('fatGoalG', { type: 'number', value: s.fatGoalG, min: 0, max: 400, step: 1, required: true });
  [kcalInput, proteinInput, carbsInput, fatInput].forEach((el) => el.addEventListener('input', () => formRefresh(el.form)));

  const applyPreset = (preset) => {
    const grams = gramsFromSplit(num(kcalInput.value), preset);
    proteinInput.value = grams.protein;
    carbsInput.value = grams.carbs;
    fatInput.value = grams.fat;
    formRefresh(kcalInput.form);
  };

  const applyCalculated = (res) => {
    kcalInput.value = res.calories;
    proteinInput.value = res.protein;
    carbsInput.value = res.carbs;
    fatInput.value = res.fat;
    formRefresh(kcalInput.form);
    toast('Calculated goals filled in — save to keep them', { tone: 'info' });
  };

  const fields = scoped('nutri-goals-form',
    field('Daily calories (kcal)', kcalInput),
    row(field('Protein (g)', proteinInput), field('Carbs (g)', carbsInput), field('Fat (g)', fatInput)),
    h('div.nutri-presets',
      h('span.nutri-presets-label', 'Split presets'),
      h('div.cluster', MACRO_PRESETS.map((p) => button(`${p.label} ${p.protein}/${p.carbs}/${p.fat}`, {
        variant: 'ghost', size: 'sm', onClick: () => applyPreset(p),
      })))),
    summary,
    calculatorSection(applyCalculated));

  const m = formModal({
    title: 'Nutrition goals',
    fields,
    size: 'lg',
    submitLabel: 'Save goals',
    onSubmit: (values) => {
      const calorieGoal = Math.round(num(values.calorieGoal));
      if (calorieGoal < 800) return 'Calorie goal should be at least 800 kcal.';
      store.updateSettings({
        calorieGoal,
        proteinGoalG: Math.round(num(values.proteinGoalG)),
        carbsGoalG: Math.round(num(values.carbsGoalG)),
        fatGoalG: Math.round(num(values.fatGoalG)),
      });
      toast('Nutrition goals saved', { tone: 'success' });
      return true;
    },
  });
  formRefresh(kcalInput.form);
  return m;
}

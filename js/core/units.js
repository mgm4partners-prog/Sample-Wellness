// Unit conversion and display. Data is always stored in metric units
// (kg, cm, ml, km); conversion happens only for display and input.

import { setting } from './store.js';
import { round } from './stats.js';

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
export const ML_PER_OZ = 29.5735;
export const KM_PER_MI = 1.609344;

export const isImperial = () => setting('units') === 'imperial';

export const weightUnit = () => (isImperial() ? 'lb' : 'kg');
export const lengthUnit = () => (isImperial() ? 'in' : 'cm');
export const volumeUnit = () => (isImperial() ? 'oz' : 'ml');
export const distanceUnit = () => (isImperial() ? 'mi' : 'km');

export const kgToDisplay = (kg) => (kg == null ? null : round(isImperial() ? kg / KG_PER_LB : kg, 1));
export const displayToKg = (v) => (v == null || v === '' ? null : isImperial() ? Number(v) * KG_PER_LB : Number(v));
export const cmToDisplay = (cm) => (cm == null ? null : round(isImperial() ? cm / CM_PER_IN : cm, 1));
export const displayToCm = (v) => (v == null || v === '' ? null : isImperial() ? Number(v) * CM_PER_IN : Number(v));
export const mlToDisplay = (ml) => (ml == null ? null : round(isImperial() ? ml / ML_PER_OZ : ml, isImperial() ? 1 : 0));
export const displayToMl = (v) => (v == null || v === '' ? null : isImperial() ? Number(v) * ML_PER_OZ : Number(v));
export const kmToDisplay = (km) => (km == null ? null : round(isImperial() ? km / KM_PER_MI : km, 2));
export const displayToKm = (v) => (v == null || v === '' ? null : isImperial() ? Number(v) * KM_PER_MI : Number(v));

export const fmtWeight = (kg) => (kg == null ? '—' : `${kgToDisplay(kg)} ${weightUnit()}`);
export const fmtLength = (cm) => (cm == null ? '—' : `${cmToDisplay(cm)} ${lengthUnit()}`);
export const fmtVolume = (ml) => (ml == null ? '—' : `${mlToDisplay(ml).toLocaleString()} ${volumeUnit()}`);
export const fmtDistance = (km) => (km == null ? '—' : `${kmToDisplay(km)} ${distanceUnit()}`);

/** Body-mass index from kg and cm. */
export function bmi(kg, cm) {
  if (!kg || !cm) return null;
  const m = cm / 100;
  return round(kg / (m * m), 1);
}

export function bmiCategory(value) {
  if (value == null) return '';
  if (value < 18.5) return 'Underweight';
  if (value < 25) return 'Healthy range';
  if (value < 30) return 'Overweight';
  return 'Obese range';
}

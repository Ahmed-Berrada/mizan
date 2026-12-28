import { t } from './i18n';

/** How far the macros are from the calorie target (4 / 4 / 9 kcal per gram). */
export function macroGapText(kcal: number, protein: number, carbs: number, fat: number): string {
  const total = Math.round(protein * 4 + carbs * 4 + fat * 9);
  const gap = total - kcal;
  if (gap === 0) return t('Macros add up to {total} kcal, matching your calorie target.', { total });
  const values = { total, gap: Math.abs(gap) };
  return gap > 0
    ? t('Macros add up to {total} kcal, {gap} kcal above your calorie target.', values)
    : t('Macros add up to {total} kcal, {gap} kcal below your calorie target.', values);
}

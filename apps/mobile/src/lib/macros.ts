/** How far the macros are from the calorie target (4 / 4 / 9 kcal per gram). */
export function macroGapText(kcal: number, protein: number, carbs: number, fat: number): string {
  const total = Math.round(protein * 4 + carbs * 4 + fat * 9);
  const gap = total - kcal;
  const tail = gap === 0 ? 'matching your calorie target' : `${Math.abs(gap)} kcal ${gap > 0 ? 'above' : 'below'} your calorie target`;
  return `Macros add up to ${total} kcal, ${tail}.`;
}

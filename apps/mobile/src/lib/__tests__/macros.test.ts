import { macroGapText } from '../macros';

it('shows the gap between calories and macros', () => {
  expect(macroGapText(2000, 150, 200, 60)).toBe('Macros add up to 1940 kcal, 60 kcal below your calorie target.');
  expect(macroGapText(1900, 150, 200, 60)).toBe('Macros add up to 1940 kcal, 40 kcal above your calorie target.');
  expect(macroGapText(1940, 150, 200, 60)).toBe('Macros add up to 1940 kcal, matching your calorie target.');
});

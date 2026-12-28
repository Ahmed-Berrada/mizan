import { msg } from './i18n';

/**
 * Words that arrive as data (from the library, the figures or the shared rules) and are shown as
 * they are: listed here so that each has its French, then passed to `t` where displayed.
 */
export const WORDS = [
  // Muscles of the exercise library.
  msg('abdominals'), msg('abductors'), msg('adductors'), msg('biceps'), msg('calves'), msg('chest'), msg('forearms'), msg('glutes'), msg('hamstrings'),
  msg('lats'), msg('lower back'), msg('middle back'), msg('neck'), msg('quadriceps'), msg('shoulders'), msg('traps'), msg('triceps'),
  // Muscles named on the figures.
  msg('Abs'), msg('Adductors'), msg('Biceps'), msg('Calves'), msg('Chest'), msg('Forearms'), msg('Glutes'), msg('Hamstrings'), msg('Hip flexors'), msg('Lats'),
  msg('Lower back'), msg('Obliques'), msg('Outer hip'), msg('Quadriceps'), msg('Shoulders'), msg('Trapezius'), msg('Triceps'), msg('Upper back'),
  // Equipment.
  msg('bands'), msg('barbell'), msg('body only'), msg('cable'), msg('dumbbell'), msg('e-z curl bar'), msg('exercise ball'), msg('foam roll'), msg('kettlebells'),
  msg('machine'), msg('medicine ball'), msg('other'),
  // Parts of the score and nutrients.
  msg('nutrition'), msg('additives'), msg('processing'), msg('kcal'), msg('protein'), msg('carbs'), msg('fat'), msg('satFat'), msg('fiber'), msg('sugars'), msg('salt'),
  // Score labels, as read aloud.
  msg('excellent'), msg('good'), msg('poor'), msg('bad'),
  // Health store when there is none.
  msg('Health'),
];

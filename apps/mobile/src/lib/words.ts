import { msg } from './i18n';

/**
 * Words that arrive as data (from the shared rules) and are shown as they are, beyond those the
 * core dictionary already has (muscles, equipment, meals): listed here so that each has its French, then passed to `t` where displayed.
 */
export const WORDS = [
  // Parts of the score and nutrients.
  msg('nutrition'), msg('additives'), msg('processing'), msg('kcal'), msg('carbs'), msg('satFat'), msg('fiber'),
  // Score labels, as read aloud.
  msg('excellent'), msg('good'), msg('poor'), msg('bad'),
  // Health store when there is none.
  msg('Health'),
];

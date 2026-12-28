import { exerciseById, exerciseName, UPPER_LOWER } from '@mizan/core';

import { msg, t } from './i18n';

/** Names the app itself gave and stored in English; any other name is mine, shown as typed. */
const GIVEN = new Set<string>([msg('Workout'), ...UPPER_LOWER.map((s) => s.name)]);
export const routineName = (name: string): string => (GIVEN.has(name) ? t(name) : name);

/** Quick add stores its name in English too. */
const QUICK_ADD = msg('Quick add');
export const foodName = (name: string): string => (name === QUICK_ADD ? t(name) : name);

/** An exercise by its id, in the language of the app. */
export function nameOfExercise(id: string): string {
  const exercise = exerciseById(id);
  return exercise ? exerciseName(exercise) : id;
}

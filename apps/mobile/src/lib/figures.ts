import type { ImageSourcePropType } from 'react-native';

import { FIGURE_OF, FIGURES } from './figures.data';
import { msg } from './i18n';
import type { Scheme } from './theme';

/** Required by the licences of the anatomical model: shown wherever its figures are explained. */
export const FIGURE_CREDIT = msg('Figures: adapted from Z-Anatomy (CC BY-SA 4.0) and BodyParts3D, © The Database Center for Life Science (CC BY-SA 2.1 Japan). Shared under CC BY-SA 4.0: creativecommons.org/licenses/by-sa/4.0');

/** 3 = works most, 1 = helps. My own estimate. */
export type Level = 1 | 2 | 3;

export interface Figure {
  /** Looping animation and still image, drawn in the colours of each theme. */
  moving: Record<Scheme, ImageSourcePropType>;
  still: Record<Scheme, ImageSourcePropType>;
  /** Width ÷ height. */
  ratio: number;
  muscles: readonly (readonly [name: string, level: Level])[];
}

export { FIGURES };
export type FigureName = keyof typeof FIGURES;

/** The movement to show for an exercise, exact or the closest one, or null. */
export const figureOf = (exerciseId: string): FigureName | null => FIGURE_OF[exerciseId]?.[0] ?? null;

/** False when the figure shows the closest movement, with another grip or machine. */
export const isExactFigure = (exerciseId: string): boolean => FIGURE_OF[exerciseId]?.[1] ?? false;

/** Names of the muscles on the body map for those of a figure. */
const ON_MAP: Record<string, string> = {
  Chest: 'chest', Shoulders: 'shoulders', Triceps: 'triceps', Biceps: 'biceps', Forearms: 'forearms', Lats: 'lats', 'Upper back': 'middle back',
  Trapezius: 'traps', Abs: 'abdominals', Obliques: 'abdominals', 'Lower back': 'lower back', Glutes: 'glutes', 'Outer hip': 'abductors',
  'Hip flexors': 'abductors', Quadriceps: 'quadriceps', Hamstrings: 'hamstrings', Adductors: 'adductors', Calves: 'calves',
};

/** What the body map shows for a figure: the same muscles as its bars. */
export function mapOf(name: FigureName): { primary: string[]; secondary: string[] } {
  const at = (test: (level: Level) => boolean) => [...new Set(FIGURES[name].muscles.filter(([, level]) => test(level)).map(([m]) => ON_MAP[m] ?? m))];
  return { primary: at((l) => l === 3), secondary: at((l) => l < 3) };
}

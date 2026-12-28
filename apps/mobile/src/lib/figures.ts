import type { ImageSourcePropType } from 'react-native';

import type { Scheme } from './theme';

/** Required by the licences of the anatomical model: shown wherever its figures are explained. */
export const FIGURE_CREDIT = 'Figures: adapted from Z-Anatomy (CC BY-SA 4.0) and BodyParts3D, © The Database Center for Life Science (CC BY-SA 2.1 Japan). Shared under CC BY-SA 4.0.';

/** 3 = works most, 1 = helps. My own estimate. */
export type Level = 1 | 2 | 3;

interface Figure {
  /** Looping animation and still image, drawn in the colours of each theme. */
  moving: Record<Scheme, ImageSourcePropType>;
  still: Record<Scheme, ImageSourcePropType>;
  /** Width ÷ height. */
  ratio: number;
  muscles: readonly (readonly [name: string, level: Level])[];
}

export const FIGURES = {
  body: {
    moving: { dark: require('../../assets/figures/body-dark.webp'), light: require('../../assets/figures/body-light.webp') },
    still: { dark: require('../../assets/figures/body-dark-still.webp'), light: require('../../assets/figures/body-light-still.webp') },
    ratio: 436 / 1095,
    muscles: [],
  },
  bench: {
    moving: { dark: require('../../assets/figures/bench-dark.webp'), light: require('../../assets/figures/bench-light.webp') },
    still: { dark: require('../../assets/figures/bench-dark-still.webp'), light: require('../../assets/figures/bench-light-still.webp') },
    ratio: 4 / 3,
    muscles: [['Chest', 3], ['Triceps', 2], ['Shoulders', 2]],
  },
  incline: {
    moving: { dark: require('../../assets/figures/incline-dark.webp'), light: require('../../assets/figures/incline-light.webp') },
    still: { dark: require('../../assets/figures/incline-dark-still.webp'), light: require('../../assets/figures/incline-light-still.webp') },
    ratio: 4 / 3,
    muscles: [['Chest', 3], ['Shoulders', 3], ['Triceps', 2]],
  },
  row: {
    moving: { dark: require('../../assets/figures/row-dark.webp'), light: require('../../assets/figures/row-light.webp') },
    still: { dark: require('../../assets/figures/row-dark-still.webp'), light: require('../../assets/figures/row-light-still.webp') },
    ratio: 4 / 3,
    muscles: [['Lats', 3], ['Upper back', 3], ['Trapezius', 2], ['Biceps', 2], ['Lower back', 1]],
  },
  squat: {
    moving: { dark: require('../../assets/figures/squat-dark.webp'), light: require('../../assets/figures/squat-light.webp') },
    still: { dark: require('../../assets/figures/squat-dark-still.webp'), light: require('../../assets/figures/squat-light-still.webp') },
    ratio: 4 / 3,
    muscles: [['Quadriceps', 3], ['Glutes', 3], ['Adductors', 2], ['Hamstrings', 1]],
  },
} satisfies Record<string, Figure>;

export type FigureName = keyof typeof FIGURES;

/** Only exercises whose movement is exactly the one drawn. */
const FIGURE_OF: Record<string, FigureName> = {
  'Barbell_Bench_Press_-_Medium_Grip': 'bench',
  'Bench_Press_-_Powerlifting': 'bench',
  'Barbell_Incline_Bench_Press_-_Medium_Grip': 'incline',
  Bent_Over_Barbell_Row: 'row',
  Barbell_Squat: 'squat',
  Barbell_Full_Squat: 'squat',
};

export const figureOf = (exerciseId: string): FigureName | null => FIGURE_OF[exerciseId] ?? null;

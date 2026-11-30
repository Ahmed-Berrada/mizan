import type { ScoreLabel } from '@mizan/core';
import { useColorScheme } from 'react-native';

const light = {
  bg: '#F6F5F1',
  card: '#FFFFFF',
  text: '#16181D',
  muted: '#6B7078',
  border: '#E4E2DC',
  accent: '#1F6F5C',
  accentText: '#FFFFFF',
  danger: '#C2413B',
};

const dark: typeof light = {
  bg: '#0F1113',
  card: '#1A1D21',
  text: '#F1F1EE',
  muted: '#9A9FA6',
  border: '#2A2E34',
  accent: '#4DB89A',
  accentText: '#0F1113',
  danger: '#E5675F',
};

export type Palette = typeof light;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const LABEL_COLOR: Record<ScoreLabel, string> = {
  excellent: '#1E9E5A',
  good: '#7CB342',
  poor: '#F09A36',
  bad: '#DF4B45',
};

export const LABEL_TEXT: Record<ScoreLabel, string> = {
  excellent: 'Excellent',
  good: 'Good',
  poor: 'Poor',
  bad: 'Bad',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 8, md: 14, lg: 22 } as const;

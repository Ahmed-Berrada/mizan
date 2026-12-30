import type { ScoreLabel } from '@mizan/core';
import { useSyncExternalStore } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { msg } from './i18n';
import { loadAppearance, saveAppearance } from './settings';

/** Warm graphite and orange, the colour of a working muscle. Greys stay near neutral. */
const light = {
  bg: '#F6F5F3',
  card: '#FFFFFF',
  text: '#1D1E21',
  muted: '#55585F',
  border: '#D5D5D8',
  /** Thin lines that tie a number to the body, and empty gauges. */
  line: '#85868C',
  /** Fill of buttons and marks, with `accentText` on it. */
  accent: '#B84400',
  accentText: '#FFFFFF',
  /** The accent written as words or thin symbols. */
  accentInk: '#A33C00',
  /** An unselected choice. */
  chip: '#E9E8E6',
  /** Behind the figures, in both themes. */
  paper: '#FFFFFF',
  danger: '#B3263A',
  warning: '#FFD36B',
  warningText: '#2A1E00',
  /** A set ticked off. */
  done: '#1B7A48',
  /** Muscles by how much they work: strong, medium, light. */
  muscle: { 3: '#A63C00', 2: '#E8752F', 1: '#F6C3A0' },
  /** A score written as a word. */
  label: { excellent: '#146C3C', good: '#476B14', poor: '#8A5000', bad: '#AE231C' } as Record<ScoreLabel, string>,
};

const dark: typeof light = {
  bg: '#1D1E21',
  card: '#2B2D31',
  text: '#FFFFFF',
  muted: '#B4B7BE',
  border: '#3D4046',
  line: '#7E8087',
  accent: '#FF7A3D',
  accentText: '#1A0D05',
  accentInk: '#FF9460',
  chip: '#3A3D43',
  paper: '#FFFFFF',
  danger: '#FF8A96',
  warning: '#FFD36B',
  warningText: '#2A1E00',
  done: '#4ADE94',
  muscle: { 3: '#FF7A3D', 2: '#C4622F', 1: '#7A4B36' },
  label: { excellent: '#4FD08A', good: '#9CCC65', poor: '#F5A84C', bad: '#FF8A83' },
};

export const PALETTES = { light, dark };

export type Palette = typeof light;
export type Scheme = 'dark' | 'light';
export type Appearance = Scheme | 'phone';

let appearance: Appearance = loadAppearance();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useAppearance = (): Appearance => useSyncExternalStore(subscribe, () => appearance, () => appearance);

export async function setAppearance(next: Appearance): Promise<void> {
  await saveAppearance(next);
  appearance = next;
  listeners.forEach((fn) => fn());
}

/** Dark unless I chose otherwise. */
export function useScheme(): Scheme {
  const phone = useColorScheme();
  const chosen = useAppearance();
  if (chosen !== 'phone') return chosen;
  return phone === 'light' ? 'light' : 'dark';
}

export function usePalette(): Palette {
  return useScheme() === 'dark' ? dark : light;
}

/** Fill of a score badge, with `LABEL_ON` written on it. */
export const LABEL_COLOR: Record<ScoreLabel, string> = {
  excellent: '#1E9E5A',
  good: '#7CB342',
  poor: '#F09A36',
  bad: '#DF4B45',
};

export const LABEL_ON = '#14150F';

export const LABEL_TEXT: Record<ScoreLabel, string> = {
  excellent: msg('Excellent'),
  good: msg('Good'),
  poor: msg('Poor'),
  bad: msg('Bad'),
};

export const space = { xs: 4, sm: 8, md: 12, lg: 20, xl: 28 } as const;
export const radius = { sm: 8, md: 10, lg: 22 } as const;

/** Text inside a drawing: on the web it doesn't take the page's font by itself. */
export const chartFont = Platform.OS === 'web' ? 'system-ui, sans-serif' : undefined;

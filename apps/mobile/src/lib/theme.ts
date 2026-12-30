import type { ScoreLabel } from '@mizan/core';
import { useSyncExternalStore } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { msg } from './i18n';
import { loadAppearance, saveAppearance } from './settings';

/** White or black, and greys between. The colours belong to Milon's muscles and to the scores. */
const light = {
  bg: '#FFFFFF',
  card: '#F5F5F5',
  text: '#0A0A0A',
  muted: '#555555',
  border: '#D8D8D8',
  /** The edge of what can be pressed, thin lines that tie a number to the body, empty gauges. */
  line: '#767676',
  /** Fill of buttons and marks, with `accentText` on it. */
  accent: '#0A0A0A',
  accentText: '#FFFFFF',
  /** Links and thin symbols. A link is underlined: its colour alone doesn't tell. */
  accentInk: '#0A0A0A',
  /** An unselected choice. */
  chip: '#EBEBEB',
  /** Behind the figures. */
  paper: '#FFFFFF',
  danger: '#B3261E',
  warning: '#0A0A0A',
  warningText: '#FFFFFF',
  /** A set ticked off. */
  done: '#0A0A0A',
  /** Muscles by how much they work: strong, medium, light. */
  muscle: { 3: '#A63C00', 2: '#E8752F', 1: '#F6C3A0' },
  /** A score written as a word. */
  label: { excellent: '#0B5A2E', good: '#476B14', poor: '#8A5000', bad: '#B3261E' } as Record<ScoreLabel, string>,
};

const dark: typeof light = {
  bg: '#0A0A0A',
  card: '#1A1A1A',
  text: '#FFFFFF',
  muted: '#B4B4B4',
  border: '#313131',
  line: '#808080',
  accent: '#FFFFFF',
  accentText: '#0A0A0A',
  accentInk: '#FFFFFF',
  chip: '#2A2A2A',
  paper: '#0A0A0A',
  danger: '#FF9A90',
  warning: '#FFFFFF',
  warningText: '#0A0A0A',
  done: '#FFFFFF',
  muscle: { 3: '#FF7A3D', 2: '#C4622F', 1: '#7A4B36' },
  label: { excellent: '#4FD08A', good: '#9CCC65', poor: '#F5A84C', bad: '#FF9A90' },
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

/** Like the phone unless I chose otherwise. */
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
export const radius = { sm: 2, md: 2, lg: 2 } as const;

/** Text inside a drawing: on the web it doesn't take the page's font by itself. */
export const chartFont = Platform.OS === 'web' ? 'Figtree, system-ui, sans-serif' : undefined;

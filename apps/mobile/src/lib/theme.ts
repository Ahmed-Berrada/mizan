import type { ScoreLabel } from '@mizan/core';
import { useSyncExternalStore } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { msg } from './i18n';
import { loadAppearance, saveAppearance } from './settings';

const light = {
  bg: '#F6FAFD',
  card: '#FFFFFF',
  text: '#07121F',
  muted: '#4C5D72',
  border: '#C3D1DF',
  /** Thin lines that tie a number to the body, and empty gauges. */
  line: '#7D93AA',
  accent: '#005FA8',
  accentText: '#FFFFFF',
  danger: '#B3263A',
  warning: '#FFD36B',
  warningText: '#2A1E00',
  /** A set ticked off. */
  done: '#1B7A48',
  /** Muscles by how much they work: strong, medium, light. Same colours as the figures. */
  muscle: { 3: '#003F80', 2: '#3A97DA', 1: '#A5D3F0' },
};

const dark: typeof light = {
  bg: '#05080D',
  card: '#0D141D',
  text: '#EDF4FB',
  muted: '#93A3B8',
  border: '#26364A',
  line: '#5F7590',
  accent: '#62D9FF',
  accentText: '#03141A',
  danger: '#FF8A96',
  warning: '#FFD36B',
  warningText: '#2A1E00',
  done: '#4ADE94',
  muscle: { 3: '#8EE8FF', 2: '#2F9DCB', 1: '#2B5A72' },
};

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

export const LABEL_COLOR: Record<ScoreLabel, string> = {
  excellent: '#1E9E5A',
  good: '#7CB342',
  poor: '#F09A36',
  bad: '#DF4B45',
};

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

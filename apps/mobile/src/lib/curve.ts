import type { CurveMeasure, CurvePeriod } from '@mizan/core';
import * as SecureStore from 'expo-secure-store';

/** The curve I looked at last, on any exercise. */
export interface CurveChoice {
  measure: CurveMeasure;
  period: CurvePeriod;
}

const KEY = 'mizan.curve';

export function loadCurve(): Partial<CurveChoice> {
  try {
    return JSON.parse(SecureStore.getItem(KEY) ?? '{}') as Partial<CurveChoice>;
  } catch {
    return {};
  }
}

export function saveCurve(choice: CurveChoice): void {
  // Only a preference: losing it changes nothing.
  void SecureStore.setItemAsync(KEY, JSON.stringify(choice)).catch(() => undefined);
}

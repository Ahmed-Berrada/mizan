import type { CurveChoice } from './curve';

const KEY = 'mizan.curve';

export function loadCurve(): Partial<CurveChoice> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CurveChoice>;
  } catch {
    return {};
  }
}

export function saveCurve(choice: CurveChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(choice));
  } catch {
    // Only a preference: losing it changes nothing.
  }
}

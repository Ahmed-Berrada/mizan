import type { MizanEvent } from './events';
import { latestProfile, waistSeries, weighIns } from './weight';

export interface Measures {
  heightCm: number | null;
  weightKg: number | null;
  waistCm: number | null;
}

/**
 * My measures as they were on a day, from what was known by then. The waist is taken less often: the last
 * one counts, brought to the weight of the day at equal shape. Weigh-ins that look like a mistake are skipped.
 */
export function measuresOn(events: MizanEvent[], date: string): Measures {
  const weights = weighIns(events).filter((w) => !w.outlier);
  const kgOn = (day: string) => weights.findLast((w) => w.date <= day)?.kg ?? null;
  const waist = waistSeries(events).findLast((w) => w.date <= date);
  const weightKg = kgOn(date);
  const then = waist ? kgOn(waist.date) : null;
  return {
    heightCm: latestProfile(events)?.heightCm ?? null,
    weightKg,
    waistCm: waist ? waist.cm * (weightKg && then ? Math.sqrt(weightKg / then) : 1) : null,
  };
}

/**
 * How wide my body is drawn next to the reference one, 1 for a body mass index of 25. At equal height,
 * width follows the square root of the weight. An estimate: a scale cannot tell muscle from fat.
 */
export function widthFor({ heightCm, weightKg }: Measures): number {
  if (!heightCm || !weightKg) return 1;
  const width = Math.sqrt(weightKg / (heightCm / 100) ** 2 / 25);
  return Math.round(Math.min(Math.max(width, 0.84), 1.2) * 1000) / 1000;
}

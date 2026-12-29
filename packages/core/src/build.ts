import type { MizanEvent } from './events';
import { t } from './i18n';
import { latestProfile, waistSeries, weighIns } from './weight';

/** Which drawn body is closest to mine. Pure. An estimate: a scale cannot tell muscle from fat. */

interface Drawn {
  id: BuildId;
  bmi: number;
  /** Waist divided by height, measured on the drawn body. */
  waist: number;
}
export type BuildId = `lean${0 | 1 | 2 | 3 | 4 | 5 | 6}` | `soft${0 | 1 | 2 | 3}`;

/** Same list as figures/builds.py. Lean: what is gained is mostly muscle. Soft: mostly fat, around the belly. */
const LEAN: readonly Drawn[] = [
  { id: 'lean0', bmi: 18, waist: 0.396 },
  { id: 'lean1', bmi: 20, waist: 0.418 },
  { id: 'lean2', bmi: 22, waist: 0.439 },
  { id: 'lean3', bmi: 24, waist: 0.459 },
  { id: 'lean4', bmi: 26.5, waist: 0.484 },
  { id: 'lean5', bmi: 29, waist: 0.508 },
  { id: 'lean6', bmi: 32, waist: 0.535 },
];
const SOFT: readonly Drawn[] = [
  { id: 'soft0', bmi: 22, waist: 0.479 },
  { id: 'soft1', bmi: 25, waist: 0.534 },
  { id: 'soft2', bmi: 28.5, waist: 0.588 },
  { id: 'soft3', bmi: 32, waist: 0.639 },
];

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

export interface Build {
  id: BuildId;
  /** How much wider than drawn he is shown, so that he also changes between two drawings. */
  stretch: number;
  /** false: height or weight is missing, he is an average man. */
  mine: boolean;
}

const nearest = (list: readonly Drawn[], bmi: number): Drawn => list.reduce((best, d) => (Math.abs(d.bmi - bmi) < Math.abs(best.bmi - bmi) ? d : best));

/** Waist over height on the drawn bodies of one row, at any body mass index. */
function waistAt(list: readonly Drawn[], bmi: number): number {
  const i = Math.min(Math.max(list.findIndex((d) => d.bmi >= bmi), 1), list.length - 1);
  const [a, b] = [list[i - 1], list[i]] as [Drawn, Drawn];
  return a.waist + ((b.waist - a.waist) * (bmi - a.bmi)) / (b.bmi - a.bmi);
}

export function buildFor({ heightCm, weightKg, waistCm }: Measures): Build {
  if (!heightCm || !weightKg) return { id: 'lean2', stretch: 1, mine: false };
  const bmi = Math.min(Math.max(weightKg / (heightCm / 100) ** 2, 17), 34);
  // Without a waist, the best guess for someone who trains is that the weight is mostly muscle.
  const middle = Math.min(Math.max(bmi, 22), 32);
  const soft = waistCm !== null && bmi >= 21 && waistCm / heightCm > (waistAt(LEAN, middle) + waistAt(SOFT, middle)) / 2;
  const drawn = nearest(soft ? SOFT : LEAN, bmi);
  // At equal height, width and depth both follow the square root of the weight.
  return { id: drawn.id, stretch: Math.round(Math.sqrt(bmi / drawn.bmi) * 1000) / 1000, mine: true };
}

/** In words, for a screen reader. */
export function buildWords({ id, mine }: Build): string {
  if (!mine) return t('average build');
  if (id.startsWith('soft')) return t('softer build, with a belly');
  const step = Number(id.slice(4));
  return step <= 1 ? t('slim build') : step <= 3 ? t('athletic build') : t('muscular build');
}

import type { Entry } from '@mizan/core';

import { Body } from './ui';
import { isSuspect } from '@/lib/food';
import { t } from '@/lib/i18n';
import { useRealFood } from '@/lib/useRealFood';

/** The calories of a journal entry or an ingredient. One kept at 0 by mistake says "unknown" until it is repaired. */
export function EntryKcal({ entry, style }: { entry: Pick<Entry, 'grams' | 'food'>; style?: object }) {
  return isSuspect(entry.food) ? <Checked entry={entry} style={style} /> : <Kcal entry={entry} style={style} />;
}

const Kcal = ({ entry, style }: { entry: Pick<Entry, 'grams' | 'food'>; style?: object }) => <Body style={style}>{Math.round((entry.food.per100g.kcal * entry.grams) / 100)} kcal</Body>;

function Checked({ entry, style }: { entry: Pick<Entry, 'grams' | 'food'>; style?: object }) {
  const real = useRealFood(entry.food);
  // What counts in the day is still the zero: the real value isn't shown as if it did.
  return real?.state === 'zero' ? <Kcal entry={entry} style={style} /> : <Body muted style={style}>{real ? t('calories unknown') : t('0 kcal, not checked')}</Body>;
}

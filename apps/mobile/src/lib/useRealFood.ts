import { foodKey, type LoggedFood } from '@mizan/core';
import { queryOptions, useQuery } from '@tanstack/react-query';

import type { Api } from './api';
import { useApi } from './connection';
import { isSuspect } from './food';
import { num, t } from './i18n';
import { realFood, type RealFood } from './match';

const realFoodQuery = (api: Api, food: LoggedFood) =>
  queryOptions({ queryKey: ['real-food', foodKey(food)], staleTime: 60 * 60_000, retry: false, queryFn: () => realFood(api, food) });

/** What a food kept at 0 kcal really holds; null while nobody has answered, and for every other food. */
export function useRealFood(food: LoggedFood): RealFood | null {
  const api = useApi();
  const { data } = useQuery({ ...realFoodQuery(api, food), enabled: isSuspect(food) });
  return isSuspect(food) ? (data ?? null) : null;
}

/** Its calories in words: a zero is only shown as such once it is known to be one. */
export function kcalText(food: LoggedFood, grams: number, real: RealFood | null, guessed = false): string {
  const kcal = (f: LoggedFood, about: boolean) => `${about ? '≈ ' : ''}${num(Math.round((f.per100g.kcal * grams) / 100))} kcal`;
  if (!isSuspect(food) || real?.state === 'zero') return kcal(food, guessed);
  if (real?.state === 'known') return kcal(real.food, real.guessed);
  return real ? t('calories unknown') : t('0 kcal, not checked');
}

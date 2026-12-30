import { foodKey, isZeroDish, type LoggedFood, type MizanEvent } from '@mizan/core';
import { queryOptions, useQuery } from '@tanstack/react-query';

import type { Api } from './api';
import { useApi } from './connection';
import { isSuspect, isUnsure } from './food';
import { num, t } from './i18n';
import { eventsOfType } from './localdb';
import { realDish, realFood, type RealFood } from './match';

const realFoodQuery = (api: Api, food: LoggedFood) =>
  queryOptions({ queryKey: ['real-food', foodKey(food)], staleTime: 60 * 60_000, retry: false, queryFn: () => realFood(api, food) });

/** A dish at 0 kcal: only my recipes, on the phone, say whether its ingredients were all empty. */
const recipesQuery = queryOptions({ queryKey: ['events', 'recipe'], networkMode: 'always', queryFn: async () => (await eventsOfType(['recipe'], undefined, 50_000)) as unknown as MizanEvent[] });

/** What a food kept at 0 kcal really holds; null while nobody has answered, and for every other food. */
export function useRealFood(food: LoggedFood): RealFood | null {
  const api = useApi();
  const { data } = useQuery({ ...realFoodQuery(api, food), enabled: isSuspect(food) });
  const { data: recipes } = useQuery({ ...recipesQuery, enabled: isZeroDish(food) });
  const { data: dish } = useQuery({ queryKey: ['events', 'recipe', 'real-dish', foodKey(food)], networkMode: 'always', retry: false, enabled: isZeroDish(food) && recipes !== undefined, queryFn: () => realDish(api, food, recipes ?? []) });
  if (isZeroDish(food)) return dish ?? null;
  return isSuspect(food) ? (data ?? null) : null;
}

/** Its calories in words: a zero is only shown as such once it is known to be one. */
export function kcalText(food: LoggedFood, grams: number, real: RealFood | null, guessed = false): string {
  const kcal = (f: LoggedFood, about: boolean) => `${about ? '≈ ' : ''}${num(Math.round((f.per100g.kcal * grams) / 100))} kcal`;
  if (!isUnsure(food) || real?.state === 'zero') return kcal(food, guessed);
  if (real?.state === 'known') return kcal(real.food, real.guessed);
  return real ? t('calories unknown') : t('0 kcal, not checked');
}

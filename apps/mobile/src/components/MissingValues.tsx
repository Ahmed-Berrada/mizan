import { buildDays, type Entry, type LoggedFood, type MizanEvent } from '@mizan/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { Body, Button, Card } from './ui';
import { useApi } from '@/lib/connection';
import { isSuspect } from '@/lib/food';
import { t, tn } from '@/lib/i18n';
import { fetchFood } from '@/lib/match';
import { notify } from '@/lib/notify';
import { recordAll } from '@/lib/record';

const MAX_CODES = 30;

/** Foods logged at 0 kcal because their label was empty: offers the real values, once they are known. */
export function MissingValues({ events }: { events: MizanEvent[] }) {
  const suspects = useMemo<Entry[]>(() => [...buildDays(events).values()].flatMap((d) => d.entries).filter((e) => isSuspect(e.food)), [events]);
  return suspects.length ? <Offer suspects={suspects} /> : null;
}

function Offer({ suspects }: { suspects: Entry[] }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const codes = useMemo(() => [...new Set(suspects.flatMap((e) => e.food.code ?? []))].sort().slice(0, MAX_CODES), [suspects]);
  const { data: found } = useQuery({
    queryKey: ['missing-values', codes],
    enabled: codes.length > 0,
    staleTime: 60 * 60_000,
    queryFn: async () => {
      const foods = new Map<string, LoggedFood>();
      for (const code of codes) {
        const food = (await fetchFood(api, code))?.food;
        if (food && !isSuspect(food)) foods.set(code, food);
      }
      return foods;
    },
  });
  const fixes = suspects.flatMap((e) => {
    const food = found?.get(e.food.code ?? '');
    return food ? [{ type: 'food_entry' as const, payload: { entryId: e.entryId, date: e.date, meal: e.meal, grams: e.grams, food } }] : [];
  });
  if (!fixes.length) return null;
  return (
    <Card>
      <Body>{tn(fixes.length, '{n} food in your journal was counted as 0 kcal because its label was empty.', '{n} foods in your journal were counted as 0 kcal because their label was empty.')}</Body>
      <Button
        label={t('Put the real values')}
        onPress={async () => {
          await recordAll(fixes);
          await queryClient.invalidateQueries({ queryKey: ['events'] });
          notify(t('Values corrected'));
        }}
      />
    </Card>
  );
}

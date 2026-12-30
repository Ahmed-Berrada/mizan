import { dishesIn, foodKey, repairZeros, zerosToCheck, type LoggedFood, type MizanEvent } from '@mizan/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { View } from 'react-native';

import { Tap } from './Tap';
import { Body, Button, Card, Row } from './ui';
import { useApi } from '@/lib/connection';
import { num, t, tn } from '@/lib/i18n';
import { getSetting, setSetting } from '@/lib/localdb';
import { realFood, type RealFood } from '@/lib/match';
import { foodName } from '@/lib/names';
import { notify } from '@/lib/notify';
import { recordAll } from '@/lib/record';
import { radius, space, usePalette } from '@/lib/theme';

const MAX_FOODS = 30;
/** Foods I said to leave at 0, on this phone. */
const LEFT_KEY = 'zero-kcal-left';

type Known = Extract<RealFood, { state: 'known' }> & { was: LoggedFood };

/** Foods kept at 0 kcal by mistake, in the journal, the favourites or the recipes: offers the real values. Nothing changes without a tap. */
export function MissingValues({ events }: { events: MizanEvent[] }) {
  const suspects = useMemo(() => zerosToCheck(events), [events]);
  return suspects.length ? <Offer events={events} suspects={suspects} /> : null;
}

function Offer({ events, suspects }: { events: MizanEvent[]; suspects: LoggedFood[] }) {
  const api = useApi();
  const p = usePalette();
  const queryClient = useQueryClient();
  const { data: left } = useQuery({
    queryKey: [LEFT_KEY],
    networkMode: 'always',
    queryFn: async () => JSON.parse((await getSetting(LEFT_KEY)) ?? '[]') as string[],
  });
  const asked = useMemo(() => (left ? suspects.filter((f) => !left.includes(foodKey(f))).slice(0, MAX_FOODS) : []), [suspects, left]);
  const { data: found = [] } = useQuery({
    queryKey: ['missing-values', asked.map(foodKey)],
    enabled: asked.length > 0,
    staleTime: 60 * 60_000,
    queryFn: async () => {
      const known: Known[] = [];
      for (const was of asked) {
        const real = await realFood(api, was);
        if (real.state === 'known') known.push({ ...real, was });
      }
      return known;
    },
  });
  if (!found.length) return null;
  const repairs = repairZeros(events, new Map(found.map(({ was, food }) => [foodKey(was), food])));
  const dishes = dishesIn(repairs);
  const leave = async (food: LoggedFood) => {
    await setSetting(LEFT_KEY, JSON.stringify([...new Set([...(left ?? []), foodKey(food)])]));
    await queryClient.invalidateQueries({ queryKey: [LEFT_KEY] });
  };
  return (
    <Card>
      <Body>{tn(found.length, '{n} food was counted as 0 kcal because its label was empty.', '{n} foods were counted as 0 kcal because their label was empty.')}</Body>
      <View>
        {found.map(({ was, food, guessed, from }) => {
          const name = foodName(was.name);
          return (
            <Row key={foodKey(was)} style={{ minHeight: 48, borderTopWidth: 1, borderTopColor: p.border }}>
              <View style={{ flex: 1, paddingVertical: space.sm }}>
                <Body numberOfLines={1}>{name}</Body>
                <Body muted numberOfLines={2} style={{ fontSize: 14 }}>
                  {[
                    `${guessed ? '≈ ' : ''}${t('{kcal} kcal/100 g', { kcal: num(Math.round(food.per100g.kcal)) })}`,
                    from ? t('like {name}', { name: [from.name, from.brand].filter(Boolean).join(', ') }) : null,
                  ].filter(Boolean).join(' · ')}
                </Body>
              </View>
              <Tap accessibilityLabel={t('Leave {name} as it is', { name })} onPress={() => leave(was)} style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: p.line, borderRadius: radius.sm }}>
                <Body muted>✕</Body>
              </Tap>
            </Row>
          );
        })}
      </View>
      {dishes > 0 && <Body muted>{tn(dishes, 'Also corrects {n} dish logged from my recipes.', 'Also corrects {n} dishes logged from my recipes.')}</Body>}
      <Button
        kind="secondary"
        label={t('Put the real values')}
        onPress={async () => {
          await recordAll(repairs);
          await queryClient.invalidateQueries({ queryKey: ['events'] });
          notify(t('Values corrected'));
        }}
      />
    </Card>
  );
}

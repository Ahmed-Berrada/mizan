import { currentFavourites, entryTotals, foodKey, learnedPortions, localDate, mealForTime, MEALS, type Meal } from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';

import { Paired } from '@/components/Paired';
import { Body, Button, Card, Field, Row, Screen, Title } from '@/components/ui';
import { defaultGrams, toLoggedFood } from '@/lib/food';
import { useEvents, useRecord } from '@/lib/useEvents';
import { useProduct } from '@/lib/useProduct';
import { usePalette } from '@/lib/theme';

import { MEAL_NAME } from '../(tabs)/journal';

export function MealPicker({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  const p = usePalette();
  return (
    <Row style={{ flexWrap: 'wrap', gap: 8 }}>
      {MEALS.map((m) => (
        <Pressable
          key={m}
          onPress={() => onChange(m)}
          style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: m === value ? p.accent : p.border, backgroundColor: m === value ? p.accent : 'transparent' }}
        >
          <Text style={{ color: m === value ? p.accentText : p.text, fontWeight: '600' }}>{MEAL_NAME[m]}</Text>
        </Pressable>
      ))}
    </Row>
  );
}

/** Log a product: amount + meal. Reached from the product page, search or recent foods. */
export default function GuardedLogProduct() {
  return (
    <Paired>
      <LogProduct />
    </Paired>
  );
}

function LogProduct() {
  const params = useLocalSearchParams<{ code: string; meal?: Meal; date?: string }>();
  const { data, isLoading } = useProduct(params.code);
  const save = useRecord();
  const [typed, setGrams] = useState<string | null>(null);
  const [meal, setMeal] = useState<Meal>(params.meal ?? mealForTime(new Date()));
  const food = useMemo(() => (data?.data ? toLoggedFood(data.data) : null), [data]);
  const { data: logEvents = [] } = useEvents(['food_entry', 'food_entry_delete', 'favourite']);
  const learned = useMemo(() => learnedPortions(logEvents).get(params.code), [logEvents, params.code]);
  const starred = useMemo(
    () => (food ? currentFavourites(logEvents).some((f) => foodKey(f.food) === foodKey(food)) : false),
    [logEvents, food],
  );


  if (isLoading) return <Screen><ActivityIndicator /></Screen>;
  if (!food) {
    return (
      <Screen>
        <Body>This product has no usable energy value, so it can’t be logged. Use quick add instead.</Body>
      </Screen>
    );
  }

  // My usual amount first, then the product's serving, then 100 g.
  const grams = typed ?? String(learned ?? defaultGrams(data?.data?.product.servingG ?? null));
  const amount = Number(grams.replace(',', '.'));
  const valid = amount > 0 && amount <= 5000;
  const totals = valid ? entryTotals({ grams: amount, food }) : null;

  const log = async () => {
    await save({
      type: 'food_entry',
      payload: { entryId: randomUUID(), date: params.date ?? localDate(new Date()), meal, grams: amount, food },
    });
    router.dismissTo('/journal');
  };

  return (
    <Screen>
      <Title>{food.name}</Title>
      {food.brand ? <Body muted>{food.brand}</Body> : null}
      <Card>
        <Field label="Amount (g or ml)" value={grams} onChangeText={setGrams} keyboardType="decimal-pad" autoFocus />
        <MealPicker value={meal} onChange={setMeal} />
        {totals ? (
          <Body muted>
            {totals.kcal} kcal · P {totals.protein} g · C {totals.carbs} g · F {totals.fat} g
          </Body>
        ) : null}
        <Button label="Add to journal" onPress={log} disabled={!valid} />
        <Button
          kind="secondary"
          label={starred ? '★ In favourites (remove)' : '☆ Add to favourites'}
          disabled={!valid}
          onPress={() => void save({ type: 'favourite', payload: { food, grams: amount, on: !starred } })}
        />
      </Card>
    </Screen>
  );
}

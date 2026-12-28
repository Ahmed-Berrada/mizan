import { currentFavourites, entryTotals, foodKey, learnedPortions, localDate, mealForTime, MEALS, type Meal } from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { Paired } from '@/components/Paired';
import { Chips } from '@/components/Chips';
import { NumberField } from '@/components/NumberField';
import { Body, Button, Card, Screen, Title } from '@/components/ui';
import { defaultGrams, toLoggedFood } from '@/lib/food';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { useEvents, useRecord } from '@/lib/useEvents';
import { useProduct } from '@/lib/useProduct';

import { MEAL_NAME } from '../(tabs)/journal';

export function MealPicker({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  return <Chips options={MEALS.map((m) => ({ value: m, label: MEAL_NAME[m] }))} value={value} onChange={onChange} />;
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
  const { data, error, refetch } = useProduct(params.code);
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


  const elsewhere = (
    <>
      <Button label="Search" kind="secondary" onPress={() => router.push('/search')} />
      <Button label="Quick add" kind="secondary" onPress={() => router.push({ pathname: '/add', params: { meal, date: params.date ?? localDate(new Date()) } })} />
    </>
  );

  if (error) {
    return (
      <Screen>
        <Body>
          {error.locked
            ? 'The server is locked after a restart.'
            : error.offline
              ? 'Can’t reach the server, and this product isn’t saved on the phone.'
              : 'The server couldn’t load this product.'}
        </Body>
        {error.locked ? <Button label="Unlock" onPress={() => router.push('/unlock')} /> : null}
        <Button label="Retry" onPress={() => refetch()} />
        {elsewhere}
      </Screen>
    );
  }
  if (!data) return <Screen><ActivityIndicator accessibilityLabel="Loading" /></Screen>;
  if (!food) {
    return (
      <Screen>
        <Body>
          {data.data
            ? 'This product has no usable energy value, so it can’t be logged. Use quick add instead.'
            : `Barcode ${params.code} isn’t in the database yet.`}
        </Body>
        {elsewhere}
      </Screen>
    );
  }

  // My usual amount first, then the product's serving, then 100 g.
  const grams = typed ?? String(learned ?? defaultGrams(data?.data?.product.servingG ?? null));
  const amount = checkNumber(grams, LIMITS.grams).value;
  const totals = amount !== null ? entryTotals({ grams: amount, food }) : null;

  const log = async () => {
    if (amount === null) return;
    await save({
      type: 'food_entry',
      payload: { entryId: randomUUID(), date: params.date ?? localDate(new Date()), meal, grams: amount, food },
    });
    notify('Saved');
    router.dismissTo('/journal');
  };

  return (
    <Screen>
      <Title>{food.name}</Title>
      {food.brand ? <Body muted>{food.brand}</Body> : null}
      <Card>
        <NumberField label="Amount (g or ml)" rules={LIMITS.grams} value={grams} onChangeText={setGrams} autoFocus />
        <MealPicker value={meal} onChange={setMeal} />
        {totals ? (
          <Body muted>
            {totals.kcal} kcal · P {totals.protein} g · C {totals.carbs} g · F {totals.fat} g
          </Body>
        ) : null}
        <Button label="Add to journal" onPress={log} disabled={amount === null} />
        <Button
          kind="secondary"
          label={starred ? '★ In favourites (remove)' : '☆ Add to favourites'}
          disabled={amount === null}
          onPress={async () => {
            if (amount !== null) await save({ type: 'favourite', payload: { food, grams: amount, on: !starred } });
          }}
        />
      </Card>
    </Screen>
  );
}

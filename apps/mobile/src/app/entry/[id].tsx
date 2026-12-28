import { buildDays, entryTotals, type Entry, type Meal } from '@mizan/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { CopyEntry } from '@/components/CopyEntry';
import { NumberField } from '@/components/NumberField';
import { Body, Button, Card, Screen, Title } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';

import { MealPicker } from '../log/[code]';

/** Edit or delete a journal entry. Edits are new events with the same entryId. */
export default function EditEntry() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: events = [], isPending } = useEvents(LOG_TYPES);
  const save = useRecord();
  const entry = useMemo(() => {
    for (const day of buildDays(events).values()) {
      const found = day.entries.find((e) => e.entryId === id);
      if (found) return found;
    }
    return null;
  }, [events, id]);
  if (isPending) return <Screen><ActivityIndicator accessibilityLabel="Loading" /></Screen>;
  if (!entry) {
    return (
      <Screen>
        <Body muted>Entry not found.</Body>
        <Button label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    );
  }
  return <EntryForm key={`${entry.entryId}:${entry.loggedAt}`} entry={entry} save={save} />;
}

function EntryForm({ entry, save }: { entry: Entry; save: ReturnType<typeof useRecord> }) {
  const [grams, setGrams] = useState(String(entry.grams));
  const [meal, setMeal] = useState<Meal>(entry.meal);

  const amount = checkNumber(grams, LIMITS.grams).value;
  const totals = amount !== null ? entryTotals({ grams: amount, food: entry.food }) : null;

  return (
    <Screen>
      <Title>{entry.food.name}</Title>
      <Card>
        <NumberField label="Amount (g or ml)" rules={LIMITS.grams} value={grams} onChangeText={setGrams} />
        <MealPicker value={meal} onChange={setMeal} />
        {totals ? <Body muted>{totals.kcal} kcal · P {totals.protein} g · C {totals.carbs} g · F {totals.fat} g</Body> : null}
        <Button
          label="Save"
          disabled={amount === null}
          onPress={async () => {
            if (amount === null) return;
            await save({ type: 'food_entry', payload: { entryId: entry.entryId, date: entry.date, meal, grams: amount, food: entry.food } });
            notify('Saved');
            router.back();
          }}
        />
        <Button
          label="Delete"
          kind="danger"
          onPress={async () => {
            if (!(await confirm('Delete entry?', `“${entry.food.name}” will be removed from your journal.`, 'Delete'))) return;
            await save({ type: 'food_entry_delete', payload: { entryId: entry.entryId } });
            router.back();
          }}
        />
      </Card>
      <CopyEntry entry={entry} grams={amount} meal={meal} />
    </Screen>
  );
}

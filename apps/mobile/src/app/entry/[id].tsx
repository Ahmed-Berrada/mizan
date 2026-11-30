import { buildDays, entryTotals, type Entry, type Meal } from '@mizan/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { Body, Button, Card, Field, Screen, Title } from '@/components/ui';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';

import { MealPicker } from '../log/[code]';

/** Edit or delete a journal entry. Edits are new events with the same entryId. */
export default function EditEntry() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: events = [] } = useEvents(LOG_TYPES);
  const save = useRecord();
  const entry = useMemo(() => {
    for (const day of buildDays(events).values()) {
      const found = day.entries.find((e) => e.entryId === id);
      if (found) return found;
    }
    return null;
  }, [events, id]);
  if (!entry) return <Screen><Body muted>Entry not found.</Body></Screen>;
  return <EntryForm key={`${entry.entryId}:${entry.loggedAt}`} entry={entry} save={save} />;
}

function EntryForm({ entry, save }: { entry: Entry; save: ReturnType<typeof useRecord> }) {
  const [grams, setGrams] = useState(String(entry.grams));
  const [meal, setMeal] = useState<Meal>(entry.meal);

  const amount = Number(grams.replace(',', '.'));
  const valid = amount > 0 && amount <= 5000;
  const totals = valid ? entryTotals({ grams: amount, food: entry.food }) : null;

  return (
    <Screen>
      <Title>{entry.food.name}</Title>
      <Card>
        <Field label="Amount (g or ml)" value={grams} onChangeText={setGrams} keyboardType="decimal-pad" />
        <MealPicker value={meal} onChange={setMeal} />
        {totals ? <Body muted>{totals.kcal} kcal · P {totals.protein} g · C {totals.carbs} g · F {totals.fat} g</Body> : null}
        <Button
          label="Save"
          disabled={!valid}
          onPress={async () => {
            await save({ type: 'food_entry', payload: { entryId: entry.entryId, date: entry.date, meal, grams: amount, food: entry.food } });
            router.back();
          }}
        />
        <Button
          label="Delete"
          kind="danger"
          onPress={async () => {
            await save({ type: 'food_entry_delete', payload: { entryId: entry.entryId } });
            router.back();
          }}
        />
      </Card>
    </Screen>
  );
}

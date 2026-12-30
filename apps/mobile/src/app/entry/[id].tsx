import { buildDays, entryTotals, type Entry, type Meal } from '@mizan/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { CopyEntry } from '@/components/CopyEntry';
import { EntryKcal } from '@/components/EntryKcal';
import { NumberField } from '@/components/NumberField';
import { Body, Button, Screen, Spinner, Title } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { isSuspect } from '@/lib/food';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { num, t } from '@/lib/i18n';
import { foodName } from '@/lib/names';

import { MealPicker } from '../log/[code]';
import { space } from '@/lib/theme';

const AMOUNT = { fontSize: 32, fontWeight: '700' } as const;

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
  if (isPending) return <Screen><Spinner label={t('Loading')} /></Screen>;
  if (!entry) {
    return (
      <Screen>
        <Body muted>{t('Entry not found.')}</Body>
        <Button label={t('Back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    );
  }
  return <EntryForm key={`${entry.entryId}:${entry.loggedAt}`} entry={entry} save={save} />;
}

function EntryForm({ entry, save }: { entry: Entry; save: ReturnType<typeof useRecord> }) {
  const [grams, setGrams] = useState(num(entry.grams));
  const [meal, setMeal] = useState<Meal>(entry.meal);

  const amount = checkNumber(grams, LIMITS.grams).value;
  const totals = amount !== null ? entryTotals({ grams: amount, food: entry.food }) : null;

  return (
    <Screen>
      <Title>{foodName(entry.food.name)}</Title>
      <View style={{ gap: space.md }}>
        <NumberField label={t('Amount (g or ml)')} rules={LIMITS.grams} value={grams} onChangeText={setGrams} style={AMOUNT} />
        <MealPicker value={meal} onChange={setMeal} />
        {isSuspect(entry.food) && amount !== null ? <EntryKcal entry={{ grams: amount, food: entry.food }} /> : totals ? <Body muted>{t('{kcal} kcal · P {protein} g · C {carbs} g · F {fat} g', { kcal: totals.kcal, protein: num(totals.protein), carbs: num(totals.carbs), fat: num(totals.fat) })}</Body> : null}
        <Button
          label={t('Save')}
          disabled={amount === null}
          onPress={async () => {
            if (amount === null) return;
            await save({ type: 'food_entry', payload: { entryId: entry.entryId, date: entry.date, meal, grams: amount, food: entry.food } });
            notify(t('Saved'));
            router.back();
          }}
        />
        <Button
          label={t('Delete')}
          kind="danger"
          onPress={async () => {
            if (!(await confirm(t('Delete entry?'), t('“{name}” will be removed from your journal.', { name: foodName(entry.food.name) }), t('Delete')))) return;
            await save({ type: 'food_entry_delete', payload: { entryId: entry.entryId } });
            router.back();
          }}
        />
      </View>
      <CopyEntry entry={entry} grams={amount} meal={meal} />
    </Screen>
  );
}

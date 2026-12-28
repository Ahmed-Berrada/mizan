import {
  currentRoutines,
  moveExercise,
  normalizePlan,
  pairableWith,
  pairExercise,
  removeExercise,
  splitSuperset,
  type Routine,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Chip } from '@/components/Chips';
import { ExercisePicker } from '@/components/ExercisePicker';
import { NumberField } from '@/components/NumberField';
import { TextAction } from '@/components/TextAction';
import { Body, Button, Card, Field, Row, Screen } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents, useRecord } from '@/lib/useEvents';
import { t } from '@/lib/i18n';
import { nameOfExercise, routineName } from '@/lib/names';

export default function RoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: events = [], isPending } = useEvents(TRAINING_TYPES);
  const existing = useMemo(() => currentRoutines(events).find((r) => r.routineId === id) ?? null, [events, id]);
  if (isPending && id !== 'new') return <Screen><ActivityIndicator accessibilityLabel={t('Loading')} /></Screen>;
  return <RoutineForm key={existing ? JSON.stringify(existing) : id} existing={existing} />;
}

function RoutineForm({ existing }: { existing: Routine | null }) {
  const save = useRecord();
  const [name, setName] = useState(existing ? routineName(existing.name) : '');
  // Numbers stay as typed until saving, so a field can be emptied and retyped.
  const [items, setItems] = useState(() =>
    (existing?.exercises ?? []).map((x) => ({
      exerciseId: x.exerciseId,
      sets: String(x.sets),
      repMin: String(x.repMin),
      repMax: String(x.repMax),
      rest: x.restSeconds === undefined ? '' : String(x.restSeconds),
      superset: x.superset,
      dropSet: x.dropSet,
    })),
  );
  const [picking, setPicking] = useState(false);

  const update = (i: number, field: 'sets' | 'repMin' | 'repMax' | 'rest', value: string) =>
    setItems(items.map((x, j) => (j === i ? { ...x, [field]: value } : x)));

  const exercises = normalizePlan(items).flatMap((x) => {
    const sets = checkNumber(x.sets, LIMITS.routineSets).value;
    const repMin = checkNumber(x.repMin, LIMITS.routineReps).value;
    const repMax = checkNumber(x.repMax, LIMITS.routineReps).value;
    const rest = checkNumber(x.rest, LIMITS.restSeconds);
    if (sets === null || repMin === null || repMax === null || rest.error !== null) return [];
    const more = { ...(x.superset ? { superset: true } : {}), ...(x.dropSet ? { dropSet: true } : {}), ...(rest.value === null ? {} : { restSeconds: rest.value }) };
    return [{ exerciseId: x.exerciseId, sets, repMin, repMax, ...more }];
  });
  const missing = !name.trim()
    ? t('Give the routine a name.')
    : items.length === 0
      ? t('Add at least one exercise.')
      : exercises.length !== items.length
        ? t('Fix the fields shown in red.')
        : exercises.some((x) => x.repMin > x.repMax)
          ? t('Reps min can’t be higher than reps max.')
          : null;

  return (
    <Screen>
      <Field label={t('Routine name')} maxLength={100} value={name} onChangeText={setName} placeholder={t('Upper A, Legs, Full body…')} />
      {items.map((x, i) => {
        const name = nameOfExercise(x.exerciseId);
        const side = pairableWith(items, i);
        const above = Boolean(items[i - 1]?.superset);
        return (
          <Card key={x.exerciseId}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Body style={{ flex: 1, fontWeight: '600' }}>{name}</Body>
              <TextAction label={t('Remove {name}', { name })} text={t('Remove')} onPress={() => setItems(removeExercise(items, i))} />
            </Row>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <NumberField label={t('Sets')} rules={LIMITS.routineSets} value={x.sets} onChangeText={(v) => update(i, 'sets', v)} />
              </View>
              <View style={{ flex: 1 }}>
                <NumberField label={t('Reps min')} rules={LIMITS.routineReps} value={x.repMin} onChangeText={(v) => update(i, 'repMin', v)} />
              </View>
              <View style={{ flex: 1 }}>
                <NumberField label={t('Reps max')} rules={LIMITS.routineReps} value={x.repMax} onChangeText={(v) => update(i, 'repMax', v)} />
              </View>
            </Row>
            <NumberField label={t('Rest in seconds')} rules={LIMITS.restSeconds} value={x.rest} placeholder="120" onChangeText={(v) => update(i, 'rest', v)} />
            <Row style={{ flexWrap: 'wrap', gap: 8 }}>
              <Chip label={t('Drop set last')} selected={Boolean(x.dropSet)} onPress={() => setItems(items.map((y, j) => (j === i ? { ...y, dropSet: !y.dropSet } : y)))} />
              {x.superset ? (
                <Chip label={t('Superset with next')} selected onPress={() => setItems(splitSuperset(items, i))} />
              ) : above ? (
                <Chip label={t('Superset with above')} selected onPress={() => setItems(splitSuperset(items, i))} />
              ) : side ? (
                <Chip label={side === 'next' ? t('Superset with next') : t('Superset with above')} selected={false} onPress={() => setItems(pairExercise(items, i))} />
              ) : null}
            </Row>
            <Row style={{ gap: 20 }}>
              <TextAction label={t('Move {name} up', { name })} text={t('Move up')} disabled={moveExercise(items, i, -1) === items} onPress={() => setItems(moveExercise(items, i, -1))} />
              <TextAction label={t('Move {name} down', { name })} text={t('Move down')} disabled={moveExercise(items, i, 1) === items} onPress={() => setItems(moveExercise(items, i, 1))} />
            </Row>
          </Card>
        );
      })}
      {picking ? (
        <ExercisePicker
          onCancel={() => setPicking(false)}
          onPick={(e) => {
            if (items.some((x) => x.exerciseId === e.id)) notify(t('Already in this routine.'), 'info');
            else setItems([...items, { exerciseId: e.id, sets: '3', repMin: '6', repMax: '10', rest: '', superset: undefined, dropSet: undefined }]);
            setPicking(false);
          }}
        />
      ) : items.length >= 20 ? (
        <Body muted>{t('A routine holds 20 exercises at most.')}</Body>
      ) : (
        <Button label={t('Add exercise')} kind="secondary" onPress={() => setPicking(true)} />
      )}
      {missing ? <Body muted>{missing}</Body> : null}
      <Button
        label={t('Save routine')}
        disabled={missing !== null}
        onPress={async () => {
          await save({ type: 'routine', payload: { routineId: existing?.routineId ?? randomUUID(), name: existing && name.trim() === routineName(existing.name) ? existing.name : name.trim(), exercises } });
          notify(t('Saved'));
          router.back();
        }}
      />
      {existing ? (
        <Button
          label={t('Delete routine')}
          kind="danger"
          onPress={async () => {
            if (!(await confirm(t('Delete routine?'), t('“{name}” will be removed. Past workouts stay.', { name: routineName(existing.name) }), t('Delete')))) return;
            await save({ type: 'routine_delete', payload: { routineId: existing.routineId } });
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}

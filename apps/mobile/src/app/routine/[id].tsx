import { currentRoutines, exerciseById, type Routine } from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { ExercisePicker } from '@/components/ExercisePicker';
import { NumberField } from '@/components/NumberField';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Field, Row, Screen } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents, useRecord } from '@/lib/useEvents';

export default function RoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: events = [], isPending } = useEvents(TRAINING_TYPES);
  const existing = useMemo(() => currentRoutines(events).find((r) => r.routineId === id) ?? null, [events, id]);
  if (isPending && id !== 'new') return <Screen><ActivityIndicator accessibilityLabel="Loading" /></Screen>;
  return <RoutineForm key={existing ? JSON.stringify(existing) : id} existing={existing} />;
}

function RoutineForm({ existing }: { existing: Routine | null }) {
  const save = useRecord();
  const [name, setName] = useState(existing?.name ?? '');
  // Numbers stay as typed until saving, so a field can be emptied and retyped.
  const [items, setItems] = useState(() =>
    (existing?.exercises ?? []).map((x) => ({ exerciseId: x.exerciseId, sets: String(x.sets), repMin: String(x.repMin), repMax: String(x.repMax) })),
  );
  const [picking, setPicking] = useState(false);

  const update = (i: number, field: 'sets' | 'repMin' | 'repMax', value: string) =>
    setItems(items.map((x, j) => (j === i ? { ...x, [field]: value } : x)));

  const exercises = items.flatMap((x) => {
    const sets = checkNumber(x.sets, LIMITS.routineSets).value;
    const repMin = checkNumber(x.repMin, LIMITS.routineReps).value;
    const repMax = checkNumber(x.repMax, LIMITS.routineReps).value;
    return sets !== null && repMin !== null && repMax !== null ? [{ exerciseId: x.exerciseId, sets, repMin, repMax }] : [];
  });
  const missing = !name.trim()
    ? 'Give the routine a name.'
    : items.length === 0
      ? 'Add at least one exercise.'
      : exercises.length !== items.length
        ? 'Fix the fields shown in red.'
        : exercises.some((x) => x.repMin > x.repMax)
          ? 'Reps min can’t be higher than reps max.'
          : null;

  return (
    <Screen>
      <Field label="Routine name" maxLength={100} value={name} onChangeText={setName} placeholder="Upper A, Legs, Full body…" />
      {items.map((x, i) => (
        <Card key={x.exerciseId}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1, fontWeight: '600' }}>{exerciseById(x.exerciseId)?.name ?? x.exerciseId}</Body>
            <Tap accessibilityLabel={`Remove ${exerciseById(x.exerciseId)?.name ?? x.exerciseId}`} onPress={() => setItems(items.filter((_, j) => j !== i))} hitSlop={10}>
              <Body muted>Remove</Body>
            </Tap>
          </Row>
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <NumberField label="Sets" rules={LIMITS.routineSets} value={x.sets} onChangeText={(v) => update(i, 'sets', v)} />
            </View>
            <View style={{ flex: 1 }}>
              <NumberField label="Reps min" rules={LIMITS.routineReps} value={x.repMin} onChangeText={(v) => update(i, 'repMin', v)} />
            </View>
            <View style={{ flex: 1 }}>
              <NumberField label="Reps max" rules={LIMITS.routineReps} value={x.repMax} onChangeText={(v) => update(i, 'repMax', v)} />
            </View>
          </Row>
        </Card>
      ))}
      {picking ? (
        <ExercisePicker
          onCancel={() => setPicking(false)}
          onPick={(e) => {
            if (items.some((x) => x.exerciseId === e.id)) notify('Already in this routine.', 'info');
            else setItems([...items, { exerciseId: e.id, sets: '3', repMin: '6', repMax: '10' }]);
            setPicking(false);
          }}
        />
      ) : items.length >= 20 ? (
        <Body muted>A routine holds 20 exercises at most.</Body>
      ) : (
        <Button label="Add exercise" kind="secondary" onPress={() => setPicking(true)} />
      )}
      {missing ? <Body muted>{missing}</Body> : null}
      <Button
        label="Save routine"
        disabled={missing !== null}
        onPress={async () => {
          await save({ type: 'routine', payload: { routineId: existing?.routineId ?? randomUUID(), name: name.trim(), exercises } });
          notify('Saved');
          router.back();
        }}
      />
      {existing ? (
        <Button
          label="Delete routine"
          kind="danger"
          onPress={async () => {
            if (!(await confirm('Delete routine?', `“${existing.name}” will be removed. Past workouts stay.`, 'Delete'))) return;
            await save({ type: 'routine_delete', payload: { routineId: existing.routineId } });
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}

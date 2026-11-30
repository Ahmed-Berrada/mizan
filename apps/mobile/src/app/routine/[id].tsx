import { currentRoutines, exerciseById, type Routine } from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ExercisePicker } from '@/components/ExercisePicker';
import { Body, Button, Card, Field, Row, Screen } from '@/components/ui';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents, useRecord } from '@/lib/useEvents';

export default function RoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: events = [] } = useEvents(TRAINING_TYPES);
  const existing = useMemo(() => currentRoutines(events).find((r) => r.routineId === id) ?? null, [events, id]);
  return <RoutineForm key={existing ? JSON.stringify(existing) : id} existing={existing} />;
}

function RoutineForm({ existing }: { existing: Routine | null }) {
  const save = useRecord();
  const [name, setName] = useState(existing?.name ?? '');
  const [items, setItems] = useState(existing?.exercises ?? []);
  const [picking, setPicking] = useState(false);

  const update = (i: number, field: 'sets' | 'repMin' | 'repMax', value: string) =>
    setItems(items.map((x, j) => (j === i ? { ...x, [field]: Math.max(1, Math.min(100, Number(value) || 1)) } : x)));

  const valid = name.trim().length > 0 && items.length > 0 && items.every((x) => x.repMin <= x.repMax && x.sets <= 10);

  return (
    <Screen>
      <Field label="Routine name" value={name} onChangeText={setName} placeholder="Upper A, Legs, Full body…" />
      {items.map((x, i) => (
        <Card key={x.exerciseId}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1, fontWeight: '600' }}>{exerciseById(x.exerciseId)?.name ?? x.exerciseId}</Body>
            <Pressable onPress={() => setItems(items.filter((_, j) => j !== i))} hitSlop={10}>
              <Body muted>Remove</Body>
            </Pressable>
          </Row>
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="Sets" value={String(x.sets)} onChangeText={(v) => update(i, 'sets', v)} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Reps min" value={String(x.repMin)} onChangeText={(v) => update(i, 'repMin', v)} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Reps max" value={String(x.repMax)} onChangeText={(v) => update(i, 'repMax', v)} keyboardType="number-pad" />
            </View>
          </Row>
        </Card>
      ))}
      {picking ? (
        <ExercisePicker
          onPick={(e) => {
            if (!items.some((x) => x.exerciseId === e.id)) setItems([...items, { exerciseId: e.id, sets: 3, repMin: 6, repMax: 10 }]);
            setPicking(false);
          }}
        />
      ) : (
        <Button label="Add exercise" kind="secondary" onPress={() => setPicking(true)} />
      )}
      <Button
        label="Save routine"
        disabled={!valid}
        onPress={async () => {
          await save({ type: 'routine', payload: { routineId: existing?.routineId ?? randomUUID(), name: name.trim(), exercises: items } });
          router.back();
        }}
      />
      {existing ? (
        <Button
          label="Delete routine"
          kind="danger"
          onPress={async () => {
            await save({ type: 'routine_delete', payload: { routineId: existing.routineId } });
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}

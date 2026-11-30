import {
  buildWorkouts,
  currentRoutines,
  exerciseById,
  exerciseHistory,
  platesPerSide,
  suggestNext,
  type Workout,
  type WorkoutSet,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ExercisePicker } from '@/components/ExercisePicker';
import { Body, Button, Card, Field, Row, Screen, Section } from '@/components/ui';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents, useRecord } from '@/lib/useEvents';
import { space, usePalette } from '@/lib/theme';

const REST_SECONDS = 120;

function RestTimer({ endsAt, onDone }: { endsAt: number; onDone: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.round((endsAt - now) / 1000));
  useEffect(() => {
    if (left === 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone();
    }
  }, [left, onDone]);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Body>
          Rest {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </Body>
        <Pressable onPress={onDone} hitSlop={10}>
          <Body muted>Skip</Body>
        </Pressable>
      </Row>
    </Card>
  );
}

interface Plan {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
}

function ExerciseBlock({ plan, workout, history, onSet }: { plan: Plan; workout: Workout | null; history: Workout[]; onSet: (set: Omit<WorkoutSet, 'at' | 'workoutId'>) => Promise<void> }) {
  const p = usePalette();
  const exercise = exerciseById(plan.exerciseId);
  const sets = workout?.sets.filter((s) => s.exerciseId === plan.exerciseId) ?? [];
  const past = exerciseHistory(history, plan.exerciseId).filter((s) => s.workoutId !== workout?.workoutId);
  const suggestion = suggestNext(past[0], plan);
  const [weight, setWeight] = useState(suggestion ? String(suggestion.weightKg) : '');
  const [reps, setReps] = useState(suggestion ? String(suggestion.reps) : String(plan.repMin));
  const [rir, setRir] = useState('2');
  const kg = Number(weight.replace(',', '.'));
  const r = Number(reps);
  const plates = exercise?.equipment === 'barbell' && kg >= 20 ? platesPerSide(kg) : null;

  return (
    <Section title={exercise?.name ?? plan.exerciseId}>
      <Card>
        <Pressable onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: plan.exerciseId } })}>
          <Body muted>
            {past[0] ? `Last: ${past[0].sets.map((s) => `${s.weightKg}×${s.reps}`).join(', ')}` : 'First time'} · target {plan.sets}×{plan.repMin}–{plan.repMax}
          </Body>
        </Pressable>
        {suggestion ? <Body style={{ color: p.accent }}>{suggestion.reason}</Body> : null}
        {sets.map((s, i) => (
          <Row key={s.setId} style={{ justifyContent: 'space-between' }}>
            <Body>
              {s.warmup ? 'W' : i + 1 - sets.filter((x, j) => j < i && x.warmup).length}. {s.weightKg} kg × {s.reps}
              {s.rir !== null ? ` @ RIR ${s.rir}` : ''}
            </Body>
          </Row>
        ))}
        <Row style={{ gap: space.sm }}>
          <View style={{ flex: 1.2 }}>
            <Field label="kg" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="reps" value={reps} onChangeText={setReps} keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="RIR" value={rir} onChangeText={setRir} keyboardType="number-pad" />
          </View>
        </Row>
        {plates ? <Body muted>Per side: {plates.plates.length ? plates.plates.join(' + ') : 'empty bar'}{plates.rest ? ` (+${plates.rest} kg unmatched)` : ''}</Body> : null}
        <Row>
          <View style={{ flex: 1 }}>
            <Button
              label="Log set"
              disabled={!(kg >= 0 && kg <= 1000 && Number.isInteger(r) && r > 0)}
              onPress={() => onSet({ setId: randomUUID(), exerciseId: plan.exerciseId, weightKg: kg, reps: r, rir: rir === '' ? null : Math.min(10, Number(rir)), warmup: false })}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Warm-up"
              kind="secondary"
              onPress={() => onSet({ setId: randomUUID(), exerciseId: plan.exerciseId, weightKg: kg || 0, reps: r || 1, rir: null, warmup: true })}
            />
          </View>
        </Row>
      </Card>
    </Section>
  );
}

export default function WorkoutScreen() {
  const { id, routineId } = useLocalSearchParams<{ id: string; routineId?: string }>();
  const { data: events = [] } = useEvents(TRAINING_TYPES);
  const save = useRecord();
  const [picking, setPicking] = useState(false);
  const [extra, setExtra] = useState<Plan[]>([]);
  const [restUntil, setRestUntil] = useState<number | null>(null);

  const { workout, history, routine } = useMemo(() => {
    const all = buildWorkouts(events);
    return {
      workout: all.find((w) => w.workoutId === id) ?? null,
      history: all,
      routine: currentRoutines(events).find((r) => r.routineId === routineId) ?? null,
    };
  }, [events, id, routineId]);

  // Routine plan first, then exercises done without a plan, then ones added now.
  const plans: Plan[] = useMemo(() => {
    const list: Plan[] = [...(routine?.exercises ?? [])];
    for (const s of workout?.sets ?? []) {
      if (!list.some((x) => x.exerciseId === s.exerciseId)) list.push({ exerciseId: s.exerciseId, sets: 3, repMin: 6, repMax: 12 });
    }
    for (const x of extra) if (!list.some((y) => y.exerciseId === x.exerciseId)) list.push(x);
    return list;
  }, [routine, workout, extra]);

  const logSet = async (set: Omit<WorkoutSet, 'at' | 'workoutId'>) => {
    await save({ type: 'workout_set', payload: { ...set, workoutId: id } });
    if (!set.warmup) setRestUntil(Date.now() + REST_SECONDS * 1000);
  };

  const finish = async () => {
    await save({ type: 'workout_finish', payload: { workoutId: id, name: routine?.name ?? 'Workout', routineId: routine?.routineId ?? null } });
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: routine?.name ?? workout?.name ?? 'Workout' }} />
      {restUntil ? <RestTimer endsAt={restUntil} onDone={() => setRestUntil(null)} /> : null}
      {plans.map((plan) => (
        <ExerciseBlock key={plan.exerciseId} plan={plan} workout={workout} history={history} onSet={logSet} />
      ))}
      {picking ? (
        <ExercisePicker
          onPick={(e) => {
            setExtra([...extra, { exerciseId: e.id, sets: 3, repMin: 6, repMax: 12 }]);
            setPicking(false);
          }}
        />
      ) : (
        <Button label="Add exercise" kind="secondary" onPress={() => setPicking(true)} />
      )}
      {workout && !workout.finished ? <Button label="Finish workout" onPress={finish} /> : null}
    </Screen>
  );
}

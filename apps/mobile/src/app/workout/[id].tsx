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
import { View } from 'react-native';

import { ExercisePicker } from '@/components/ExercisePicker';
import { Figure } from '@/components/Figure';
import { NumberField } from '@/components/NumberField';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Row, Screen, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { figureOf } from '@/lib/figures';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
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
        <Tap accessibilityLabel="Skip rest" onPress={onDone} hitSlop={10}>
          <Body muted>Skip</Body>
        </Tap>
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

type SetInput = Omit<WorkoutSet, 'at' | 'workoutId'>;

interface BlockProps {
  plan: Plan;
  workout: Workout | null;
  history: Workout[];
  onSet: (set: SetInput) => Promise<void>;
  /** An existing set saved again with new numbers. */
  onEdit: (set: SetInput) => Promise<void>;
  onDelete: (setId: string) => Promise<void>;
}

function ExerciseBlock({ plan, workout, history, onSet, onEdit, onDelete }: BlockProps) {
  const p = usePalette();
  const exercise = exerciseById(plan.exerciseId);
  const figure = figureOf(plan.exerciseId);
  const sets = workout?.sets.filter((s) => s.exerciseId === plan.exerciseId) ?? [];
  const past = exerciseHistory(history, plan.exerciseId).filter((s) => s.workoutId !== workout?.workoutId);
  const suggestion = suggestNext(past[0], plan);
  const [typed, setTyped] = useState({
    weight: suggestion ? String(suggestion.weightKg) : '',
    reps: suggestion ? String(suggestion.reps) : String(plan.repMin),
    rir: '',
  });
  const [editing, setEditing] = useState<{ set: WorkoutSet; weight: string; reps: string; rir: string } | null>(null);
  const form = editing ?? typed;
  const change = (patch: Partial<typeof typed>) => (editing ? setEditing({ ...editing, ...patch }) : setTyped({ ...typed, ...patch }));

  // With no added load, an empty weight means body weight only.
  const bodyweight = exercise?.equipment === 'body only';
  const kgRules = { ...LIMITS.setKg, optional: bodyweight };
  const kgCheck = checkNumber(form.weight, kgRules);
  const kg = kgCheck.value ?? (bodyweight && kgCheck.error === null ? 0 : null);
  const reps = checkNumber(form.reps, LIMITS.setReps).value;
  const rir = checkNumber(form.rir, LIMITS.setRir);
  const values = kg !== null && reps !== null ? { weightKg: kg, reps } : null;
  const plates = exercise?.equipment === 'barbell' && kg !== null && kg >= 20 ? platesPerSide(kg) : null;

  const label = (s: WorkoutSet, i: number) => (s.warmup ? 'W' : String(i + 1 - sets.filter((x, j) => j < i && x.warmup).length));

  return (
    <Section title={exercise?.name ?? plan.exerciseId}>
      <Card>
        <Tap accessibilityLabel={`History of ${exercise?.name ?? plan.exerciseId}`} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: plan.exerciseId } })}>
          {figure ? <Figure name={figure} label="" style={{ width: '100%', maxWidth: 300, alignSelf: 'center' }} /> : null}
          <Body muted>
            {past[0] ? `Last: ${past[0].sets.map((s) => `${s.weightKg}×${s.reps}`).join(', ')}` : 'First time'} · target {plan.sets}×{plan.repMin}–{plan.repMax}
          </Body>
        </Tap>
        {suggestion ? <Body style={{ color: p.accent }}>{suggestion.reason}</Body> : null}
        {sets.map((s, i) => (
          <Tap
            key={s.setId}
            accessibilityLabel={`Edit set ${label(s, i)}: ${s.weightKg} kg × ${s.reps}`}
            accessibilityState={{ selected: editing?.set.setId === s.setId }}
            onPress={() => setEditing({ set: s, weight: String(s.weightKg), reps: String(s.reps), rir: s.rir === null ? '' : String(s.rir) })}
            style={{ paddingVertical: 4 }}
          >
            <Body style={editing?.set.setId === s.setId ? { color: p.accent, fontWeight: '700' } : undefined}>
              {label(s, i)}. {s.weightKg} kg × {s.reps}
              {s.rir !== null ? ` @ RIR ${s.rir}` : ''}
            </Body>
          </Tap>
        ))}
        {editing ? <Body muted>Editing a logged set.</Body> : null}
        <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ flex: 1.2 }}>
            <NumberField label="kg" rules={kgRules} value={form.weight} onChangeText={(weight) => change({ weight })} />
          </View>
          <View style={{ flex: 1 }}>
            <NumberField label="reps" rules={LIMITS.setReps} value={form.reps} onChangeText={(v) => change({ reps: v })} />
          </View>
          <View style={{ flex: 1 }}>
            <NumberField label="RIR" rules={LIMITS.setRir} value={form.rir} onChangeText={(v) => change({ rir: v })} />
          </View>
        </Row>
        {plates ? <Body muted>Per side: {plates.plates.length ? plates.plates.join(' + ') : 'empty bar'}{plates.rest ? ` (+${plates.rest} kg unmatched)` : ''}</Body> : null}
        {editing ? (
          <>
            <Button
              label="Save set"
              disabled={!values || rir.error !== null}
              onPress={async () => {
                if (!values) return;
                const { setId, exerciseId, warmup } = editing.set;
                await onEdit({ setId, exerciseId, warmup, ...values, rir: warmup ? null : rir.value });
                setEditing(null);
                notify('Saved');
              }}
            />
            <Button
              label="Delete set"
              kind="danger"
              onPress={async () => {
                const { setId, weightKg, reps: done } = editing.set;
                const what = `${exercise?.name ?? plan.exerciseId}, ${weightKg} kg × ${done}`;
                if (!(await confirm('Delete set?', `${what} will be removed.`, 'Delete'))) return;
                await onDelete(setId);
                setEditing(null);
              }}
            />
            <Button label="Cancel" kind="secondary" onPress={() => setEditing(null)} />
          </>
        ) : (
          <Row>
            <View style={{ flex: 1 }}>
              <Button
                label="Log set"
                disabled={!values || rir.error !== null}
                onPress={async () => {
                  if (values) await onSet({ setId: randomUUID(), exerciseId: plan.exerciseId, ...values, rir: rir.value, warmup: false });
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Warm-up"
                kind="secondary"
                disabled={!values}
                onPress={async () => {
                  if (values) await onSet({ setId: randomUUID(), exerciseId: plan.exerciseId, ...values, rir: null, warmup: true });
                }}
              />
            </View>
          </Row>
        )}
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

  const { workout, history, routine, routineRef } = useMemo(() => {
    const all = buildWorkouts(events);
    const workout = all.find((w) => w.workoutId === id) ?? null;
    const routineRef = routineId ?? workout?.routineId ?? null;
    return {
      workout,
      history: all,
      routine: currentRoutines(events).find((r) => r.routineId === routineRef) ?? null,
      routineRef,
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

  const writeSet = async (set: SetInput) => {
    // `routineId` lets an unfinished workout be resumed with its whole plan.
    await save({ type: 'workout_set', payload: { ...set, workoutId: id, ...(routineRef ? { routineId: routineRef } : {}) } });
  };

  const logSet = async (set: SetInput) => {
    await writeSet(set);
    if (!set.warmup) setRestUntil(Date.now() + REST_SECONDS * 1000);
  };

  const deleteSet = async (setId: string) => {
    await save({ type: 'set_delete', payload: { setId } });
  };

  const finish = async () => {
    if (!workout?.sets.some((s) => !s.warmup)) {
      if (!(await confirm('Finish with no working sets?', 'Only warm-up sets are logged in this workout.', 'Finish'))) return;
    }
    await save({ type: 'workout_finish', payload: { workoutId: id, name: routine?.name ?? workout?.name ?? 'Workout', routineId: routineRef } });
    notify('Saved');
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: routine?.name ?? workout?.name ?? 'Workout' }} />
      {restUntil ? <RestTimer endsAt={restUntil} onDone={() => setRestUntil(null)} /> : null}
      {plans.map((plan) => (
        <ExerciseBlock key={plan.exerciseId} plan={plan} workout={workout} history={history} onSet={logSet} onEdit={writeSet} onDelete={deleteSet} />
      ))}
      {picking ? (
        <ExercisePicker
          onCancel={() => setPicking(false)}
          onPick={(e) => {
            if (plans.some((x) => x.exerciseId === e.id)) notify('Already in this workout.', 'info');
            else setExtra([...extra, { exerciseId: e.id, sets: 3, repMin: 6, repMax: 12 }]);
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

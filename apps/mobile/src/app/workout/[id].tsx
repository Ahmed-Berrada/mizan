import {
  buildWorkouts,
  currentRoutines,
  currentUnit,
  differsFromRoutine,
  dropStepsLeft,
  hardSets,
  livePlan,
  MAX_LIVE_EXERCISES,
  moveExercise,
  newPlanned,
  normalizePlan,
  pairableWith,
  pairExercise,
  planUnits,
  removeExercise,
  replaceExercise,
  REST_SECONDS,
  restAfter,
  sessionExercises,
  sessionRoutineId,
  splitSuperset,
  turnIn,
  type PlannedExercise,
  type Routine,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { ExercisePicker } from '@/components/ExercisePicker';
import { ExerciseSets, type Draft, type SetInput } from '@/components/ExerciseSets';
import { Figure } from '@/components/Figure';
import { KeepSession } from '@/components/KeepSession';
import { clock, RestBar } from '@/components/RestBar';
import { Tap } from '@/components/Tap';
import { TextAction } from '@/components/TextAction';
import { Body, Button, Row, Screen } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { figureOf } from '@/lib/figures';
import { loadAsk, loadLive, saveAsk, saveLive } from '@/lib/live';
import type { LiveState } from '@/lib/liveState';
import { createCooldown } from '@/lib/lock';
import { notify } from '@/lib/notify';
import { space, usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents, useRecord } from '@/lib/useEvents';
import { t, tn } from '@/lib/i18n';
import { nameOfExercise, routineName } from '@/lib/names';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/train'));
const restOf = (seconds: number) => (seconds > 0 ? { endsAt: Date.now() + seconds * 1000, seconds } : null);

export default function WorkoutScreen() {
  const { id, routineId } = useLocalSearchParams<{ id: string; routineId?: string }>();
  const { data: events, isPending } = useEvents(TRAINING_TYPES);
  if (isPending || !events) return <Screen><ActivityIndicator accessibilityLabel={t('Loading')} /></Screen>;
  return <LiveWorkout key={id} id={id} routineId={routineId ?? null} events={events} />;
}

function LiveWorkout({ id, routineId, events }: { id: string; routineId: string | null; events: NonNullable<ReturnType<typeof useEvents>['data']> }) {
  const p = usePalette();
  const save = useRecord();
  const { workout, history, routines, derived } = useMemo(() => {
    const history = buildWorkouts(events);
    return { history, workout: history.find((w) => w.workoutId === id) ?? null, routines: currentRoutines(events), derived: livePlan(events, id, routineId) };
  }, [events, id, routineId]);
  const routine = routines.find((r) => r.routineId === derived.routineId) ?? null;
  // An old workout being looked at: no planned rows, and the running workout's state is left alone.
  const finished = events.some((e) => e.type === 'workout_finish' && e.payload.workoutId === id);

  // The list as I just changed it, ahead of the reread.
  const [edited, setEdited] = useState<PlannedExercise[] | null>(null);
  const plan = edited ?? (finished && workout ? derived.exercises.filter((x) => workout.sets.some((s) => s.exerciseId === x.exerciseId)) : derived.exercises);

  const [live, setLive] = useState<LiveState>(() => loadLive(id));
  const liveRef = useRef(live);
  const patch = useCallback((change: Partial<LiveState>) => {
    if (finished) return;
    liveRef.current = { ...liveRef.current, ...change };
    saveLive(liveRef.current);
    setLive(liveRef.current);
  }, [finished]);
  const stopRest = useCallback(() => patch({ rest: null }), [patch]);
  const startRest = (seconds: number) => patch({ rest: restOf(seconds) });

  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [chosen, setChosen] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ replace: string | null } | null>(null);
  /** The session still to keep or not, also after the app was closed on the question. */
  const [question, setQuestion] = useState(() => {
    const ask = loadAsk();
    return ask?.workoutId === id ? ask.exercises : null;
  });
  const [firstTick] = useState(() => createCooldown(800));
  /** The exercise whose next set is a warm-up. */
  const [warmup, setWarmup] = useState<string | null>(null);

  const done = (exerciseId: string) => hardSets(workout, exerciseId).length;
  const dropping = live.drop?.headId && dropStepsLeft(workout, live.drop.headId) > 0 ? live.drop.exerciseId : null;
  const unit = currentUnit(plan, done, dropping ?? chosen);
  const active = dropping ?? (unit ? plan[turnIn(plan, unit, done) ?? unit[0] ?? 0]?.exerciseId : undefined);

  const savePlan = async (next: PlannedExercise[]) => {
    const exercises = normalizePlan(next);
    setEdited(exercises);
    try {
      await save({ type: 'workout_plan', payload: { workoutId: id, routineId: derived.routineId, exercises } });
    } catch (error) {
      setEdited(null);
      throw error;
    }
  };
  const change = (exerciseId: string, more: Partial<PlannedExercise>) => savePlan(plan.map((x) => (x.exerciseId === exerciseId ? { ...x, ...more } : x)));

  const writeSet = async (set: SetInput, at?: Date) => {
    // `routineId` lets an unfinished workout be resumed with its whole plan.
    await save({ type: 'workout_set', payload: { ...set, workoutId: id, ...(derived.routineId ? { routineId: derived.routineId } : {}) } }, at);
  };
  const deleteSet = async (setId: string) => {
    await save({ type: 'set_delete', payload: { setId } });
    patch({ rest: null });
  };

  /** The drop set wanted for the next row: asked with a tap, or programmed on the last set. */
  const dropFor = (x: PlannedExercise) => {
    if (live.drop?.exerciseId === x.exerciseId) {
      if (!live.drop.headId || dropStepsLeft(workout, live.drop.headId) > 0) return live.drop;
    }
    return x.dropSet && done(x.exerciseId) === x.sets - 1 && !live.noDrop.includes(x.exerciseId) ? { headId: null } : null;
  };

  const logSet = async (x: PlannedExercise, set: SetInput) => {
    // A second tap lands on the next row's tick: it must not log a set.
    if (!firstTick()) return;
    if (finished) {
      // A forgotten set belongs to the day of the workout, not to today.
      const last = workout?.sets.at(-1)?.at;
      return writeSet(set, last ? new Date(Date.parse(last) + 1) : undefined);
    }
    const drop = dropFor(x);
    await writeSet(set);
    if (set.warmup) return setWarmup(null);
    const after = (exerciseId: string) => done(exerciseId) + (exerciseId === set.exerciseId && !set.dropOf ? 1 : 0);
    const rest = () => startRest(restAfter(plan, x.exerciseId, after));
    if (set.dropOf) {
      if (dropStepsLeft(workout, set.dropOf) > 1) return stopRest();
      patch({ drop: null });
      rest();
    } else if (drop) {
      // Rest comes after the last step only.
      patch({ drop: { exerciseId: x.exerciseId, headId: set.setId }, rest: null });
      return;
    } else rest();
    const i = plan.findIndex((y) => y.exerciseId === x.exerciseId);
    const group = currentUnit(plan, after, x.exerciseId) ?? [i];
    if (turnIn(plan, group, after) === null) setChosen(null);
  };

  const setDrop = (x: PlannedExercise, on: boolean) => {
    const others = live.noDrop.filter((e) => e !== x.exerciseId);
    if (on) return patch({ drop: { exerciseId: x.exerciseId, headId: null }, noDrop: others });
    const started = live.drop?.exerciseId === x.exerciseId && Boolean(live.drop.headId);
    patch({ drop: null, noDrop: [...others, x.exerciseId] });
    if (started) startRest(restAfter(plan, x.exerciseId, done));
  };

  const remove = async (x: PlannedExercise) => {
    const sets = workout?.sets.filter((s) => s.exerciseId === x.exerciseId) ?? [];
    if (sets.length > 0 && !(await confirm(t('Remove {name}?', { name: nameOfExercise(x.exerciseId) }), tn(sets.length, 'Its {n} logged set will be deleted.', 'Its {n} logged sets will be deleted.'), t('Remove')))) return;
    // Sets first: an exercise with sets would come back into the list.
    for (const s of sets) await save({ type: 'set_delete', payload: { setId: s.setId } });
    await savePlan(removeExercise(plan, plan.findIndex((y) => y.exerciseId === x.exerciseId)));
    patch({ drop: null, rest: null });
    setMenu(null);
    setChosen(null);
  };

  const finish = async () => {
    if (!workout) return;
    if (!workout.sets.some((s) => !s.warmup) && !(await confirm(t('Finish with no working sets?'), t('Only warm-up sets are logged in this workout.'), t('Finish')))) return;
    const exercises = sessionExercises(plan, workout, !routine);
    const ask = workout.sets.some((s) => !s.warmup) && exercises.length > 0 && (!routine || differsFromRoutine(exercises, routine));
    // Both before the finish is saved: closing the app then loses neither the question nor the state.
    if (ask) saveAsk({ workoutId: id, exercises });
    patch({ rest: null, drop: null });
    await save({ type: 'workout_finish', payload: { workoutId: id, name: routine?.name ?? workout.name ?? 'Workout', routineId: derived.routineId } });
    if (ask) return setQuestion(exercises);
    notify(t('Saved'));
    leave();
  };

  const answer = () => {
    saveAsk(null);
    setQuestion(null);
  };

  const discard = async () => {
    const count = workout?.sets.length ?? 0;
    if (count > 0 && !(await confirm(t('Discard workout?'), tn(count, 'Its {n} logged set will be deleted.', 'Its {n} logged sets will be deleted.'), t('Discard')))) return;
    for (const s of workout?.sets ?? []) await save({ type: 'set_delete', payload: { setId: s.setId } });
    await savePlan([]);
    patch({ rest: null, drop: null });
    leave();
  };

  const keep = async (routineRef: Routine['routineId'], name: string, exercises: PlannedExercise[]) => {
    await save({ type: 'routine', payload: { routineId: routineRef, name, exercises: normalizePlan(exercises.slice(0, 20)) } });
    // A free workout now counts as the session it replaced, for what comes next.
    const counts = sessionRoutineId(derived.routineId, routines.some((r) => r.routineId === routineRef) ? routineRef : null);
    if (counts !== derived.routineId) await save({ type: 'workout_finish', payload: { workoutId: id, name, routineId: counts } });
    answer();
    notify(t('Saved'));
    leave();
  };

  if (question && finished) {
    return (
      <KeepSession
        followed={routine}
        routines={routines}
        exercises={question}
        names={question.map((x) => nameOfExercise(x.exerciseId)).join(', ')}
        onAdd={(name) => keep(randomUUID(), name, question)}
        onReplace={(r) => keep(r.routineId, r.name, question)}
        onKeep={() => {
          answer();
          leave();
        }}
      />
    );
  }

  if (picking) {
    return (
      <Screen>
        <ExercisePicker
          onCancel={() => setPicking(null)}
          onPick={async (e) => {
            if (plan.some((x) => x.exerciseId === e.id)) notify(t('Already in this workout.'), 'info');
            else if (picking.replace) {
              const old = picking.replace;
              const logged = workout?.sets.some((s) => s.exerciseId === old) ? done(old) : null;
              await savePlan(replaceExercise(plan, plan.findIndex((x) => x.exerciseId === old), e.id, logged));
              patch({ drop: null });
              setChosen(e.id);
            } else {
              await savePlan([...plan, newPlanned(e.id)]);
              setChosen(e.id);
            }
            setPicking(null);
            setMenu(null);
          }}
        />
      </Screen>
    );
  }

  const header = (x: PlannedExercise, mark: string | null, past: boolean) => {
    const name = nameOfExercise(x.exerciseId);
    return (
      <Row style={{ gap: space.sm }}>
        {mark ? <Text style={{ color: x.exerciseId === active ? p.accent : p.muted, fontSize: 18, fontWeight: '700' }}>{mark}</Text> : null}
        <Tap accessibilityLabel={t('History of {name}', { name })} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: x.exerciseId } })}>
          <Text accessibilityRole="header" numberOfLines={2} style={{ color: p.text, fontSize: 18, fontWeight: '600' }}>{name}</Text>
          <Body muted style={{ fontSize: 13 }}>
            {t('{sets} × {min}–{max} · rest {time}', { sets: x.sets, min: x.repMin, max: x.repMax, time: clock(x.restSeconds ?? REST_SECONDS) })}
          </Body>
        </Tap>
        {past ? null : (
          <Tap accessibilityLabel={t('Options for {name}', { name })} accessibilityState={{ expanded: menu === x.exerciseId }} onPress={() => setMenu(menu === x.exerciseId ? null : x.exerciseId)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: p.accent, fontSize: 22, fontWeight: '700' }}>⋯</Text>
          </Tap>
        )}
      </Row>
    );
  };

  const options = (x: PlannedExercise) => {
    const i = plan.findIndex((y) => y.exerciseId === x.exerciseId);
    const side = pairableWith(plan, i);
    const rest = x.restSeconds ?? REST_SECONDS;
    return (
      <View style={{ borderLeftWidth: 2, borderLeftColor: p.accent, paddingLeft: space.md }}>
        {side ? (
          <TextAction label={side === 'next' ? t('Superset with next') : t('Superset with above')} onPress={async () => { await savePlan(pairExercise(plan, i)); setMenu(null); }} />
        ) : null}
        <TextAction label={x.dropSet ? t('No drop set on the last set') : t('Drop set on the last set')} onPress={() => change(x.exerciseId, { dropSet: !x.dropSet })} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Body>{t('Rest {time}', { time: clock(rest) })}</Body>
          <Row>
            <TextAction label={t('Shorter rest')} text="−15 s" disabled={rest <= 0} onPress={() => change(x.exerciseId, { restSeconds: Math.max(0, rest - 15) })} />
            <TextAction label={t('Longer rest')} text="+15 s" disabled={rest >= 900} onPress={() => change(x.exerciseId, { restSeconds: Math.min(900, rest + 15) })} />
          </Row>
        </Row>
        <TextAction label={t('Next set is a warm-up')} onPress={() => { setWarmup(x.exerciseId); setChosen(x.exerciseId); setMenu(null); }} />
        <TextAction label={t('Remove a set')} disabled={x.sets <= Math.max(1, done(x.exerciseId))} onPress={() => change(x.exerciseId, { sets: x.sets - 1 })} />
        <Row style={{ gap: space.lg }}>
          <TextAction label={t('Move up')} disabled={moveExercise(plan, i, -1) === plan} onPress={() => savePlan(moveExercise(plan, i, -1))} />
          <TextAction label={t('Move down')} disabled={moveExercise(plan, i, 1) === plan} onPress={() => savePlan(moveExercise(plan, i, 1))} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <TextAction label={t('Replace')} onPress={() => setPicking({ replace: x.exerciseId })} />
          <TextAction label={t('Remove exercise')} danger onPress={() => remove(x)} />
        </Row>
      </View>
    );
  };

  const units = planUnits(plan);

  return (
    <Screen footer={live.rest && !finished ? <RestBar endsAt={live.rest.endsAt} seconds={live.rest.seconds} onDone={stopRest} onShift={(s) => live.rest && patch({ rest: { endsAt: live.rest.endsAt + s * 1000, seconds: Math.max(1, live.rest.seconds + s) } })} /> : null}>
      <Stack.Screen options={{ title: routineName(routine?.name ?? workout?.name ?? 'Workout') }} />
      {plan.length === 0 ? <Body muted>{t('Add your first exercise.')}</Body> : null}
      {units.map((group) => {
        const members = group.flatMap((i) => plan[i] ?? []);
        const first = members[0];
        if (!first) return null;
        const paired = members.length === 2;
        const split = paired && !finished ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Body muted>{t('Superset: A then B')}</Body>
            <TextAction label={t('Split superset {name}', { name: nameOfExercise(first.exerciseId) })} text={t('Split')} onPress={() => savePlan(splitSuperset(plan, group[0] ?? 0))} />
          </Row>
        ) : null;
        if (unit?.[0] !== group[0]) {
          return (
            <View key={first.exerciseId} style={{ borderTopWidth: 1, borderTopColor: p.border }}>
              {members.map((x, j) => (
                <Tap key={x.exerciseId} accessibilityLabel={t('Show {name}', { name: nameOfExercise(x.exerciseId) })} onPress={() => { setChosen(x.exerciseId); setMenu(null); }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  {paired ? <Body muted>{j === 0 ? 'A' : 'B'}</Body> : null}
                  <Body style={{ flex: 1 }} numberOfLines={1}>{nameOfExercise(x.exerciseId)}</Body>
                  <Body muted style={done(x.exerciseId) >= x.sets ? { color: p.done } : undefined}>
                    {done(x.exerciseId)}/{x.sets}
                  </Body>
                </Tap>
              ))}
            </View>
          );
        }
        // The figure's place stays when the turn goes to a partner without one.
        const figureId = [active, ...members.map((x) => x.exerciseId)].find((x) => x && figureOf(x));
        const figure = figureId ? figureOf(figureId) : null;
        return (
          <View key={first.exerciseId} style={{ borderTopWidth: 1, borderTopColor: p.accent, paddingTop: space.sm, gap: space.md }}>
            {figure ? <Figure name={figure} label={t('{name}, animated', { name: nameOfExercise(figureId ?? first.exerciseId) })} style={{ height: 120, alignSelf: 'center' }} /> : null}
            {split}
            {members.map((x, j) => (
              <View key={x.exerciseId} style={{ gap: space.xs }}>
                {header(x, paired ? (j === 0 ? 'A' : 'B') : null, finished)}
                {menu === x.exerciseId ? options(x) : null}
                <ExerciseSets
                  plan={x}
                  routineSets={routine?.exercises.find((y) => y.exerciseId === x.exerciseId)?.sets}
                  workout={workout}
                  history={history}
                  drafts={drafts}
                  onDraft={(key, draft) => setDrafts((d) => ({ ...d, [key]: draft }))}
                  drop={dropFor(x)}
                  onDrop={(on) => setDrop(x, on)}
                  onLog={(set) => logSet(x, set)}
                  onEdit={writeSet}
                  onDelete={deleteSet}
                  onAddSet={() => change(x.exerciseId, { sets: Math.min(10, Math.max(x.sets, done(x.exerciseId)) + 1) })}
                  warmup={warmup === x.exerciseId}
                  onCancelWarmup={() => setWarmup(null)}
                  turn={x.exerciseId === active}
                  finished={finished}
                  onWarmup={() => setWarmup(x.exerciseId)}
                  onReopenDrop={(headId) => patch({ drop: { exerciseId: x.exerciseId, headId }, noDrop: live.noDrop.filter((e) => e !== x.exerciseId) })}
                />
              </View>
            ))}
          </View>
        );
      })}
      {plan.length >= MAX_LIVE_EXERCISES ? null : <Button label={t('Add exercise')} kind="secondary" onPress={() => setPicking({ replace: null })} />}
      {workout && !finished ? <Button label={t('Finish workout')} onPress={finish} /> : null}
      {!finished && (workout || plan.length > 0) ? <TextAction label={t('Discard workout')} danger onPress={discard} /> : null}
    </Screen>
  );
}

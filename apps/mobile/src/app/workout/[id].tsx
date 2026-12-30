import {
  buildWorkouts,
  currentRoutines,
  currentUnit,
  differsFromRoutine,
  dropStepsLeft,
  exerciseNotes,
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
  workoutHealthOf,
  workoutSummary,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { ExercisePicker } from '@/components/ExercisePicker';
import { ExerciseSets, type Draft, type SetInput } from '@/components/ExerciseSets';
import { KeepSession } from '@/components/KeepSession';
import { Appear } from '@/components/Appear';
import { Memo } from '@/components/exercise/ExerciseMemo';
import { TextAction } from '@/components/TextAction';
import { SessionHeader } from '@/components/exercise/SessionHeader';
import { NoteField } from '@/components/NoteField';
import { clock, RestBar } from '@/components/RestBar';
import { RestPicker } from '@/components/RestPicker';
import { SessionSummary } from '@/components/SessionSummary';
import { Tap } from '@/components/Tap';
import { Thumb } from '@/components/Thumb';
import { WatchData } from '@/components/WatchData';
import { Toggle } from '@/components/Toggle';
import { Body, Button, Row, Screen, Spinner } from '@/components/ui';
import { KeepAwake } from '@/lib/awake';
import { confirm } from '@/lib/confirm';
import { loadAsk, loadLive, loadPrefs, saveAsk, saveLive, savePrefs } from '@/lib/live';
import type { LiveState, SessionPrefs } from '@/lib/liveState';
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
  if (isPending || !events) return <Screen><Spinner label={t('Loading')} /></Screen>;
  return <LiveWorkout key={id} id={id} routineId={routineId ?? null} events={events} />;
}

function LiveWorkout({ id, routineId, events }: { id: string; routineId: string | null; events: NonNullable<ReturnType<typeof useEvents>['data']> }) {
  const p = usePalette();
  const save = useRecord();
  const { workout, history, routines, derived, notes, health } = useMemo(() => {
    const history = buildWorkouts(events);
    return { history, workout: history.find((w) => w.workoutId === id) ?? null, routines: currentRoutines(events), derived: livePlan(events, id, routineId), notes: exerciseNotes(events, id), health: workoutHealthOf(events, id) };
  }, [events, id, routineId]);
  const routine = routines.find((r) => r.routineId === derived.routineId) ?? null;
  // An old workout being looked at: no planned rows, and the running workout's state is left alone.
  const finished = events.some((e) => e.type === 'workout_finish' && e.payload.workoutId === id);

  // The list as I just changed it, ahead of the reread.
  const [edited, setEdited] = useState<PlannedExercise[] | null>(null);
  const plan = edited ?? (finished && workout ? derived.exercises.filter((x) => workout.sets.some((s) => s.exerciseId === x.exerciseId)) : derived.exercises);

  const [live, setLive] = useState<LiveState>(() => {
    const state = loadLive(id);
    // Saved at once: the clock keeps its start when the app closes before the first set.
    if (!finished) saveLive(state);
    return state;
  });
  const liveRef = useRef(live);
  const patch = useCallback((change: Partial<LiveState>) => {
    if (finished) return;
    liveRef.current = { ...liveRef.current, ...change };
    saveLive(liveRef.current);
    setLive(liveRef.current);
  }, [finished]);
  const stopRest = useCallback(() => patch({ rest: null }), [patch]);
  const startRest = (seconds: number) => patch({ rest: restOf(seconds) });

  // Resumed on another phone, the session began with its first set, not now.
  const startedAt = Math.min(live.startedAt, workout ? Date.parse(workout.startedAt) : Infinity);
  /** The watch's Shortcut sends the last hours only. */
  const [openedAt] = useState(() => Date.now());
  const recent = workout !== null && openedAt - Date.parse(workout.endedAt ?? workout.startedAt) < 3 * 3_600_000;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [chosen, setChosen] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ replace: string | null } | null>(null);
  /** The session still to keep or not, also after the app was closed on the question. */
  const [question, setQuestion] = useState(() => {
    const ask = loadAsk();
    return ask?.workoutId === id ? ask.exercises : null;
  });
  const [prefs, setPrefs] = useState(loadPrefs);
  const changePrefs = (more: Partial<SessionPrefs>) => {
    const next = { ...prefs, ...more };
    savePrefs(next);
    setPrefs(next);
  };
  const [firstTick] = useState(() => createCooldown(400));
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
    // Two rows ticked by one double tap: only the first counts.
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

  /** Every planned set of an exercise at once, one millisecond apart to keep their order. */
  const logAll = async (x: PlannedExercise, sets: SetInput[]) => {
    if (!firstTick()) return;
    const now = Date.now();
    for (const [i, set] of sets.entries()) await writeSet(set, new Date(now + i));
    const last = sets.at(-1);
    if (last && x.dropSet && !live.noDrop.includes(x.exerciseId)) return patch({ drop: { exerciseId: x.exerciseId, headId: last.setId }, rest: null });
    patch({ drop: null });
    startRest(restAfter(plan, x.exerciseId, (e) => done(e) + (e === x.exerciseId ? sets.length : 0)));
    setChosen(null);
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
    await save({ type: 'workout_finish', payload: { workoutId: id, name: routine?.name ?? workout.name ?? 'Workout', routineId: derived.routineId, startedAt: new Date(startedAt).toISOString() } });
    // The finished session stays on screen, with what it adds up to.
    if (ask) return setQuestion(exercises);
    notify(t('Saved'));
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
        onKeep={answer}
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

  const header = (x: PlannedExercise, mark: string | null) => {
    const name = nameOfExercise(x.exerciseId);
    return (
      <Row style={{ gap: space.sm }}>
        <Tap accessibilityLabel={t('Open {name}', { name })} style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm }} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: x.exerciseId } })}>
          <Thumb id={x.exerciseId} />
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" numberOfLines={2} style={{ color: p.text, fontSize: 17, lineHeight: 21, fontWeight: '600' }}>
              {mark ? <Text style={{ color: p.accentInk }}>{mark} </Text> : null}
              {name}
            </Text>
            <Body muted style={{ fontSize: 13, lineHeight: 18 }}>
              {finished ? '' : `${x.restSeconds === 0 ? t('No rest') : t('Rest {time}', { time: clock(x.restSeconds ?? REST_SECONDS) })} · `}
              {t('{min} to {max} reps', { min: x.repMin, max: x.repMax })}
              {x.dropSet ? ` · ${t('drop set')}` : ''}
            </Body>
          </View>
        </Tap>
        {finished ? null : <TextAction label={t('Options for {name}', { name })} text={t('Options')} expanded={menu === x.exerciseId} onPress={() => setMenu(menu === x.exerciseId ? null : x.exerciseId)} />}
      </Row>
    );
  };

  const options = (x: PlannedExercise) => {
    const i = plan.findIndex((y) => y.exerciseId === x.exerciseId);
    const side = pairableWith(plan, i);
    const pair = planUnits(plan).find((u) => u.length === 2 && u.includes(i));
    const close = async (task: () => unknown) => {
      await task();
      setMenu(null);
    };
    const toggleDrop = () => {
      // With every set done, the drop set needs one more.
      const sets = !x.dropSet && done(x.exerciseId) >= x.sets ? Math.min(10, done(x.exerciseId) + 1) : x.sets;
      if (!x.dropSet) patch({ noDrop: live.noDrop.filter((e) => e !== x.exerciseId) });
      return change(x.exerciseId, { dropSet: !x.dropSet, sets });
    };
    return (
      <View style={{ borderLeftWidth: 2, borderLeftColor: p.accent, paddingLeft: space.md }}>
        <TextAction label={x.dropSet ? t('Remove the drop set') : t('Drop set (last set)')} onPress={() => close(toggleDrop)} />
        {pair ? <TextAction label={t('Undo the superset')} onPress={() => close(() => savePlan(splitSuperset(plan, pair[0] ?? 0)))} /> : null}
        {side ? <TextAction label={side === 'next' ? t('Superset with next') : t('Superset with above')} onPress={() => close(() => savePlan(pairExercise(plan, i)))} /> : null}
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

  const exerciseBlock = (x: PlannedExercise, mark: string | null) => {
    const name = nameOfExercise(x.exerciseId);
    const unfolded = menu === x.exerciseId;
    const saved = notes[x.exerciseId] ?? '';
    return (
      <View key={x.exerciseId} style={{ gap: space.xs }}>
        {header(x, mark)}
        <Memo exerciseId={x.exerciseId} />
        {unfolded ? (
          <Appear>
            <RestPicker name={name} seconds={x.restSeconds ?? REST_SECONDS} onChange={(restSeconds) => change(x.exerciseId, { restSeconds })} />
            {options(x)}
          </Appear>
        ) : null}
        {/* A written note stays in sight; an empty one waits in the options. */}
        {saved || unfolded || finished ? <NoteField name={name} saved={saved} onSave={async (text) => void (await save({ type: 'exercise_note', payload: { workoutId: id, exerciseId: x.exerciseId, text: text.trim() } }))} /> : null}
        <ExerciseSets
          plan={x}
          routineSets={routine?.exercises.find((y) => y.exerciseId === x.exerciseId)?.sets}
          workout={workout}
          history={history}
          drafts={drafts}
          onDrafts={(more) => setDrafts((d) => ({ ...d, ...more }))}
          drop={dropFor(x)}
          onDrop={(on) => setDrop(x, on)}
          onLog={(set) => logSet(x, set)}
          onLogAll={(sets) => logAll(x, sets)}
          onEdit={writeSet}
          onDelete={deleteSet}
          onSets={(sets) => change(x.exerciseId, { sets })}
          warmup={warmup === x.exerciseId}
          onWarmup={(on) => setWarmup(on ? x.exerciseId : null)}
          turn={x.exerciseId === active}
          finished={finished}
          rpe={prefs.rpe}
          onReopenDrop={(headId) => patch({ drop: { exerciseId: x.exerciseId, headId }, noDrop: live.noDrop.filter((e) => e !== x.exerciseId) })}
        />
      </View>
    );
  };

  const planned = plan.reduce((sum, x) => sum + x.sets, 0);
  return (
    <Screen scroll={false} footer={live.rest && !finished ? <RestBar endsAt={live.rest.endsAt} seconds={live.rest.seconds} onDone={stopRest} onShift={(s) => live.rest && patch({ rest: { endsAt: live.rest.endsAt + s * 1000, seconds: Math.max(1, live.rest.seconds + s) } })} /> : null}>
      <Stack.Screen options={{ title: routineName(routine?.name ?? workout?.name ?? 'Workout') }} />
      {prefs.awake && !finished ? <KeepAwake /> : null}
      {/* Edge to edge, so the header stays on top while the exercises scroll under it. */}
      <View style={{ flex: 1, margin: -space.lg, marginBottom: -48 }}>
        {finished ? null : <SessionHeader since={startedAt} done={plan.reduce((sum, x) => sum + done(x.exerciseId), 0)} total={planned} volumeKg={workout ? workoutSummary(workout).volumeKg : 0} onFinish={workout ? finish : undefined} />}
        <ScrollView contentContainerStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', padding: space.md, gap: space.lg, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          {finished ? <SessionSummary key="finished" workout={workout} running={false} health={health} /> : null}
          {prefs.watch && !finished && !workout ? <Body muted>{t('Start Strength Training on your watch: its heart rate will join this session.')}</Body> : null}
          {prefs.watch && finished && !health && recent ? <WatchData /> : null}
          {plan.length === 0 ? <Body muted>{t('Add your first exercise.')}</Body> : null}
          {planUnits(plan).map((group, i) => {
            const members = group.flatMap((j) => plan[j] ?? []);
            const [first, second] = members;
            if (!first) return null;
            const current = !finished && members.some((x) => x.exerciseId === active);
            return (
              <View key={first.exerciseId} style={{ gap: space.md, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: current ? p.line : p.border, paddingTop: i === 0 ? 0 : space.lg }}>
                {second ? <Body style={{ color: p.accentInk, fontSize: 13, lineHeight: 18, fontWeight: '600' }}>{t('Superset: A then B')}</Body> : null}
                {exerciseBlock(first, second ? 'A' : null)}
                {second ? <View style={{ height: 1, backgroundColor: p.border }} /> : null}
                {second ? exerciseBlock(second, 'B') : null}
              </View>
            );
          })}
          {plan.length >= MAX_LIVE_EXERCISES ? null : <Button label={t('Add exercise')} kind="secondary" onPress={() => setPicking({ replace: null })} />}
          {finished ? <Button label={t('Close')} onPress={leave} /> : <SessionSummary key="running" workout={workout} running health={health} />}
          {finished ? null : (
            <View>
              <Toggle label={t('Keep the screen on')} value={prefs.awake} onChange={(awake) => changePrefs({ awake })} />
              <Toggle label={t('Note the effort (RPE)')} value={prefs.rpe} onChange={(rpe) => changePrefs({ rpe })} />
            </View>
          )}
          {!finished && (workout || plan.length > 0) ? <TextAction label={t('Discard workout')} danger onPress={discard} /> : null}
        </ScrollView>
      </View>
    </Screen>
  );
}

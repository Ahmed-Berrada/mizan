import {
  addDays,
  buildWorkouts,
  missingSessions,
  nextRoutine,
  openWorkout,
  overloaded,
  plannedVolume,
  programme,
  weeklyVolume,
  workoutSummary,
  type Routine,
  type Workout,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { hours } from '@/components/SessionSummary';
import { Tap } from '@/components/Tap';
import { TextAction } from '@/components/TextAction';
import { Thumb } from '@/components/Thumb';
import { Body, Button, Card, Row, Screen, Section, Title } from '@/components/ui';
import { figureOf } from '@/lib/figures';
import { loadAsk } from '@/lib/live';
import { space, usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents, useRecord } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';
import { locale, num, t, tn } from '@/lib/i18n';
import { nameOfExercise, routineName } from '@/lib/names';


/** "52 min · 4,200 kg · 18 sets" */
function recap(w: Workout): string {
  const { minutes, volumeKg, sets } = workoutSummary(w);
  return [...(minutes === null ? [] : [hours(minutes)]), ...(volumeKg ? [`${volumeKg.toLocaleString(locale())} kg`] : []), tn(sets, '{n} set', '{n} sets')].join(' · ');
}

export default function Train() {
  const p = usePalette();
  const save = useRecord();
  const { data: events = [], isPending } = useEvents(TRAINING_TYPES);
  const today = useToday();
  const { workouts, routines, next, active, volume, warnings } = useMemo(() => {
    const workouts = buildWorkouts(events);
    const routines = programme(events);
    const from = addDays(today, -6);
    const volume = Object.entries(weeklyVolume(workouts, from, today)).sort((a, b) => b[1] - a[1]);
    // Sessions of the programme first, then free workouts of the week that went over.
    const sessions = [
      ...routines.map((r) => ({ name: r.name, volume: plannedVolume(r.exercises) })),
      ...workouts
        .filter((w) => !routines.some((r) => r.routineId === w.routineId))
        .map((w) => ({ name: w.name ?? 'Workout', volume: weeklyVolume([w], from, today) })),
    ];
    const warnings = sessions.flatMap((s) => overloaded(s.volume).map(([muscle, sets]) => ({ name: s.name, muscle, sets })));
    return { workouts, routines, next: nextRoutine(events), active: openWorkout(events, new Date()), volume, warnings };
  }, [events, today]);

  // A finished session still waiting for "keep it?", for instance after the app was closed on it.
  const [ask, setAsk] = useState(loadAsk);
  useFocusEffect(useCallback(() => setAsk(loadAsk()), []));
  const unanswered = ask && events.some((e) => e.type === 'workout_finish' && e.payload.workoutId === ask.workoutId) ? ask.workoutId : null;
  const missing = missingSessions(routines);

  const open = (id: string, routineId?: string | null) =>
    router.push({ pathname: '/workout/[id]', params: { id, ...(routineId ? { routineId } : {}) } });
  const start = (routineId?: string) => open(randomUUID(), routineId);
  const editRoutine = (id: string) => router.push({ pathname: '/routine/[id]', params: { id } });

  const addProgramme = async () => {
    // One millisecond apart: the order they are added in is the order they are done in.
    const now = Date.now();
    for (const [i, session] of missing.entries()) await save({ type: 'routine', payload: { routineId: randomUUID(), ...session } }, new Date(now + i));
  };

  const lines = (r: Routine) =>
    r.exercises.map((x, i) => (
      <Row key={x.exerciseId} style={{ justifyContent: 'space-between' }}>
        <Body numberOfLines={1} style={{ flex: 1 }}>
          {x.superset || r.exercises[i - 1]?.superset ? (x.superset ? '┌ ' : '└ ') : ''}
          {nameOfExercise(x.exerciseId)}
        </Body>
        <Body muted>
          {x.sets} × {x.repMin}–{x.repMax}
        </Body>
      </Row>
    ));

  return (
    <Screen>
      <Title>{t('Train')}</Title>
      {unanswered ? <Button label={t('Keep your last session?')} kind="secondary" onPress={() => open(unanswered)} /> : null}
      {active ? <Button label={tn(active.sets, 'Continue workout ({n} set)', 'Continue workout ({n} sets)')} onPress={() => open(active.workoutId, active.routineId)} /> : null}

      {/* One card per routine, the next one first. */}
      {[...(next ? [next] : []), ...routines.filter((r) => r.routineId !== next?.routineId)].map((r) => {
        const isNext = r.routineId === next?.routineId;
        const name = routineName(r.name);
        return (
          <Card key={r.routineId}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                {isNext ? <Body muted>{t('Next session')}</Body> : null}
                <Text accessibilityRole="header" style={{ color: p.text, fontSize: isNext ? 28 : 20, fontWeight: '600', letterSpacing: -0.5 }}>{name}</Text>
              </View>
              <TextAction label={t('Edit {name}', { name })} text={t('Edit')} onPress={() => editRoutine(r.routineId)} />
            </Row>
            {isNext ? (
              <View style={{ gap: space.xs }}>{lines(r)}</View>
            ) : (
              <Body muted numberOfLines={2}>{r.exercises.map((x) => nameOfExercise(x.exerciseId)).join(' · ')}</Body>
            )}
            <Button label={t('Start {name}', { name })} kind={active ? 'secondary' : 'primary'} onPress={() => start(r.routineId)} />
          </Card>
        );
      })}
      {!next && !isPending ? (
        <View style={{ gap: space.sm }}>
          <Body>{t('Upper and lower body, four sessions a week, to build muscle. Full gym. You can change everything.')}</Body>
          <Button label={t('Add the upper/lower programme')} onPress={addProgramme} />
        </View>
      ) : null}

      {warnings.length > 0 ? (
        <Card>
          {warnings.map((w) => (
            <Body key={`${w.name} ${w.muscle}`}>
              {tn(w.sets, '{name}: {n} hard set for {muscle}. Above 11 in one session, extra sets add little.', '{name}: {n} hard sets for {muscle}. Above 11 in one session, extra sets add little.', { name: routineName(w.name), muscle: t(w.muscle), n: num(w.sets) })}
            </Body>
          ))}
        </Card>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Button label={t('Empty workout')} kind="secondary" onPress={() => start()} />
        <Button label={t('New routine')} kind="secondary" onPress={() => editRoutine('new')} />
        {next && missing.length > 0 ? <TextAction label={t('Add the upper/lower programme')} onPress={addProgramme} /> : null}
      </View>

      {volume.length > 0 ? (
        <Section title={t('Hard sets, last 7 days')}>
          <Card>
            {volume.map(([muscle, sets]) => (
              <Row key={muscle} style={{ justifyContent: 'space-between' }}>
                <Body>{t(muscle)}</Body>
                <Body muted>{num(sets)}</Body>
              </Row>
            ))}
            <Body muted>{t('Around 10–20 hard sets per muscle per week suits most people building muscle.')}</Body>
          </Card>
        </Section>
      ) : null}

      {workouts.length > 0 ? (
        <Section title={t('Recent')}>
          <Card>
            {workouts.slice(0, 10).map((w) => (
              <Tap key={w.workoutId} onPress={() => open(w.workoutId, w.routineId)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 }}>
                <Thumb round id={(w.sets.find((x) => figureOf(x.exerciseId)) ?? w.sets[0])?.exerciseId ?? ''} />
                <View style={{ flex: 1 }}>
                  <Body>{w.name ? routineName(w.name) : t('Workout in progress')}</Body>
                  <Body muted>
                    {new Date(w.startedAt).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })} · {recap(w)}
                  </Body>
                </View>
              </Tap>
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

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
  type Workout,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { Appear } from '@/components/Appear';
import { TextAction } from '@/components/TextAction';
import { RoutineCard } from '@/components/exercise/RoutineCard';
import { hours } from '@/components/SessionSummary';
import { Thumb } from '@/components/Thumb';
import { Body, Button, Card, Row, Screen, Section, TapCard, TextLink, Title } from '@/components/ui';
import { figureOf } from '@/lib/figures';
import { loadAsk } from '@/lib/live';
import { space } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents, useRecord } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';
import { locale, num, t, tn } from '@/lib/i18n';
import { routineName } from '@/lib/names';


/** "52 min · 4,200 kg · 18 sets" */
function recap(w: Workout): string {
  const { minutes, volumeKg, sets } = workoutSummary(w);
  return [...(minutes === null ? [] : [hours(minutes)]), ...(volumeKg ? [`${volumeKg.toLocaleString(locale())} kg`] : []), tn(sets, '{n} set', '{n} sets')].join(' · ');
}

export default function Train() {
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
  // A second press before the page has opened would start another session on top of the first.
  const leaving = useRef(false);
  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
      setAsk(loadAsk());
    }, []),
  );
  const unanswered = ask && events.some((e) => e.type === 'workout_finish' && e.payload.workoutId === ask.workoutId) ? ask.workoutId : null;
  const missing = missingSessions(routines);

  const open = (id: string, routineId?: string | null) => {
    if (leaving.current) return;
    leaving.current = true;
    router.push({ pathname: '/workout/[id]', params: { id, ...(routineId ? { routineId } : {}) } });
  };
  const start = (routineId?: string) => open(randomUUID(), routineId);
  const editRoutine = (id: string) => router.push({ pathname: '/routine/[id]', params: { id } });

  const addProgramme = async () => {
    // One millisecond apart: the order they are added in is the order they are done in.
    const now = Date.now();
    for (const [i, session] of missing.entries()) await save({ type: 'routine', payload: { routineId: randomUUID(), ...session } }, new Date(now + i));
  };

  return (
    <Screen>
      <View>
        <View style={{ alignSelf: 'flex-end' }}>
          <TextLink label={t('New routine')} onPress={() => editRoutine('new')} />
        </View>
        <Title>{t('Train')}</Title>
      </View>
      {unanswered ? <Button label={t('Keep your last session?')} kind="secondary" onPress={() => open(unanswered)} /> : null}
      {active ? <Button label={tn(active.sets, 'Continue workout ({n} set)', 'Continue workout ({n} sets)')} onPress={() => open(active.workoutId, active.routineId)} /> : null}

      {/* One card per routine, the next one first. Editing sits under its card, never in it. */}
      {[...(next ? [next] : []), ...routines.filter((r) => r.routineId !== next?.routineId)].map((r, i) => {
        const name = routineName(r.name);
        return (
          <Appear key={r.routineId} delay={Math.min(i, 6) * 60} ms={300}>
            <RoutineCard routine={r} name={name} next={r.routineId === next?.routineId} filled={!active} onStart={() => start(r.routineId)} />
            <View style={{ alignSelf: 'flex-end' }}>
              <TextAction label={t('Edit {name}', { name })} text={t('Edit')} onPress={() => editRoutine(r.routineId)} />
            </View>
          </Appear>
        );
      })}
      {!next && !isPending ? (
        <View style={{ gap: space.sm }}>
          <Body>{t('Upper and lower body, four sessions a week, to build muscle. Full gym. You can change everything.')}</Body>
          <Button label={t('Add the upper/lower programme')} kind={active ? 'secondary' : 'primary'} onPress={addProgramme} />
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
          {workouts.slice(0, 10).map((w) => {
            const name = w.name ? routineName(w.name) : t('Workout in progress');
            const when = `${new Date(w.startedAt).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })} · ${recap(w)}`;
            return (
              <TapCard key={w.workoutId} label={`${name}, ${when}`} onPress={() => open(w.workoutId, w.routineId)}>
                <Row>
                  <Thumb id={(w.sets.find((x) => figureOf(x.exerciseId)) ?? w.sets[0])?.exerciseId ?? ''} />
                  <View style={{ flex: 1 }}>
                    <Body>{name}</Body>
                    <Body muted style={{ fontSize: 14 }}>{when}</Body>
                  </View>
                  <Body>→</Body>
                </Row>
              </TapCard>
            );
          })}
        </Section>
      ) : null}
    </Screen>
  );
}

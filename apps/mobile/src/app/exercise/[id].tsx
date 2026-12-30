import { buildWorkouts, exerciseHistory, personalRecords, sessionNotes } from '@mizan/core';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { Appear } from '@/components/Appear';
import { ExerciseMemo } from '@/components/exercise/ExerciseMemo';
import { Instructions } from '@/components/exercise/Instructions';
import { Muscles } from '@/components/exercise/Muscles';
import { Progress } from '@/components/exercise/Progress';
import { Segmented } from '@/components/exercise/Segmented';
import { Sessions } from '@/components/exercise/Sessions';
import { Milon3D } from '@/components/Milon3D';
import { Body, Screen, Title } from '@/components/ui';
import { FIGURE_CREDIT, figureOf, isExactFigure } from '@/lib/figures';
import { num, t, tn } from '@/lib/i18n';
import { nameOfExercise } from '@/lib/names';
import { space, usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents } from '@/lib/useEvents';

type Tab = 'progress' | 'history';

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Another exercise starts afresh: its own tab, note and picked point.
  return <Exercise key={id} id={id} />;
}

function Exercise({ id }: { id: string }) {
  const p = usePalette();
  const figure = figureOf(id);
  const { data: events, isError } = useEvents(TRAINING_TYPES);
  const workouts = useMemo(() => buildWorkouts(events ?? []), [events]);
  const history = useMemo(() => exerciseHistory(workouts, id), [workouts, id]);
  const notes = useMemo(() => sessionNotes(events ?? [], id), [events, id]);
  const names = useMemo(() => new Map(workouts.map((w) => [w.workoutId, w.name])), [workouts]);
  const [tab, setTab] = useState<Tab>('progress');
  const loaded = events !== undefined || isError;
  const records = useMemo(() => personalRecords(history), [history]);
  const heaviest = records.heaviest;
  const best = heaviest ? t('{kg} kg × {reps}', { kg: num(heaviest.weightKg), reps: heaviest.reps }) : records.mostReps ? tn(records.mostReps.reps, '{n} rep', '{n} reps') : null;

  return (
    <Screen>
      <Stack.Screen options={{ title: nameOfExercise(id), headerTitle: '' }} />
      <Title>{nameOfExercise(id)}</Title>
      {figure ? (
        // Pulled up towards the name: the steps under him should show as soon as possible.
        <View style={{ gap: space.xs, marginTop: -space.md }}>
          <Milon3D name={figure} label={t('{name}, animated', { name: nameOfExercise(id) })} />
          {isExactFigure(id) ? null : <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{t('Closest movement: the grip, the angle or the machine differs.')}</Body>}
        </View>
      ) : null}
      <Instructions exerciseId={id} />
      <Muscles exerciseId={id} />
      {best ? (
        <View>
          <Body muted style={{ fontSize: 13 }}>{t('Best set')}</Body>
          <Text style={{ color: p.text, fontSize: 32, fontWeight: '700', letterSpacing: -0.6 }}>{best}</Text>
        </View>
      ) : null}
      <ExerciseMemo exerciseId={id} />
      {loaded ? (
        <>
          <Segmented
            role="tab"
            options={[
              { value: 'progress', label: t('Progress') },
              { value: 'history', label: t('History') },
            ]}
            value={tab}
            onChange={setTab}
          />
          <Appear key={tab}>
            {tab === 'history' ? (
              <Sessions history={history} names={names} notes={notes} />
            ) : history.length > 0 ? (
              <Progress history={history} />
            ) : (
              <Body muted>{t('No working sets yet. Your records and curve start with your first one.')}</Body>
            )}
          </Appear>
        </>
      ) : null}
      <Body muted style={{ fontSize: 13, lineHeight: 18 }}>
        {t('Exercise library: free-exercise-db (public domain).')} {figure ? t(FIGURE_CREDIT) : ''}
      </Body>
    </Screen>
  );
}

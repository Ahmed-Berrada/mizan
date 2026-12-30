import { buildWorkouts, exerciseHistory, sessionNotes } from '@mizan/core';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { ExerciseMemo } from '@/components/exercise/ExerciseMemo';
import { Instructions } from '@/components/exercise/Instructions';
import { Muscles } from '@/components/exercise/Muscles';
import { Progress } from '@/components/exercise/Progress';
import { Segmented } from '@/components/exercise/Segmented';
import { Sessions } from '@/components/exercise/Sessions';
import { Figure } from '@/components/Figure';
import { Body, Screen } from '@/components/ui';
import { FIGURE_CREDIT, figureOf, isExactFigure } from '@/lib/figures';
import { t } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { nameOfExercise } from '@/lib/names';
import { radius, space, usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents } from '@/lib/useEvents';

type Tab = 'progress' | 'how' | 'history';

/** Comes in softly when the tab changes (it is mounted again for each one). */
function Appear({ children }: { children: ReactNode }) {
  const shown = useTween(1, { from: 0, ms: 220 });
  return <View style={{ opacity: shown, transform: [{ translateY: (1 - shown) * 8 }] }}>{children}</View>;
}

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Another exercise starts afresh: its own tab, note and picked point.
  return <Exercise key={id} id={id} />;
}

function Exercise({ id }: { id: string }) {
  const figure = figureOf(id);
  const p = usePalette();
  const { data: events, isError } = useEvents(TRAINING_TYPES);
  const workouts = useMemo(() => buildWorkouts(events ?? []), [events]);
  const history = useMemo(() => exerciseHistory(workouts, id), [workouts, id]);
  const notes = useMemo(() => sessionNotes(events ?? [], id), [events, id]);
  const names = useMemo(() => new Map(workouts.map((w) => [w.workoutId, w.name])), [workouts]);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const loaded = events !== undefined || isError;
  // Nothing done yet: how to do it comes first.
  const tab = chosen ?? (history.length > 0 ? 'progress' : 'how');

  return (
    <Screen>
      <Stack.Screen options={{ title: nameOfExercise(id) }} />
      {figure ? (
        <View style={{ gap: 4 }}>
          <View style={{ backgroundColor: p.paper, borderRadius: radius.md, overflow: 'hidden', padding: space.sm }}>
            <Figure on="light" name={figure} label={t('{name}, animated', { name: nameOfExercise(id) })} style={{ width: '100%' }} />
          </View>
          {isExactFigure(id) ? null : <Body muted>{t('Closest movement: the grip, the angle or the machine differs.')}</Body>}
        </View>
      ) : null}
      <Muscles exerciseId={id} />
      <ExerciseMemo exerciseId={id} />
      {loaded ? (
        <>
          <Segmented
            role="tab"
            options={[
              { value: 'progress', label: t('Progress') },
              { value: 'how', label: t('How to') },
              { value: 'history', label: t('History') },
            ]}
            value={tab}
            onChange={setChosen}
          />
          <Appear key={tab}>
            {tab === 'how' ? (
              <Instructions exerciseId={id} />
            ) : tab === 'history' ? (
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

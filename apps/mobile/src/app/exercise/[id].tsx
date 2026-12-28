import { buildWorkouts, e1rm, exerciseById, exerciseHistory, personalRecords } from '@mizan/core';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Body, Card, Row, Screen, Section } from '@/components/ui';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents } from '@/lib/useEvents';

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = exerciseById(id);
  const { data: events = [] } = useEvents(TRAINING_TYPES);
  const history = useMemo(() => exerciseHistory(buildWorkouts(events), id), [events, id]);
  const pr = useMemo(() => personalRecords(history), [history]);

  return (
    <Screen>
      <Stack.Screen options={{ title: exercise?.name ?? id }} />
      {exercise?.image ? <Image source={exercise.image} style={{ width: '100%', aspectRatio: 1.4, borderRadius: 12 }} contentFit="contain" accessibilityLabel={exercise.name} /> : null}
      {exercise ? (
        <Body muted>
          {exercise.equipment} · {exercise.primary.join(', ')}
          {exercise.secondary.length ? ` (+ ${exercise.secondary.join(', ')})` : ''}
        </Body>
      ) : null}

      <Section title="Records">
        <Card>
          {pr.mostReps ? (
            <>
              {pr.bestE1rm ? (
                <Body>
                  Best estimated 1RM: {pr.bestE1rm.value} kg ({pr.bestE1rm.set.weightKg} kg × {pr.bestE1rm.set.reps})
                </Body>
              ) : null}
              {pr.heaviest ? <Body>Heaviest: {pr.heaviest.weightKg} kg × {pr.heaviest.reps}</Body> : null}
              <Body>Most reps: {pr.mostReps.reps}{pr.mostReps.weightKg > 0 ? ` at ${pr.mostReps.weightKg} kg` : ''}</Body>
              {pr.mostVolumeSession ? <Body>Most volume: {pr.mostVolumeSession.volume.toLocaleString()} kg on {pr.mostVolumeSession.date}</Body> : null}
            </>
          ) : (
            <Body muted>No working sets yet.</Body>
          )}
        </Card>
      </Section>

      {history.length > 0 ? (
        <Section title="History">
          <Card>
            {history.slice(0, 20).map((s) => (
              <Row key={s.workoutId} style={{ justifyContent: 'space-between' }}>
                <Body style={{ flex: 1 }}>{s.sets.map((x) => `${x.weightKg}×${x.reps}`).join(', ')}</Body>
                <Body muted>
                  {s.date.slice(5)}
                  {s.sets.some((x) => x.weightKg > 0) ? ` · e1RM ${Math.max(...s.sets.map((x) => e1rm(x.weightKg, x.reps, x.rir)))}` : ''}
                </Body>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}
      <Body muted>Exercise library: free-exercise-db (public domain).</Body>
    </Screen>
  );
}

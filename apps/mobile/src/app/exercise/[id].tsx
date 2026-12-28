import { buildWorkouts, exerciseById, exerciseHistory, personalRecords } from '@mizan/core';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { BodyMap } from '@/components/BodyMap';
import { Figure } from '@/components/Figure';
import { Body, Card, Row, Screen, Section } from '@/components/ui';
import { FIGURE_CREDIT, figureOf, FIGURES, isExactFigure, mapOf, type Level } from '@/lib/figures';
import { usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents } from '@/lib/useEvents';

const LEVEL_TEXT: Record<Level, string> = { 3: 'works most', 2: 'works', 1: 'helps' };

export default function ExerciseScreen() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = exerciseById(id);
  const figure = figureOf(id);
  const { data: events = [] } = useEvents(TRAINING_TYPES);
  const history = useMemo(() => exerciseHistory(buildWorkouts(events), id), [events, id]);
  const pr = useMemo(() => personalRecords(history), [history]);

  return (
    <Screen>
      <Stack.Screen options={{ title: exercise?.name ?? id }} />
      {figure ? (
        <>
          <Figure name={figure} label={`${exercise?.name ?? id}, animated`} style={{ width: '100%' }} />
          {isExactFigure(id) ? null : <Body muted>Closest movement: the grip, the angle or the machine differs.</Body>}
          <View style={{ gap: 6 }}>
            {FIGURES[figure].muscles.map(([name, level]) => (
              <Row key={name}>
                <View style={{ width: 28 * level, height: 10, backgroundColor: p.muscle[level] }} />
                <Body>{name}</Body>
                <Body muted>{LEVEL_TEXT[level]}</Body>
              </Row>
            ))}
          </View>
        </>
      ) : null}
      {exercise ? <BodyMap {...(figure ? mapOf(figure) : exercise)} /> : null}
      {exercise && !figure ? (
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
                  {s.bestE1rm > 0 ? ` · e1RM ${s.bestE1rm}` : ''}
                </Body>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}
      <Body muted>Exercise library: free-exercise-db (public domain).</Body>
      <Body muted>How hard each muscle works is an estimate. {FIGURE_CREDIT}</Body>
    </Screen>
  );
}

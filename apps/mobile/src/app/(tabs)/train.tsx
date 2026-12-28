import { addDays, buildWorkouts, currentRoutines, exerciseById, weeklyVolume } from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Row, Screen, Section, Title } from '@/components/ui';
import { routineOfSets, TRAINING_TYPES } from '@/lib/training';
import { useEvents } from '@/lib/useEvents';
import { usePalette } from '@/lib/theme';
import { useToday } from '@/lib/useToday';

export default function Train() {
  const p = usePalette();
  const { data: events = [] } = useEvents(TRAINING_TYPES);
  const today = useToday();
  const { workouts, routines, active, volume } = useMemo(() => {
    const workouts = buildWorkouts(events);
    const latest = workouts[0];
    const active = latest && !latest.finished && latest.startedAt.slice(0, 10) >= addDays(today, -1) ? latest : null;
    const volume = Object.entries(weeklyVolume(workouts, addDays(today, -6), today)).sort((a, b) => b[1] - a[1]);
    return { workouts, routines: currentRoutines(events), active, volume };
  }, [events, today]);

  const open = (id: string, routineId?: string | null) =>
    router.push({ pathname: '/workout/[id]', params: { id, ...(routineId ? { routineId } : {}) } });
  const resume = (w: { workoutId: string; routineId: string | null }) => open(w.workoutId, w.routineId ?? routineOfSets(events, w.workoutId));
  const start = (routineId?: string) => open(randomUUID(), routineId);

  return (
    <Screen>
      <Title>Train</Title>
      {active ? (
        <Button
          label={`Continue workout (${active.sets.length} sets)`}
          onPress={() => resume(active)}
        />
      ) : null}

      <Section title="Start">
        <Card>
          {routines.map((r) => (
            <Row key={r.routineId} style={{ justifyContent: 'space-between' }}>
              <Tap accessibilityLabel={`Start ${r.name}`} style={{ flex: 1, paddingVertical: 6 }} onPress={() => start(r.routineId)}>
                <Body style={{ fontWeight: '600' }}>{r.name}</Body>
                <Body muted numberOfLines={1}>
                  {r.exercises.map((x) => exerciseById(x.exerciseId)?.name ?? x.exerciseId).join(' · ')}
                </Body>
              </Tap>
              <Tap accessibilityLabel={`Edit ${r.name}`} onPress={() => router.push({ pathname: '/routine/[id]', params: { id: r.routineId } })} hitSlop={10}>
                <Body style={{ color: p.accent }}>Edit</Body>
              </Tap>
            </Row>
          ))}
          <Button label="Empty workout" kind="secondary" onPress={() => start()} />
          <Button label="New routine" kind="secondary" onPress={() => router.push({ pathname: '/routine/[id]', params: { id: 'new' } })} />
        </Card>
      </Section>

      {volume.length > 0 ? (
        <Section title="Hard sets, last 7 days">
          <Card>
            {volume.map(([muscle, sets]) => (
              <Row key={muscle} style={{ justifyContent: 'space-between' }}>
                <Body>{muscle}</Body>
                <Body muted>{sets}</Body>
              </Row>
            ))}
            <Body muted>Around 10–20 hard sets per muscle per week suits most people building muscle.</Body>
          </Card>
        </Section>
      ) : null}

      {workouts.length > 0 ? (
        <Section title="Recent">
          <Card>
            {workouts.slice(0, 10).map((w) => (
              <Tap key={w.workoutId} onPress={() => resume(w)} style={{ paddingVertical: 4 }}>
                <Body>{w.name ?? 'Workout in progress'}</Body>
                <Body muted>
                  {new Date(w.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {w.sets.filter((s) => !s.warmup).length} sets
                </Body>
              </Tap>
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

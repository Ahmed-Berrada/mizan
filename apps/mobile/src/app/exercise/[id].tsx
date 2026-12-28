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
import { shortDate } from '@/components/WeightChart';
import { language, locale, msg, num, t } from '@/lib/i18n';
import { nameOfExercise } from '@/lib/names';

const LEVEL_TEXT: Record<Level, string> = { 3: msg('works most'), 2: msg('works'), 1: msg('helps') };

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
      <Stack.Screen options={{ title: nameOfExercise(id) }} />
      {figure ? (
        <>
          <Figure name={figure} label={t('{name}, animated', { name: nameOfExercise(id) })} style={{ width: '100%' }} />
          {isExactFigure(id) ? null : <Body muted>{t('Closest movement: the grip, the angle or the machine differs.')}</Body>}
          <View style={{ gap: 6 }}>
            {FIGURES[figure].muscles.map(([name, level]) => (
              <Row key={name}>
                <View style={{ width: 28 * level, height: 10, backgroundColor: p.muscle[level] }} />
                <Body>{t(name)}</Body>
                <Body muted>{t(LEVEL_TEXT[level])}</Body>
              </Row>
            ))}
          </View>
        </>
      ) : null}
      {exercise ? <BodyMap {...(figure ? mapOf(figure) : exercise)} /> : null}
      {exercise && !figure ? (
        <Body muted>
          {t(exercise.equipment)} · {exercise.primary.map((m) => t(m)).join(', ')}
          {exercise.secondary.length ? ` (+ ${exercise.secondary.map((m) => t(m)).join(', ')})` : ''}
        </Body>
      ) : null}

      <Section title={t('Records')}>
        <Card>
          {pr.mostReps ? (
            <>
              {pr.bestE1rm ? (
                <Body>
                  {t('Best estimated 1RM: {best} kg ({kg} kg × {reps})', { best: num(pr.bestE1rm.value), kg: num(pr.bestE1rm.set.weightKg), reps: pr.bestE1rm.set.reps })}
                </Body>
              ) : null}
              {pr.heaviest ? <Body>{t('Heaviest: {kg} kg × {reps}', { kg: num(pr.heaviest.weightKg), reps: pr.heaviest.reps })}</Body> : null}
              <Body>
                {pr.mostReps.weightKg > 0 ? t('Most reps: {reps} at {kg} kg', { reps: pr.mostReps.reps, kg: num(pr.mostReps.weightKg) }) : t('Most reps: {reps}', { reps: pr.mostReps.reps })}
              </Body>
              {pr.mostVolumeSession ? <Body>{t('Most volume: {volume} kg on {date}', { volume: pr.mostVolumeSession.volume.toLocaleString(locale()), date: shortDate(pr.mostVolumeSession.date) })}</Body> : null}
            </>
          ) : (
            <Body muted>{t('No working sets yet.')}</Body>
          )}
        </Card>
      </Section>

      {history.length > 0 ? (
        <Section title={t('History')}>
          <Card>
            {history.slice(0, 20).map((s) => (
              <Row key={s.workoutId} style={{ justifyContent: 'space-between' }}>
                <Body style={{ flex: 1 }}>{s.sets.map((x) => `${num(x.weightKg)}×${x.reps}`).join(language() === 'fr' ? ' · ' : ', ')}</Body>
                <Body muted>
                  {shortDate(s.date)}
                  {s.bestE1rm > 0 ? ` · e1RM ${num(s.bestE1rm)}` : ''}
                </Body>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}
      <Body muted>{t('Exercise library: free-exercise-db (public domain).')}</Body>
      <Body muted>
        {t('How hard each muscle works is an estimate.')} {t(FIGURE_CREDIT)}
      </Body>
    </Screen>
  );
}

import { exerciseById } from '@mizan/core';
import { View } from 'react-native';

import { BodyMap } from '@/components/BodyMap';
import { Body, Card, Row, Section } from '@/components/ui';
import { figureOf, FIGURES, mapOf, type Level } from '@/lib/figures';
import { msg, t } from '@/lib/i18n';
import { usePalette } from '@/lib/theme';

const LEVEL_TEXT: Record<Level, string> = { 3: msg('works most'), 2: msg('works'), 1: msg('helps') };

/** What the exercise works: a bar per muscle with a figure, the library's words without one. */
export function Muscles({ exerciseId }: { exerciseId: string }) {
  const p = usePalette();
  const exercise = exerciseById(exerciseId);
  const figure = figureOf(exerciseId);
  if (!figure && !exercise) return null;
  return (
    <Section title={t('Muscles')}>
      <Card>
        {figure
          ? FIGURES[figure].muscles.map(([name, level]) => (
              <Row key={name}>
                <View style={{ width: 84 }}>
                  <View style={{ width: 28 * level, height: 10, backgroundColor: p.muscle[level] }} />
                </View>
                <Body style={{ flex: 1 }}>{t(name)}</Body>
                <Body muted>{t(LEVEL_TEXT[level])}</Body>
              </Row>
            ))
          : null}
        {exercise && !figure ? (
          <Body muted>
            {t(exercise.equipment)} · {exercise.primary.map((m) => t(m)).join(', ')}
            {exercise.secondary.length ? ` (+ ${exercise.secondary.map((m) => t(m)).join(', ')})` : ''}
          </Body>
        ) : null}
        <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{t('How hard each muscle works is an estimate.')}</Body>
        {exercise ? <BodyMap {...(figure ? mapOf(figure) : exercise)} /> : null}
      </Card>
    </Section>
  );
}

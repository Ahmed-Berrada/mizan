import { exerciseById } from '@mizan/core';
import type { Instructions as Steps } from '@mizan/core/instructions';
import { useQuery } from '@tanstack/react-query';
import { Text, View } from 'react-native';

import { BodyMap } from '@/components/BodyMap';
import { Body, Card, Row, Section } from '@/components/ui';
import { figureOf, FIGURES, mapOf, type Level } from '@/lib/figures';
import { language, msg, t } from '@/lib/i18n';
import { space, usePalette } from '@/lib/theme';

const LEVEL_TEXT: Record<Level, string> = { 3: msg('works most'), 2: msg('works'), 1: msg('helps') };

async function load(id: string): Promise<{ steps: Steps | null; original: string[] | null }> {
  const { instructionsFor, originalSteps } = await import('@mizan/core/instructions');
  const steps = instructionsFor(id, language());
  return { steps, original: steps ? null : await originalSteps(id) };
}

function Numbered({ lines, from }: { lines: string[]; from: number }) {
  const p = usePalette();
  return (
    <>
      {lines.map((line, i) => (
        <Row key={line} style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 26, height: 26, borderRadius: 6, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: p.accentInk, fontWeight: '700', fontSize: 13 }}>{from + i}</Text>
          </View>
          <Body style={{ flex: 1 }}>{line}</Body>
        </Row>
      ))}
    </>
  );
}

function Part({ title, lines, from }: { title: string; lines: string[]; from: number }) {
  return (
    <Section title={title}>
      <Card>
        <Numbered lines={lines} from={from} />
      </Card>
    </Section>
  );
}

/** How to do the exercise, then the muscles it works. */
export function Instructions({ exerciseId }: { exerciseId: string }) {
  const p = usePalette();
  const exercise = exerciseById(exerciseId);
  const figure = figureOf(exerciseId);
  const { data, isError } = useQuery({ queryKey: ['instructions', exerciseId, language()], queryFn: () => load(exerciseId), networkMode: 'always', staleTime: Infinity });
  const steps = data?.steps;

  return (
    <View style={{ gap: space.xl }}>
      {steps ? (
        <>
          <Part title={t('Set-up')} lines={steps.setup} from={1} />
          <Part title={t('Movement')} lines={steps.move} from={1 + steps.setup.length} />
          <Part title={t('Breathing and tempo')} lines={steps.breathe} from={1 + steps.setup.length + steps.move.length} />
          <Section title={t('Common mistakes')}>
            <Card>
              {steps.avoid.map((line) => (
                <Row key={line} style={{ alignItems: 'flex-start' }}>
                  <View style={{ width: 26, alignItems: 'center', paddingTop: 10 }}>
                    <View style={{ width: 10, height: 2, backgroundColor: p.danger }} />
                  </View>
                  <Body style={{ flex: 1 }}>{line}</Body>
                </Row>
              ))}
            </Card>
          </Section>
        </>
      ) : data?.original ? (
        <Section title={t('Steps')}>
          <Body muted>{t('Not translated or reworked yet: the exercise library’s own English text.')}</Body>
          <Card>
            <Numbered lines={data.original} from={1} />
          </Card>
        </Section>
      ) : data || isError ? (
        <Body muted>{t('No instructions for this exercise yet.')}</Body>
      ) : null}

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
          {exercise ? <BodyMap {...(figure ? mapOf(figure) : exercise)} /> : null}
          <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{t('How hard each muscle works is an estimate.')}</Body>
        </Card>
      </Section>
    </View>
  );
}

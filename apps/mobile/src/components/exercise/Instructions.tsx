import { exerciseById } from '@mizan/core';
import type { Instructions as Steps } from '@mizan/core/instructions';
import { useQuery } from '@tanstack/react-query';
import { Text, View } from 'react-native';

import { BodyMap } from '@/components/BodyMap';
import { Body, Card, Row, Section } from '@/components/ui';
import { figureOf, mapOf } from '@/lib/figures';
import { language, t } from '@/lib/i18n';
import { space, usePalette } from '@/lib/theme';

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

/** How to do the exercise, then where it works on the body. */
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

      {exercise ? (
        <Card>
          <BodyMap {...(figure ? mapOf(figure) : exercise)} />
        </Card>
      ) : null}
    </View>
  );
}

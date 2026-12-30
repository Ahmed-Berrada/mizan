import type { Instructions as Steps } from '@mizan/core/instructions';
import { useQuery } from '@tanstack/react-query';
import { Text, View } from 'react-native';

import { Body, Row, Section } from '@/components/ui';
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
    <View>
      {lines.map((line, i) => (
        <Row key={line} style={{ alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: p.border, paddingVertical: space.sm }}>
          <Text style={{ width: 24, color: p.text, fontWeight: '700', fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] }}>{from + i}</Text>
          <Body style={{ flex: 1 }}>{line}</Body>
        </Row>
      ))}
    </View>
  );
}

function Part({ title, lines, from }: { title: string; lines: string[]; from: number }) {
  return (
    <View style={{ gap: space.xs }}>
      <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{title}</Body>
      <Numbered lines={lines} from={from} />
    </View>
  );
}

/** How to do the exercise: numbered steps, all open. */
export function Instructions({ exerciseId }: { exerciseId: string }) {
  const p = usePalette();
  const { data, isError } = useQuery({ queryKey: ['instructions', exerciseId, language()], queryFn: () => load(exerciseId), networkMode: 'always', staleTime: Infinity });
  const steps = data?.steps;

  return (
    <Section title={t('How to')}>
      {steps ? (
        <View style={{ gap: space.lg }}>
          <Part title={t('Set-up')} lines={steps.setup} from={1} />
          <Part title={t('Movement')} lines={steps.move} from={1 + steps.setup.length} />
          <Part title={t('Breathing and tempo')} lines={steps.breathe} from={1 + steps.setup.length + steps.move.length} />
          <View style={{ gap: space.xs }}>
            <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{t('Common mistakes')}</Body>
            {steps.avoid.map((line) => (
              <Row key={line} style={{ alignItems: 'flex-start' }}>
                <View style={{ width: 24, paddingTop: 10 }}>
                  <View style={{ width: 10, height: 2, backgroundColor: p.danger }} />
                </View>
                <Body style={{ flex: 1 }}>{line}</Body>
              </Row>
            ))}
          </View>
        </View>
      ) : data?.original ? (
        <>
          <Body muted>{t('Not translated or reworked yet: the exercise library’s own English text.')}</Body>
          <Numbered lines={data.original} from={1} />
        </>
      ) : data || isError ? (
        <Body muted>{t('No instructions for this exercise yet.')}</Body>
      ) : null}
    </Section>
  );
}

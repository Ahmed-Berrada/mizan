import type { Routine } from '@mizan/core';
import { Text, View } from 'react-native';

import { hours } from '@/components/SessionSummary';
import { Thumb } from '@/components/Thumb';
import { Body, Row, TapCard } from '@/components/ui';
import { figureOf } from '@/lib/figures';
import { t, tn } from '@/lib/i18n';
import { radius, usePalette } from '@/lib/theme';

import { aboutMinutes } from './measures';

/** One session of the programme: pressed anywhere, it starts. The next one is larger. */
export function RoutineCard({ routine, name, next, filled, onStart }: { routine: Routine; name: string; next: boolean; /** The screen's one filled button is drawn in this card. */ filled: boolean; onStart: () => void }) {
  const p = usePalette();
  const count = routine.exercises.length;
  const pictures = routine.exercises.filter((x) => figureOf(x.exerciseId));
  return (
    <TapCard label={t('Start {name}', { name })} onPress={onStart}>
      <Row>
        <View style={{ flex: 1, gap: 2 }}>
          {next ? <Body muted>{t('Next session')}</Body> : null}
          <Text accessibilityRole="header" style={{ color: p.text, fontSize: next ? 28 : 20, fontWeight: '600', letterSpacing: -0.5 }}>{name}</Text>
          <Body muted style={{ fontSize: 14 }}>{tn(count, '{n} exercise, about {time}', '{n} exercises, about {time}', { time: hours(aboutMinutes(routine.exercises)) })}</Body>
        </View>
        {next ? null : <Text aria-hidden style={{ color: p.text, fontSize: 24 }}>→</Text>}
      </Row>
      {pictures.length > 0 ? (
        <Row style={{ flexWrap: 'wrap', gap: 2 }}>
          {pictures.map((x) => (
            <Thumb key={x.exerciseId} id={x.exerciseId} />
          ))}
        </Row>
      ) : null}
      {next ? (
        // Drawn as a button, but it is the card that is pressed.
        <View style={{ minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: filled ? p.accent : p.line, backgroundColor: filled ? p.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: filled ? p.accentText : p.accentInk, fontSize: 16, fontWeight: '600' }}>{t('Start')}</Text>
        </View>
      ) : null}
    </TapCard>
  );
}

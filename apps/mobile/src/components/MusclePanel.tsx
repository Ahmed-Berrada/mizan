import { muscleWeek, type Workout } from '@mizan/core';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Appear } from './Appear';
import { Tap } from './Tap';
import { Body, Card, Row } from './ui';
import { usePalette } from '@/lib/theme';
import { num, t, tn } from '@/lib/i18n';

const SHOWN = 4;

/** What the muscle I touched did in the last 7 days. */
export function MusclePanel({ muscle, workouts, from, to, onClose }: { muscle: string; workouts: Workout[]; from: string; to: string; onClose: () => void }) {
  const p = usePalette();
  const week = muscleWeek(workouts, muscle, from, to);
  const name = t(muscle);
  const sets = (n: number) => tn(n, '{n} set', '{n} sets', { n: num(n) });
  return (
    <Appear key={muscle}>
      <Card>
        <Row>
          <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
            <Body style={{ fontWeight: '600' }}>{name.charAt(0).toUpperCase() + name.slice(1)}</Body>
            <Body muted>{week.sets ? t('{sets} in 7 days', { sets: sets(week.sets) }) : t('nothing in 7 days')}</Body>
          </View>
          <Tap onPress={onClose} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
            <Body style={{ color: p.accentInk, fontWeight: '600', textDecorationLine: 'underline' }}>{t('Close')}</Body>
          </Tap>
        </Row>
        {week.exercises.slice(0, SHOWN).map((x) => (
          <Tap key={x.id} accessibilityLabel={t('Open {name}', { name: x.name })} onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: x.id } })}>
            <Row style={{ minHeight: 44 }}>
              <Body numberOfLines={1} style={{ flex: 1 }}>
                {x.name}
              </Body>
              <Body muted>{sets(x.sets)}</Body>
            </Row>
          </Tap>
        ))}
        {week.exercises.some((x) => x.sets % 1) ? <Body muted>{t('A set that only helps this muscle counts for half.')}</Body> : null}
      </Card>
    </Appear>
  );
}

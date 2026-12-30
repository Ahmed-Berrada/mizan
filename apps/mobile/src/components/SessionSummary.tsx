import { muscleSplit, splitOnMap, workoutSummary, type Workout, type WorkoutHealth } from '@mizan/core';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { Appear } from './Appear';
import { BodyMap } from './BodyMap';
import { TextAction } from '@/components/TextAction';
import { Tap } from './Tap';
import { Body, Card, Row } from './ui';
import { locale, num, t, tn } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { space, usePalette } from '@/lib/theme';

export const hours = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`);

/**
 * The body with the muscles a session worked. A finished one also gets its time, kilos and sets:
 * a running one shows them in its header.
 */
export function SessionSummary({ workout, running, health }: { workout: Workout | null; running: boolean; health: WorkoutHealth | null }) {
  const p = usePalette();
  const [open, setOpen] = useState(!running);
  const { summary, split } = useMemo(() => ({ summary: workout ? workoutSummary(workout) : null, split: workout ? muscleSplit(workout) : [] }), [workout]);
  const minutes = summary?.minutes ?? null;
  const volume = useTween(summary?.volumeKg ?? 0);
  const map = splitOnMap(split);
  const top = split[0]?.sets ?? 1;

  const figure = (value: string, name: string) => (
    <View key={name}>
      <Text style={{ color: p.text, fontSize: 24, lineHeight: 28, fontWeight: '500', letterSpacing: -0.4, fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{name}</Body>
    </View>
  );

  const label = open ? t('Hide the muscles worked') : t('Show the muscles worked');
  return (
    <Card>
      {running ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <TextAction label={label} expanded={open} onPress={() => setOpen(!open)} />
        </View>
      ) : (
        <Tap accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
          <Row style={{ gap: space.lg }}>
            <View style={{ flex: 1, gap: space.sm }}>
              {figure(minutes === null ? '–' : hours(minutes), t('Duration'))}
              {figure(`${Math.round(volume).toLocaleString(locale())} kg`, t('Volume'))}
              {figure(String(summary?.sets ?? 0), tn(summary?.sets ?? 0, 'set', 'sets'))}
            </View>
            <View style={{ width: '56%' }}>
              <BodyMap primary={map.primary} secondary={map.secondary} />
            </View>
          </Row>
        </Tap>
      )}
      {running && open ? <BodyMap primary={map.primary} secondary={map.secondary} /> : null}
      {health ? (
        <Row style={{ gap: space.xl, flexWrap: 'wrap' }}>
          {health.averageHr === null ? null : figure(String(Math.round(health.averageHr)), t('Average heart rate'))}
          {health.maxHr === null ? null : figure(String(Math.round(health.maxHr)), t('Highest'))}
          {health.activeKcal === null ? null : figure(String(Math.round(health.activeKcal)), t('kcal, by the watch'))}
        </Row>
      ) : null}
      {open ? (
        <Appear style={{ gap: space.sm }}>
          <Text accessibilityRole="header" style={{ color: p.text, fontSize: 16, fontWeight: '600' }}>{t('Muscles worked')}</Text>
          {split.length === 0 ? <Body muted>{t('Tick a first set: the muscles light up here.')}</Body> : null}
          {split.map((x) => (
            <View key={x.muscle} accessible accessibilityLabel={t('{muscle}: {percent} %, {sets}', { muscle: t(x.muscle), percent: Math.round(x.share * 100), sets: tn(x.sets, '{n} set', '{n} sets', { n: num(x.sets) }) })} style={{ gap: 3 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Body style={{ fontSize: 15 }}>{t(x.muscle)}</Body>
                <Body muted style={{ fontSize: 14 }}>{Math.round(x.share * 100)} %</Body>
              </Row>
              <View style={{ height: 5, backgroundColor: p.border }}>
                <View style={{ height: 5, width: `${(x.sets / top) * 100}%`, backgroundColor: p.muscle[x.sets >= top / 2 ? 3 : 2] }} />
              </View>
            </View>
          ))}
        </Appear>
      ) : null}
    </Card>
  );
}

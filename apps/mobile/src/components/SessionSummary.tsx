import { muscleSplit, splitOnMap, workoutSummary, type Workout, type WorkoutHealth } from '@mizan/core';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { Appear } from './Appear';
import { BodyMap } from './BodyMap';
import { Tap } from './Tap';
import { Body, Card, Row } from './ui';
import { locale, num, t, tn } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { space, usePalette } from '@/lib/theme';

export const hours = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`);

/** Minutes since a moment, kept up to date. */
function useMinutesSince(from: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (from === null) return;
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, [from]);
  return from === null ? 0 : Math.max(0, Math.floor((now - from) / 60_000));
}

/** Time, kilos and sets of a session, and the body with the muscles it worked. */
export function SessionSummary({ workout, runningSince, health }: { workout: Workout | null; runningSince: number | null; health: WorkoutHealth | null }) {
  const p = usePalette();
  const [open, setOpen] = useState(runningSince === null);
  const running = useMinutesSince(runningSince);
  const { summary, split } = useMemo(() => ({ summary: workout ? workoutSummary(workout) : null, split: workout ? muscleSplit(workout) : [] }), [workout]);
  const minutes = runningSince === null ? (summary?.minutes ?? null) : running;
  const volume = useTween(summary?.volumeKg ?? 0);
  const map = splitOnMap(split);
  const top = split[0]?.sets ?? 1;

  const figure = (value: string, name: string) => (
    <View key={name}>
      <Text style={{ color: p.text, fontSize: 24, lineHeight: 28, fontWeight: '500', letterSpacing: -0.4, fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{name}</Body>
    </View>
  );

  return (
    <Card>
      <Tap accessibilityLabel={open ? t('Hide the muscles worked') : t('Show the muscles worked')} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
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
              <View style={{ height: 5, borderRadius: 3, backgroundColor: p.border }}>
                <View style={{ height: 5, borderRadius: 3, width: `${(x.sets / top) * 100}%`, backgroundColor: p.muscle[x.sets >= top / 2 ? 3 : 2] }} />
              </View>
            </View>
          ))}
        </Appear>
      ) : null}
    </Card>
  );
}

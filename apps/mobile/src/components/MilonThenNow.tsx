import { addDays, measuresOn, periodStart, weighIns, widthFor, type Measures, type MizanEvent } from '@mizan/core';
import { Image } from 'expo-image';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Arrow } from './Arrow';
import { Segmented } from './exercise/Segmented';
import { Body, Card, Section } from './ui';
import { shortDate } from './WeightChart';
import { BODY, BODY_RATIO } from '@/lib/figures.data';
import { space } from '@/lib/theme';
import { msg, num, t } from '@/lib/i18n';

const SINCE = { '1m': msg('1 month'), '3m': msg('3 months'), '1y': msg('1 year'), all: msg('Start') };
type Since = keyof typeof SINCE;
const MOVE = {
  left: { earlier: msg('Earlier weigh-in, left'), later: msg('Later weigh-in, left') },
  right: { earlier: msg('Earlier weigh-in, right'), later: msg('Later weigh-in, right') },
};
type Side = keyof typeof MOVE;
/** Under a week, there is nothing to see. */
const ENOUGH_DAYS = 7;

/** Milon from the front, as wide as my weight makes him. */
function Standing({ measures, width }: { measures: Measures; width: number }) {
  return (
    <View style={{ width, height: (width * 2) / BODY_RATIO, overflow: 'hidden', transform: [{ scaleX: widthFor(measures) }] }}>
      <Image source={BODY} style={{ width: width * 2, height: (width * 2) / BODY_RATIO }} contentFit="fill" />
    </View>
  );
}

/** My build on two dates, side by side. */
export function MilonThenNow({ events, today }: { events: MizanEvent[]; today: string }) {
  const [picked, setPicked] = useState<Since | null>('all');
  const [days, setDays] = useState<Record<Side, string | null>>({ left: null, right: null });
  const width = Math.min(useWindowDimensions().width, 480) - 2 * space.lg;
  const weighed = weighIns(events).filter((w) => !w.outlier && w.date <= today).map((w) => w.date);
  const first = weighed[0];
  if (!first || measuresOn(events, today).heightCm === null || first > addDays(today, -ENOUGH_DAYS)) return null;

  const dayOf = (since: Since) => periodStart(today, since) ?? first;
  const options = (Object.keys(SINCE) as Since[]).filter((since) => dayOf(since) >= first);
  const left = days.left ?? dayOf(picked ?? 'all');
  const right = days.right ?? today;
  const [then, now] = [measuresOn(events, left), measuresOn(events, right)];
  const each = Math.floor((width - 2 * space.lg - space.md) / 2);
  const step = (side: Side, day: string | undefined) => {
    if (!day) return;
    setDays((d) => ({ ...d, [side]: day }));
    if (side === 'left') setPicked(null);
  };
  /** The two sides never cross: the left one stays the earlier. */
  const side = (at: Side, day: string, m: Measures) => {
    const earlier = weighed.findLast((d) => d < day && (at === 'left' || d > left));
    const later = weighed.find((d) => d > day && (at === 'right' || d < right)) ?? (at === 'right' && day < today ? today : undefined);
    return (
      <View style={{ width: each, alignItems: 'center', gap: space.sm }}>
        <Standing measures={m} width={Math.min(each / 1.2, 140)} />
        <Body style={{ fontWeight: '600' }}>{t('{kg} kg', { kg: num(m.weightKg ?? 0) })}</Body>
        {m.waistCm === null ? null : <Body muted style={{ fontSize: 15 }}>{t('waist {cm} cm', { cm: Math.round(m.waistCm) })}</Body>}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Arrow label={t(MOVE[at].earlier)} text="‹" disabled={!earlier} onPress={() => step(at, earlier)} />
          <Body muted style={{ flex: 1, textAlign: 'center', fontSize: 15 }}>
            {day === today ? t('today') : shortDate(day)}
          </Body>
          <Arrow label={t(MOVE[at].later)} text="›" disabled={!later} onPress={() => step(at, later)} />
        </View>
      </View>
    );
  };
  const pick = (since: Since) => {
    setPicked(since);
    setDays({ left: null, right: null });
  };
  return (
    <Section title={t('Your build')}>
      <Card>
        {options.length > 1 ? <Segmented options={options.map((value) => ({ value, label: t(SINCE[value]) }))} value={picked} onChange={pick} /> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {side('left', left, then)}
          {side('right', right, now)}
        </View>
        <Body muted>
          {t('Only his width follows your weight. It cannot tell muscle from fat: your waist does it better.')}
        </Body>
      </Card>
    </Section>
  );
}

import { addDays, measuresOn, periodStart, weighIns, type Measures, type MizanEvent } from '@mizan/core';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Arrow } from './Arrow';
import { Segmented } from './exercise/Segmented';
import { Milon } from './Milon';
import { Body, Card, Section } from './ui';
import { shortDate } from './WeightChart';
import { space } from '@/lib/theme';
import { msg, num, t } from '@/lib/i18n';

const SINCE = { '1m': msg('1 month ago'), '3m': msg('3 months ago'), '1y': msg('1 year ago'), all: msg('Start') };
type Since = keyof typeof SINCE;
const MOVE = {
  left: { earlier: msg('Earlier weigh-in, left'), later: msg('Later weigh-in, left') },
  right: { earlier: msg('Earlier weigh-in, right'), later: msg('Later weigh-in, right') },
};
type Side = keyof typeof MOVE;
/** Under a week, there is nothing to see. */
const ENOUGH_DAYS = 7;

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
        <Milon {...m} width={Math.min(each, 170)} />
        <Body style={{ fontWeight: '600' }}>{t('{kg} kg', { kg: num(m.weightKg ?? 0) })}</Body>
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
          {now.waistCm === null
            ? t('An estimate from your height and weight. Add your waist to tell muscle from fat better.')
            : t('An estimate from your height, weight and waist. Not a measure of fat.')}
        </Body>
        {now.waistCm !== null && then.waistCm === null ? <Body muted>{t('No waist was measured by {date}: that day is drawn from the weight alone.', { date: shortDate(left) })}</Body> : null}
      </Card>
    </Section>
  );
}

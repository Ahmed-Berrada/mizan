import { addDays, measuresOn, periodStart, weighIns, type Measures, type MizanEvent } from '@mizan/core';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Segmented } from './exercise/Segmented';
import { Milon } from './Milon';
import { Body, Card, Section } from './ui';
import { shortDate } from './WeightChart';
import { space } from '@/lib/theme';
import { msg, num, t } from '@/lib/i18n';

const SINCE = { '1m': msg('1 month ago'), '3m': msg('3 months ago'), '1y': msg('1 year ago'), all: msg('Start') };
type Since = keyof typeof SINCE;
/** Under a week, there is nothing to see. */
const ENOUGH_DAYS = 7;

/** My build on two dates, side by side. */
export function MilonThenNow({ events, today }: { events: MizanEvent[]; today: string }) {
  const [picked, setPicked] = useState<Since>('all');
  const width = Math.min(useWindowDimensions().width, 480) - 2 * space.lg;
  const first = weighIns(events)[0]?.date;
  const now = measuresOn(events, today);
  if (!first || now.heightCm === null || first > addDays(today, -ENOUGH_DAYS)) return null;

  const dayOf = (since: Since) => periodStart(today, since) ?? first;
  const options = (Object.keys(SINCE) as Since[]).filter((since) => dayOf(since) >= first);
  const date = dayOf(picked);
  const each = Math.floor((width - 2 * space.lg - space.md) / 2);
  const side = (title: string, m: Measures) => (
    <View style={{ width: each, alignItems: 'center', gap: space.sm }}>
      <Milon {...m} width={Math.min(each, 170)} />
      <Body style={{ fontWeight: '600' }}>{t('{kg} kg', { kg: num(m.weightKg ?? 0) })}</Body>
      <Body muted>{title}</Body>
    </View>
  );
  return (
    <Section title={t('Your build')}>
      <Card>
        {options.length > 1 ? <Segmented options={options.map((value) => ({ value, label: t(SINCE[value]) }))} value={picked} onChange={setPicked} /> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {side(shortDate(date), measuresOn(events, date))}
          {side(t('today'), now)}
        </View>
        <Body muted>
          {now.waistCm === null
            ? t('An estimate from your height and weight. Add your waist to tell muscle from fat better.')
            : t('An estimate from your height, weight and waist. Not a measure of fat.')}
        </Body>
      </Card>
    </Section>
  );
}

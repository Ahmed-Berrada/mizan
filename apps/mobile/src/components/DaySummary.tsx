import type { Targets, Totals } from '@mizan/core';
import { View } from 'react-native';

import { Body, Card, Row } from './ui';
import { locale, msg, num, t } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { space, usePalette } from '@/lib/theme';

const MACROS = [
  ['protein', msg('Protein')],
  ['carbs', msg('Carbs')],
  ['fat', msg('Fat')],
] as const;

/** Eaten, target and left at once, then each macro against its target. */
export function DaySummary({ totals, targets }: { totals: Totals; targets: Targets | null }) {
  const p = usePalette();
  const left = targets ? Math.round(targets.kcal - totals.kcal) : null;
  const figure = (value: number, label: string) => (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Body style={{ fontSize: 22, lineHeight: 28, fontWeight: '600' }}>{Math.round(value).toLocaleString(locale())}</Body>
      <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{label}</Body>
    </View>
  );
  return (
    <Card>
      <Row style={{ gap: 0 }}>
        {figure(totals.kcal, t('eaten'))}
        {targets ? figure(targets.kcal, t('target')) : null}
        {left !== null ? figure(Math.abs(left), left >= 0 ? t('left') : t('over')) : null}
      </Row>
      <Row style={{ alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: p.border, paddingTop: space.md }}>
        {MACROS.map(([key, name]) => (
          <Macro key={key} name={t(name)} value={totals[key]} target={targets?.[key] ?? null} />
        ))}
      </Row>
    </Card>
  );
}

function Macro({ name, value, target }: { name: string; value: number; target: number | null }) {
  const p = usePalette();
  const share = useTween(target ? Math.min(value / target, 1) : 0, { from: 0 });
  return (
    <View style={{ flex: 1, gap: space.xs }}>
      <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{name}</Body>
      <Body style={{ fontSize: 15, lineHeight: 20, fontWeight: '600' }}>
        {num(Math.round(value))}
        <Body muted style={{ fontSize: 13 }}>{target === null ? ' g' : ` / ${target} g`}</Body>
      </Body>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: p.border }}>
        <View style={{ width: `${share * 100}%`, height: 4, borderRadius: 2, backgroundColor: p.accent }} />
      </View>
    </View>
  );
}

import type { Targets, Totals } from '@mizan/core';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Appear } from './Appear';
import { Body, Button, Row } from './ui';
import { locale, msg, num, t } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { space, usePalette } from '@/lib/theme';

const MACROS = [
  ['protein', msg('Protein')],
  ['carbs', msg('Carbs')],
  ['fat', msg('Fat')],
] as const;

const SIZE = 196;
const R = 92;
const AROUND = 2 * Math.PI * R;
/** The ring draws itself while its figure counts up. */
const DRAW = { from: 0, ms: 700, delay: 120 };

const written = (n: number) => Math.round(n).toLocaleString(locale());

interface Props {
  totals: Totals;
  targets: Targets | null;
  /** The journal isn't read yet: nothing is drawn, so that the ring starts once it is. */
  loading?: boolean;
}

/** What is left of the day as a ring, then each macro against its target. */
export function DaySummary({ totals, targets, loading }: Props) {
  if (loading) return <View style={{ height: SIZE }} />;
  return (
    <View style={{ gap: space.md }}>
      {targets ? <Ring eaten={totals.kcal} target={targets.kcal} /> : <Eaten eaten={totals.kcal} />}
      <Appear delay={180}>
        <Row style={{ alignItems: 'flex-start', gap: space.lg }}>
          {MACROS.map(([key, name]) => (
            <Macro key={key} name={t(name)} value={totals[key]} target={targets?.[key] ?? null} />
          ))}
        </Row>
      </Appear>
    </View>
  );
}

function Figure({ value }: { value: number }) {
  const p = usePalette();
  return <Text style={{ color: p.text, fontSize: 52, lineHeight: 58, fontWeight: '700', letterSpacing: -1.6, fontVariant: ['tabular-nums'] }}>{written(value)}</Text>;
}

function Ring({ eaten, target }: { eaten: number; target: number }) {
  const p = usePalette();
  const left = Math.round(target - eaten);
  const share = useTween(Math.min(eaten / target, 1), DRAW);
  const counted = useTween(Math.abs(left), DRAW);
  const turn = share * 2 * Math.PI;
  const spoken = `${left < 0 ? t('{n} kilocalories over', { n: -left }) : t('{n} kilocalories left', { n: left })}, ${t('{eaten} of {target}', { eaten: written(eaten), target: written(target) })}`;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={spoken} style={{ width: SIZE, height: SIZE, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 200 200" style={{ position: 'absolute' }}>
        {/* Filled, so that the drawing behind the page never runs under the figures. */}
        <Circle cx={100} cy={100} r={R} stroke={p.border} strokeWidth={1} fill={p.bg} />
        {share > 0 ? <Circle cx={100} cy={100} r={R} stroke={p.accent} strokeWidth={3} strokeDasharray={`${share * AROUND} ${AROUND}`} fill="none" transform="rotate(-90 100 100)" /> : null}
        <Circle cx={100 + R * Math.sin(turn)} cy={100 - R * Math.cos(turn)} r={5.5} fill={p.accent} />
      </Svg>
      <Figure value={counted} />
      <Body muted>{left < 0 ? t('kcal too many') : t('kcal left')}</Body>
      <Body muted style={{ fontSize: 14 }}>{t('{eaten} of {target}', { eaten: written(eaten), target: written(target) })}</Body>
    </View>
  );
}

/** With no target there is nothing to draw against: what was eaten, and the way to set one. */
function Eaten({ eaten }: { eaten: number }) {
  const p = usePalette();
  const counted = useTween(Math.round(eaten), DRAW);
  return (
    <View style={{ gap: space.md }}>
      <View accessible accessibilityRole="image" accessibilityLabel={t('{n} kilocalories eaten', { n: Math.round(eaten) })} style={{ alignItems: 'center', backgroundColor: p.bg, paddingVertical: space.md }}>
        <Figure value={counted} />
        <Body muted>{t('kcal eaten')}</Body>
      </View>
      <Button label={t('Set my goal')} onPress={() => router.push('/profile')} />
    </View>
  );
}

function Macro({ name, value, target }: { name: string; value: number; target: number | null }) {
  const p = usePalette();
  const share = useTween(target ? Math.min(value / target, 1) : 0, { ...DRAW, delay: 180 });
  const eaten = Math.round(value);
  const over = target === null ? 0 : eaten - target;
  const small = { fontSize: 13, lineHeight: 18 };
  return (
    <View style={{ flex: 1, gap: space.xs, backgroundColor: p.bg }}>
      <Body style={small}>{name}</Body>
      {target === null ? null : (
        <View style={{ height: 3, backgroundColor: p.border }}>
          <View style={{ width: `${share * 100}%`, height: 3, backgroundColor: p.accent }} />
        </View>
      )}
      <Body muted style={small}>{target === null ? t('{n} g', { n: num(eaten) }) : t('{value} of {target} g', { value: num(eaten), target: num(target) })}</Body>
      {over > 0 ? <Body style={{ ...small, fontWeight: '600' }}>{t('{n} g too many', { n: num(over) })}</Body> : null}
    </View>
  );
}

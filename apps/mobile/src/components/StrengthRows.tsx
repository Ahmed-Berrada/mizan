import { exerciseName, type StrengthTrend } from '@mizan/core';
import { router } from 'expo-router';
import { View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import { Tap } from './Tap';
import { Body, Row } from './ui';
import { usePalette } from '@/lib/theme';
import { num, t } from '@/lib/i18n';

const [WIDTH, HEIGHT, EDGE] = [84, 30, 4];

function Spark({ points }: { points: StrengthTrend['points'] }) {
  const p = usePalette();
  const values = points.map((x) => x.e1rm);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const x = (i: number) => EDGE + (i / (points.length - 1)) * (WIDTH - 2 * EDGE);
  const y = (v: number) => HEIGHT - EDGE - ((v - min) / range) * (HEIGHT - 2 * EDGE);
  return (
    <Svg width={WIDTH} height={HEIGHT}>
      <Polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={p.line} strokeWidth={2} strokeLinejoin="round" />
      <Circle cx={x(values.length - 1)} cy={y(values.at(-1) ?? min)} r={3.5} fill={p.accent} />
    </Svg>
  );
}

/** One line per main lift: its estimated one-rep max and how it moved. */
export function StrengthRows({ lifts }: { lifts: StrengthTrend[] }) {
  const p = usePalette();
  return (
    <View>
      {lifts.map((l) => (
        <Tap
          key={l.exercise.id}
          accessibilityLabel={t('{name}, estimated max {kg} kg, {change} kg', { name: exerciseName(l.exercise), kg: num(l.latest), change: `${l.change >= 0 ? '+' : ''}${num(l.change)}` })}
          onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: l.exercise.id } })}
          style={{ borderTopWidth: 1, borderTopColor: p.border }}
        >
          <Row style={{ minHeight: 60 }}>
            <Body numberOfLines={2} style={{ flex: 1 }}>
              {exerciseName(l.exercise)}
            </Body>
            <Spark points={l.points} />
            <View style={{ width: 72, alignItems: 'flex-end' }}>
              <Body style={{ fontWeight: '600' }}>{num(l.latest)} kg</Body>
              <Body muted style={{ fontSize: 14, lineHeight: 18 }}>
                {l.change >= 0 ? '+' : ''}
                {num(l.change)} kg
              </Body>
            </View>
          </Row>
        </Tap>
      ))}
    </View>
  );
}

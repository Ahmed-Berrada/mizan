import type { BandPoint, TrendPoint } from '@mizan/core';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from 'react-native-svg';

import { useTween } from '@/lib/motion';
import { chartFont, usePalette } from '@/lib/theme';
import { locale, num, t } from '@/lib/i18n';

const DAY_MS = 86_400_000;
const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
export const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });

interface Props {
  points: TrendPoint[];
  /** Where the goal leads; it runs a little past today. */
  band: BandPoint[];
  today: string;
}

/** Weigh-ins as dots (errors hollow), the trend as a line, the goal as a band. */
export function WeightChart({ points, band, today }: Props) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const drawn = useTween(1, { from: 0, ms: 400 });
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const height = 220;
  const pad = { l: 34, r: 6, t: 10, b: 24 };
  const from = Math.min(dayOf(first.date), dayOf(today) - 14);
  const to = Math.max(dayOf(band.at(-1)?.date ?? today), dayOf(today));
  const values = [...points.flatMap((x) => (x.kg === null || x.outlier ? [x.trend] : [x.kg, x.trend])), ...band.flatMap((b) => [b.low, b.high])];
  const min = Math.floor(Math.min(...values) - 0.3);
  const max = Math.ceil(Math.max(...values) + 0.3);
  const x = (date: string) => pad.l + ((dayOf(date) - from) / (to - from)) * (width - pad.l - pad.r);
  const y = (kg: number) => pad.t + (1 - (Math.min(Math.max(kg, min), max) - min) / (max - min)) * (height - pad.t - pad.b);
  const line = points.slice(0, Math.max(2, Math.ceil(points.length * drawn)));
  const edge = [...band.map((b) => `${x(b.date)},${y(b.high)}`), ...band.map((b) => `${x(b.date)},${y(b.low)}`).reverse()].join(' ');
  const marks = max - min <= 3 ? [min, max] : [min, Math.round((min + max) / 2), max];

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('Weight trend from {from} to {to} kg', { from: num(first.trend), to: num(last.trend) })}
      style={{ height }}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {marks.map((v) => (
            <Line key={`line-${v}`} x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke={p.border} strokeWidth={1} />
          ))}
          {marks.map((v) => (
            <SvgText key={v} x={0} y={y(v) + 4} fontSize={12} fontFamily={chartFont} fill={p.muted}>
              {v}
            </SvgText>
          ))}
          {band.length > 1 ? <Polygon points={edge} fill={p.accent} fillOpacity={0.18 * drawn} /> : null}
          <Line x1={x(today)} x2={x(today)} y1={pad.t} y2={height - pad.b} stroke={p.line} strokeWidth={1} strokeDasharray="2 4" />
          {points.map((pt) =>
            pt.kg === null ? null : (
              <Circle
                key={pt.date}
                cx={x(pt.date)}
                cy={y(pt.kg)}
                r={points.length > 45 ? 2 : 2.6}
                fill={pt.outlier ? 'none' : p.line}
                stroke={pt.outlier ? p.danger : 'none'}
                strokeWidth={1.5}
              />
            ),
          )}
          {line.length > 1 && points.length > 1 ? <Polyline points={line.map((pt) => `${x(pt.date)},${y(pt.trend)}`).join(' ')} fill="none" stroke={p.accent} strokeWidth={2.5} strokeLinejoin="round" /> : null}
          <Circle cx={x(last.date)} cy={y(last.trend)} r={4.5 * drawn} fill={p.accent} stroke={p.bg} strokeWidth={2} />
          {x(today) - x(first.date) > 90 ? (
            <SvgText x={pad.l} y={height - 6} fontSize={12} fontFamily={chartFont} fill={p.muted}>
              {shortDate(first.date)}
            </SvgText>
          ) : null}
          <SvgText x={x(today)} y={height - 6} fontSize={12} fontFamily={chartFont} fill={p.muted} textAnchor={x(today) > width - 24 ? 'end' : 'middle'}>
            {t('Today')}
          </SvgText>
        </Svg>
      ) : null}
    </View>
  );
}

import type { TrendPoint } from '@mizan/core';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { usePalette } from '@/lib/theme';

/** Weigh-ins as dots (outliers hollow), trend as a line. */
export function WeightChart({ points }: { points: TrendPoint[] }) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const height = 180;
  const pad = { l: 34, r: 8, t: 10, b: 18 };
  const values = points.flatMap((x) => (x.kg !== null ? [x.kg, x.trend] : [x.trend]));
  if (points.length < 2 || values.length === 0) return null;
  const min = Math.floor(Math.min(...values) - 0.5);
  const max = Math.ceil(Math.max(...values) + 0.5);
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const trend = points.map((pt, i) => `${x(i)},${y(pt.trend)}`).join(' ');

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityLabel={`Weight trend from ${points[0]?.trend} to ${points.at(-1)?.trend} kg`}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {[min, (min + max) / 2, max].map((v) => (
            <Line key={v} x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke={p.border} strokeWidth={1} />
          ))}
          {[min, max].map((v) => (
            <SvgText key={v} x={2} y={y(v) + 4} fontSize={11} fill={p.muted}>
              {v}
            </SvgText>
          ))}
          {points.map((pt, i) =>
            pt.kg === null ? null : (
              <Circle
                key={pt.date}
                cx={x(i)}
                cy={y(pt.kg)}
                r={3}
                fill={pt.outlier ? 'none' : p.muted}
                stroke={pt.outlier ? p.danger : 'none'}
                strokeWidth={1.5}
              />
            ),
          )}
          <Polyline points={trend} fill="none" stroke={p.accent} strokeWidth={2.5} />
        </Svg>
      ) : null}
    </View>
  );
}

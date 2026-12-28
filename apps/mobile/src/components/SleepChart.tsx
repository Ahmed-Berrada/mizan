import type { SleepWeek } from '@mizan/core';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { useTween } from '@/lib/motion';
import { chartFont, usePalette } from '@/lib/theme';
import { locale, t } from '@/lib/i18n';

export const duration = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;

/** Nights as bars from falling asleep (top) to waking up (bottom): when they line up, the hours are regular. */
export function SleepChart({ week }: { week: SleepWeek }) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const grown = useTween(1, { from: 0, ms: 400 });
  const timed = week.nights.flatMap((n) => (n.night?.bed != null && n.night.wake != null ? [{ bed: n.night.bed, wake: n.night.wake }] : []));
  if (timed.length === 0) return null;

  const height = 170;
  const pad = { l: 40, t: 8, b: 40 };
  const min = Math.min(...timed.map((n) => n.bed)) - 20;
  const max = Math.max(...timed.map((n) => n.wake)) + 20;
  const y = (m: number) => pad.t + ((m - min) / (max - min)) * (height - pad.t - pad.b);
  const step = (width - pad.l) / week.nights.length;
  const hours = Array.from({ length: 9 }, (_, i) => i * 180).filter((m) => m >= min && m <= max);

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={week.nights.map((n) => `${new Date(`${n.date}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long' })}: ${n.night ? duration(n.night.minutes) : t('no data')}`).join(', ')}
      style={{ height }}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {hours.map((m) => (
            <Line key={`line-${m}`} x1={pad.l} x2={width} y1={y(m)} y2={y(m)} stroke={p.border} strokeWidth={1} />
          ))}
          {hours.map((m) => (
            <SvgText key={m} x={0} y={y(m) + 4} fontSize={12} fontFamily={chartFont} fill={p.muted}>
              {`${String((m / 60 + 12) % 24).padStart(2, '0')}:00`}
            </SvgText>
          ))}
          {week.nights.map((n, i) => {
            const centre = pad.l + step * (i + 0.5);
            const night = n.night;
            const top = night?.bed == null ? null : y(night.bed);
            return [
              top !== null && night?.wake != null ? (
                <Rect key={`bar-${n.date}`} x={centre - 5} y={top} width={10} height={Math.max((y(night.wake) - top) * grown, 1)} rx={5} fill={i === week.nights.length - 1 ? p.accent : p.muscle[2]} />
              ) : null,
              <SvgText key={`day-${n.date}`} x={centre} y={height - 22} fontSize={12} fontFamily={chartFont} fill={p.muted} textAnchor="middle">
                {new Date(`${n.date}T12:00:00`).toLocaleDateString(locale(), { weekday: 'narrow' })}
              </SvgText>,
              <SvgText key={`length-${n.date}`} x={centre} y={height - 5} fontSize={12} fontFamily={chartFont} fill={night ? p.text : p.muted} textAnchor="middle">
                {night ? `${Math.floor(night.minutes / 60)}:${String(night.minutes % 60).padStart(2, '0')}` : '–'}
              </SvgText>,
            ];
          })}
        </Svg>
      ) : null}
    </View>
  );
}

import { axisMarks, type CurvePoint } from '@mizan/core';
import { useState } from 'react';
import { Platform, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { amount, dayText } from './measures';
import { t } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { chartFont, usePalette } from '@/lib/theme';

const DAY_MS = 86_400_000;
const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const HEIGHT = 200;
// A sideways drag reads the points, without selecting text; up and down still scrolls the page.
const PAN_Y = (Platform.OS === 'web' ? { touchAction: 'pan-y', userSelect: 'none', cursor: 'pointer' } : {}) as ViewStyle;

interface Props {
  /** At least one, oldest first. */
  points: CurvePoint[];
  /** First day of the axis (YYYY-MM-DD); it ends today. */
  from: string;
  today: string;
  selected: number;
  onSelect: (index: number) => void;
  label: string;
}

/** One dot per session, record sessions ringed; touch or drag to pick one. */
export function CurveChart({ points, from, today, selected, onSelect, label }: Props) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const drawn = useTween(1, { from: 0, ms: 400 });
  const marks = axisMarks(points.map((x) => x.value));
  const min = marks[0]!;
  const max = marks.at(-1)!;
  const pad = { l: 16 + Math.max(...marks.map((m) => amount(m).length)) * 7, r: 10, t: 12, b: 24 };
  const start = dayOf(from);
  const end = Math.max(dayOf(today), start + 1);
  const x = (date: string) => pad.l + ((dayOf(date) - start) / (end - start)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (HEIGHT - pad.t - pad.b);
  const chosen = points[selected];
  const line = points.slice(0, Math.max(2, Math.ceil(points.length * drawn)));
  const r = points.length > 30 ? 2.5 : 4;

  const pick = (e: GestureResponderEvent) => {
    const at = e.nativeEvent.locationX;
    let best = 0;
    points.forEach((point, i) => {
      if (Math.abs(x(point.date) - at) < Math.abs(x(points[best]!.date) - at)) best = i;
    });
    onSelect(best);
  };

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onResponderGrant={pick}
      onResponderMove={pick}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[{ height: HEIGHT }, PAN_Y]}
    >
      {width > 0 ? (
        // Touches land on the frame, so their position is measured from its left edge.
        <View pointerEvents="none">
          <Svg width={width} height={HEIGHT}>
            {marks.map((v) => (
              <Line key={`line-${v}`} x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke={p.border} strokeWidth={1} />
            ))}
            {marks.map((v) => (
              <SvgText key={v} x={0} y={y(v) + 4} fontSize={12} fontFamily={chartFont} fill={p.muted}>
                {amount(v)}
              </SvgText>
            ))}
            {chosen ? <Line x1={x(chosen.date)} x2={x(chosen.date)} y1={pad.t} y2={HEIGHT - pad.b} stroke={p.line} strokeWidth={1} /> : null}
            {points.length > 1 ? <Polyline points={line.map((pt) => `${x(pt.date)},${y(pt.value)}`).join(' ')} fill="none" stroke={p.accent} strokeWidth={2} strokeLinejoin="round" /> : null}
            {points.map((pt, i) => (
              <Circle key={`${pt.workoutId}-${i}`} cx={x(pt.date)} cy={y(pt.value)} r={r * drawn} fill={p.accent} stroke={p.card} strokeWidth={1.5} />
            ))}
            {points.map((pt, i) => (pt.record ? <Circle key={`record-${i}`} cx={x(pt.date)} cy={y(pt.value)} r={r + 3.5} fill="none" stroke={p.text} strokeWidth={1.5} opacity={drawn} /> : null))}
            {chosen ? <Circle cx={x(chosen.date)} cy={y(chosen.value)} r={6} fill={p.accent} stroke={p.text} strokeWidth={2} /> : null}
            <SvgText x={pad.l} y={HEIGHT - 6} fontSize={12} fontFamily={chartFont} fill={p.muted}>
              {dayText(from)}
            </SvgText>
            <SvgText x={width - pad.r} y={HEIGHT - 6} fontSize={12} fontFamily={chartFont} fill={p.muted} textAnchor="end">
              {t('Today')}
            </SvgText>
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

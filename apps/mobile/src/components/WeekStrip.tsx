import { addDays, streakOf, targetsAsOf, weekOf, type Day, type MizanEvent } from '@mizan/core';
import { useMemo, useRef, useState } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Tap } from './Tap';
import { Body, Row } from './ui';
import { locale, t, tn } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { radius, space, usePalette } from '@/lib/theme';

/** From this share of the target, the day counts as filled. */
const FULL = 0.9;
/** A sideways drag this long turns the week. */
const SWIPE = 40;

interface Props {
  events: MizanEvent[];
  days: Map<string, Day>;
  date: string;
  today: string;
  onPick: (date: string) => void;
}

/** The week of the chosen day, how full each day was, and the streak. */
export function WeekStrip({ events, days, date, today, onPick }: Props) {
  const p = usePalette();
  const week = weekOf(date);
  const current = week.includes(today);
  const [showBest, setShowBest] = useState(false);
  const streak = useMemo(
    () => streakOf([...days.values()].filter((d) => d.entries.length).map((d) => d.date), today),
    [days, today],
  );
  const turn = (weeks: number) => {
    const next = addDays(date, weeks * 7);
    if (weeks < 0 || !current) onPick(next > today ? today : next);
  };
  // A sideways drag turns the week; a tap stays with its day.
  const from = useRef<{ x: number; y: number } | null>(null);
  const at = (e: GestureResponderEvent) => {
    const touch = e.nativeEvent.changedTouches[0];
    return touch ? { x: touch.pageX, y: touch.pageY } : null;
  };
  const release = (e: GestureResponderEvent) => {
    const start = from.current;
    const end = at(e);
    from.current = null;
    if (!start || !end) return;
    const dx = end.x - start.x;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > 2 * Math.abs(end.y - start.y)) turn(dx > 0 ? -1 : 1);
  };
  const best = tn(streak.best, 'Best streak: {n} day', 'Best streak: {n} days');
  const shown = !streak.best
    ? t('Log a food to start a streak')
    : showBest || !streak.current
      ? best
      : tn(streak.current, '{n} day in a row', '{n} days in a row');

  const arrow = (label: string, symbol: string, weeks: number, off: boolean) => (
    <Tap accessibilityLabel={label} onPress={() => turn(weeks)} disabled={off} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.sm, borderColor: off ? p.border : p.line, backgroundColor: p.bg }}>
      <Body style={{ color: off ? p.border : p.accentInk, fontSize: 24, lineHeight: 28 }}>{symbol}</Body>
    </Tap>
  );

  return (
    <View style={{ gap: space.xs }}>
      <View onTouchStart={(e) => (from.current = at(e))} onTouchEnd={release} style={[{ flexDirection: 'row', gap: 3 }, { touchAction: 'pan-y' } as object]}>
        {week.map((d) => (
          <DayCell key={d} date={d} today={today} selected={d === date} kcal={days.get(d)?.totals.kcal ?? 0} logged={Boolean(days.get(d)?.entries.length)} target={targetsAsOf(events, d)?.kcal ?? null} onPick={onPick} />
        ))}
      </View>
      <Row style={{ gap: space.sm }}>
        <Tap accessibilityLabel={shown} onPress={() => setShowBest((v) => !v)} disabled={!streak.best} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
          <Body muted style={{ fontSize: 14, textDecorationLine: streak.best ? 'underline' : 'none' }}>{shown}</Body>
        </Tap>
        {arrow(t('Previous week'), '‹', -1, false)}
        {arrow(t('Next week'), '›', 1, current)}
      </Row>
    </View>
  );
}

const SIZE = 28;
const R = 11;
const AROUND = 2 * Math.PI * R;

function DayCell({ date, today, selected, kcal, logged, target, onPick }: { date: string; today: string; selected: boolean; kcal: number; logged: boolean; target: number | null; onPick: (date: string) => void }) {
  const p = usePalette();
  const future = date > today;
  // Without a target there is nothing to fill against: a logged day shows as full.
  const share = !logged ? 0 : target ? Math.min(kcal / target, 1) : 1;
  const drawn = useTween(share, { from: 0 });
  const day = new Date(`${date}T12:00:00`);
  const state = !logged
    ? t('nothing logged')
    : target
      ? t('{kcal} of {target} kcal', { kcal: Math.round(kcal), target })
      : t('{n} kcal', { n: Math.round(kcal) });
  const spoken = [day.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }), ...(date === today ? [t('today')] : []), ...(future ? [] : [state])].join(', ');
  return (
    <Tap
      accessibilityLabel={spoken}
      accessibilityState={{ selected, disabled: future }}
      aria-selected={selected}
      onPress={() => onPick(date)}
      disabled={future}
      style={{ flex: 1 }}
    >
      <View
        style={{
          alignItems: 'center',
          paddingTop: space.sm,
          paddingBottom: selected ? space.sm - 2 : space.sm,
          gap: 2,
          borderRadius: radius.md,
          // The edge says it can be pressed; a heavier one, which day is shown.
          borderWidth: 1,
          borderBottomWidth: selected ? 3 : 1,
          borderColor: selected ? p.accent : future ? 'transparent' : p.line,
          backgroundColor: selected ? p.card : p.bg,
          opacity: future ? 0.35 : 1,
        }}
      >
        <Body muted style={{ fontSize: 13, lineHeight: 16 }}>{day.toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '')}</Body>
        <Body style={{ fontSize: 16, lineHeight: 20, fontWeight: selected || date === today ? '700' : '500', textDecorationLine: date === today ? 'underline' : 'none' }}>{day.getDate()}</Body>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 28 28">
          <Circle cx={14} cy={14} r={R} stroke={p.line} strokeOpacity={0.45} strokeWidth={3} fill="none" />
          {drawn > 0 ? (
            <Circle cx={14} cy={14} r={R} stroke={p.accent} strokeWidth={3} strokeDasharray={`${drawn * AROUND} ${AROUND}`} fill="none" transform="rotate(-90 14 14)" />
          ) : null}
          {logged && share >= FULL ? <Circle cx={14} cy={14} r={5.5} fill={p.accent} /> : null}
        </Svg>
      </View>
    </Tap>
  );
}

import { addDays, buildWorkouts, healthDays, localDate, measuresOn, weeklyVolume, weighIns, workLevels, type EventType, type MizanEvent, type Targets, type Totals } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import { Digits } from './Digits';
import { Milon } from './Milon';
import { MusclePanel } from './MusclePanel';
import { Tap } from './Tap';
import { Body } from './ui';
import { MILON_RATIO } from '@/lib/milon.data';
import { useTween } from '@/lib/motion';
import { space, usePalette } from '@/lib/theme';
import { useEvents } from '@/lib/useEvents';
import { locale, msg, num, t, tn } from '@/lib/i18n';

/** Where each line ends on the body, as a share of the figure's box. */
const ANCHOR = { head: [0.47, 0.06], chest: [0.38, 0.25], belly: [0.46, 0.345], feet: [0.4, 0.965] } as const;

const SPOKEN = {
  kcal: { eaten: msg('{n} kilocalories eaten'), left: msg('{n} kilocalories left'), over: msg('{n} kilocalories over') },
  protein: { eaten: msg('{n} grams of protein eaten'), left: msg('{n} grams of protein left'), over: msg('{n} grams of protein over') },
  carbs: { eaten: msg('{n} grams of carbs eaten'), left: msg('{n} grams of carbs left'), over: msg('{n} grams of carbs over') },
  fat: { eaten: msg('{n} grams of fat eaten'), left: msg('{n} grams of fat left'), over: msg('{n} grams of fat over') },
};

/** Top of each item in the left column, and the height of its line below that top. */
const PLACE = { head: [0, 12], chest: [70, 12], belly: [146, 36], feet: [0, 12] } as const;
type Part = keyof typeof PLACE;
const MIN_HEIGHT = 430;

const WAIST: EventType[] = ['waist'];

interface Props {
  events: MizanEvent[];
  date: string;
  totals: Totals;
  targets: Targets | null;
  /** The events are still being read. */
  loading: boolean;
}

/** The day on a body: each number is tied to the part it changes. */
export function BodyToday({ events, date, totals, targets, loading }: Props) {
  const p = usePalette();
  const width = Math.min(useWindowDimensions().width, 480) - 2 * space.lg;
  const column = Math.round(width * 0.45);
  const figureWidth = Math.round(width * 0.5);
  const figureHeight = Math.round(figureWidth / MILON_RATIO);
  // On a narrow phone the numbers need more room than the man: he keeps his feet on the ground.
  const height = Math.max(figureHeight, MIN_HEIGHT);
  const figureY = height - figureHeight;
  const figureX = width - figureWidth - 10;

  const { data: waists = [], isPending } = useEvents(WAIST);
  const [muscle, setMuscle] = useState<string | null>(null);
  const from = addDays(date, -6);
  const { sleep, sets, kg, workouts, highlight } = useMemo(() => {
    const workouts = buildWorkouts(events);
    const sets = workouts
      .filter((w) => {
        const day = localDate(new Date(w.startedAt));
        return day >= from && day <= date;
      })
      .reduce((n, w) => n + w.sets.filter((s) => !s.warmup && !s.dropOf).length, 0);
    return { sets, workouts, highlight: workLevels(weeklyVolume(workouts, from, date)), sleep: healthDays(events).get(date)?.sleepMinutes ?? null, kg: weighIns(events).findLast((w) => w.date <= date) ?? null };
  }, [events, date, from]);
  const measures = useMemo(() => measuresOn([...events, ...waists], date), [events, waists, date]);

  const left = targets ? targets.kcal - totals.kcal : null;
  const shownLeft = Math.round(useTween(Math.abs(left ?? totals.kcal), { from: 0, ms: 400 }));
  const eaten = useTween(targets ? Math.min(totals.kcal / targets.kcal, 1) : 0, { from: 0 });
  const drawn = useTween(1, { from: 0, ms: 500 });

  const say = (words: (typeof SPOKEN)[keyof typeof SPOKEN], value: number, target: number | undefined) => {
    if (target === undefined) return t(words.eaten, { n: Math.round(value) });
    const gap = Math.round(target - value);
    return t(gap >= 0 ? words.left : words.over, { n: Math.abs(gap) });
  };
  const spoken = [
    say(SPOKEN.kcal, totals.kcal, targets?.kcal),
    say(SPOKEN.protein, totals.protein, targets?.protein),
    say(SPOKEN.carbs, totals.carbs, targets?.carbs),
    say(SPOKEN.fat, totals.fat, targets?.fat),
  ].join(', ');

  const top = (part: Part) => (part === 'feet' ? height - 40 : PLACE[part][0]);
  const parts: Part[] = [...(sleep ? (['head'] as const) : []), 'chest', 'belly', 'feet'];
  const item = (part: Part, children: ReactNode, to: '/progress' | '/train' | '/targets', label?: string) => (
    <Tap accessibilityLabel={label} onPress={() => router.push(to)} style={{ position: 'absolute', left: 0, top: top(part), width: column }}>
      {children}
    </Tap>
  );
  /** A value, then a thin line running to the edge of the column. */
  const lead = (value: string, note: string, accent = false) => (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Body style={{ fontWeight: '600', fontSize: 18, lineHeight: 24 }}>{value}</Body>
        <View style={{ flex: 1, height: 1, backgroundColor: accent ? p.accent : p.line }} />
      </View>
      <Body muted style={{ fontSize: 14, lineHeight: 18 }}>
        {note}
      </Body>
    </>
  );

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ height }}>
        <View style={{ position: 'absolute', left: figureX, top: figureY }}>
          {/* Not before my measures are read: an average man would be loaded for nothing. */}
          {loading || isPending ? null : <Milon {...measures} width={figureWidth} highlight={highlight} onMuscle={setMuscle} />}
        </View>
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 4, backgroundColor: p.border }}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${eaten * 100}%`, backgroundColor: p.accent }} />
        </View>
        <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
          {parts.map((part) => {
            const y = top(part) + PLACE[part][1];
            const [ax, ay] = ANCHOR[part];
            const x = column + (figureX + ax * figureWidth - column) * drawn;
            const endY = y + (figureY + ay * figureHeight - y) * drawn;
            const color = part === 'chest' ? p.accent : p.line;
            return [
              <Polyline key={part} points={`${column},${y} ${x},${endY}`} stroke={color} strokeWidth={1} fill="none" />,
              <Circle key={`${part}-end`} cx={x} cy={endY} r={4.5} fill={p.bg} stroke={color} strokeWidth={2} />,
            ];
          })}
        </Svg>

        {sleep ? item('head', lead(`${Math.floor(sleep / 60)} h ${String(sleep % 60).padStart(2, '0')}`, t('of sleep')), '/progress') : null}
        {item('chest', lead(sets ? tn(sets, '{n} set', '{n} sets') : t('Train'), sets ? t('in 7 days') : t('nothing in 7 days'), true), '/train')}
        {item(
          'belly',
          <View style={{ gap: space.md }}>
            <View>
              <View style={{ height: 72, justifyContent: 'center' }}>
                <Digits text={String(shownLeft)} height={64} maxWidth={column - 8} label={String(Math.abs(left ?? totals.kcal))} />
              </View>
              <Body>{left === null ? t('kcal eaten') : left >= 0 ? t('kcal left') : t('kcal over')}</Body>
              {targets ? <Body muted>{t('of {n}', { n: targets.kcal.toLocaleString(locale()) })}</Body> : null}
            </View>
            <Macro name={t('Protein')} value={totals.protein} target={targets?.protein ?? null} />
            <Macro name={t('Carbs')} value={totals.carbs} target={targets?.carbs ?? null} />
            <Macro name={t('Fat')} value={totals.fat} target={targets?.fat ?? null} />
          </View>,
          '/targets',
          t('{spoken}. Edit targets', { spoken }),
        )}
        {item('feet', lead(kg ? `${num(kg.kg)} kg` : t('Weigh in'), kg ? (kg.date === date ? t('today') : new Date(`${kg.date}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })) : t('no weigh-in yet')), '/progress')}
      </View>
      {muscle ? (
        <MusclePanel muscle={muscle} workouts={workouts} from={from} to={date} onClose={() => setMuscle(null)} />
      ) : (
        <Body muted style={{ fontSize: 14, lineHeight: 18 }}>
          {measures.heightCm && measures.weightKg
            ? t('Drag to turn him, touch a muscle to see its week. His build is an estimate.')
            : t('Drag to turn him, touch a muscle to see its week. With your height and weight, he takes your build.')}
        </Body>
      )}
    </View>
  );
}

function Macro({ name, value, target }: { name: string; value: number; target: number | null }) {
  const p = usePalette();
  const share = useTween(target ? Math.min(value / target, 1) : 0, { from: 0 });
  const left = target === null ? null : Math.round(target - value);
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Body style={{ fontSize: 14, lineHeight: 18 }}>{name}</Body>
        <Body muted style={{ fontSize: 14, lineHeight: 18 }}>
          {left === null ? t('{n} g', { n: Math.round(value) }) : left >= 0 ? t('{n} g left', { n: left }) : t('{n} g over', { n: -left })}
        </Body>
      </View>
      <View style={{ height: 3, backgroundColor: p.border }}>
        <View style={{ width: `${share * 100}%`, height: 3, backgroundColor: p.text }} />
      </View>
    </View>
  );
}

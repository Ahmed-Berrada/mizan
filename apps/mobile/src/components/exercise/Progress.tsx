import {
  BODYWEIGHT_MEASURES,
  curvePoints,
  inPeriod,
  isBodyweight,
  LOADED_MEASURES,
  localDate,
  periodStart,
  personalRecords,
  CURVE_PERIODS,
  type CurveMeasure,
  type CurvePeriod,
  type ExerciseSession,
} from '@mizan/core';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CurveChart } from './CurveChart';
import { amount, dayText, MEASURE_NAME, measured, PERIOD_NAME } from './measures';
import { Segmented } from './Segmented';
import { TextAction } from '@/components/TextAction';
import { Body, Card, Row, Section } from '@/components/ui';
import { loadCurve, saveCurve, type CurveChoice } from '@/lib/curve';
import { num, t } from '@/lib/i18n';
import { radius, space, usePalette } from '@/lib/theme';

const OVER: Record<CurvePeriod, () => string> = {
  '1w': () => t('over 1 week'),
  '1m': () => t('over 1 month'),
  '3m': () => t('over 3 months'),
  '1y': () => t('over 1 year'),
  all: () => t('since the first session'),
};

interface TileData {
  measure: CurveMeasure;
  title: string;
  value: string;
  detail?: string;
  date: string;
}

function Tile({ tile, selected, onPress }: { tile: TileData; selected: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      aria-selected={selected}
      accessibilityLabel={`${tile.title}: ${tile.value}, ${tile.detail ? `${tile.detail}, ` : ''}${dayText(tile.date)}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexBasis: '45%',
        flexGrow: 1,
        borderWidth: 1,
        borderRadius: radius.md,
        borderColor: selected ? p.accent : p.border,
        backgroundColor: p.card,
        padding: space.md,
        gap: 2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: selected ? p.accentInk : p.muted, fontSize: 13, fontWeight: '600' }}>{tile.title}</Text>
      <Text style={{ color: p.text, fontSize: 24, fontWeight: '600', letterSpacing: -0.4 }}>{tile.value}</Text>
      {tile.detail ? <Text style={{ color: p.muted, fontSize: 13 }}>{tile.detail}</Text> : null}
      <Text style={{ color: p.muted, fontSize: 13 }}>{dayText(tile.date)}</Text>
    </Pressable>
  );
}

/** The curve of one measure over one period, then the records. */
export function Progress({ history }: { history: ExerciseSession[] }) {
  const p = usePalette();
  const today = localDate(new Date());
  const pr = personalRecords(history);
  const bodyweight = isBodyweight(history);
  const measures: CurveMeasure[] = bodyweight ? [...BODYWEIGHT_MEASURES] : [...LOADED_MEASURES, ...(pr.mostReps ? (['maxReps'] as const) : [])];

  const [saved, setSaved] = useState(loadCurve);
  const measure = saved.measure && measures.includes(saved.measure) ? saved.measure : measures[0]!;
  const period = saved.period && CURVE_PERIODS.includes(saved.period) ? saved.period : '3m';
  /** The session being read; the latest one when none was picked. */
  const [picked, setPicked] = useState<string | null>(null);
  const choose = (next: Partial<CurveChoice>) => {
    const choice = { measure, period, ...next };
    saveCurve(choice);
    setSaved(choice);
    setPicked(null);
  };

  const all = curvePoints(history, measure);
  const points = inPeriod(all, today, period);
  const found = points.findIndex((x) => x.workoutId === picked);
  const index = found >= 0 ? found : points.length - 1;
  const point = points[index];
  const first = points[0];
  const last = points.at(-1);
  const over = OVER[period]();
  const change = first && last && points.length > 1 ? Math.round((last.value - first.value) * 100) / 100 : null;
  const changeText =
    change === null
      ? t('One session in this period: no change to show yet.')
      : change === 0
        ? t('No change {over}: {value}.', { over, value: measured(measure, last!.value) })
        : t('{change} {over} ({from} → {to}).', { change: `${change > 0 ? '+' : '−'}${measured(measure, Math.abs(change))}`, over, from: amount(first!.value), to: amount(last!.value) });

  const ofSet = (weightKg: number, reps: number) => t('{kg} kg × {reps}', { kg: num(weightKg), reps });
  const tiles: TileData[] = [];
  if (pr.heaviest) tiles.push({ measure: 'weight', title: t('Heaviest weight'), value: measured('weight', pr.heaviest.weightKg), detail: ofSet(pr.heaviest.weightKg, pr.heaviest.reps), date: pr.heaviest.date });
  if (pr.bestE1rm) tiles.push({ measure: 'e1rm', title: t('Estimated 1RM'), value: measured('e1rm', pr.bestE1rm.value), detail: ofSet(pr.bestE1rm.set.weightKg, pr.bestE1rm.set.reps), date: pr.bestE1rm.set.date });
  if (pr.bestSetVolume) tiles.push({ measure: 'setVolume', title: t('Best set volume'), value: measured('setVolume', pr.bestSetVolume.value), detail: ofSet(pr.bestSetVolume.set.weightKg, pr.bestSetVolume.set.reps), date: pr.bestSetVolume.set.date });
  if (pr.mostVolumeSession) tiles.push({ measure: 'volume', title: t('Best session'), value: measured('volume', pr.mostVolumeSession.volume), detail: t('all sets together'), date: pr.mostVolumeSession.date });
  if (pr.mostReps) tiles.push({ measure: 'maxReps', title: t('Most reps in a set'), value: measured('maxReps', pr.mostReps.reps), detail: bodyweight ? undefined : t('at bodyweight'), date: pr.mostReps.date });
  if (bodyweight && pr.mostTotalReps) tiles.push({ measure: 'reps', title: t('Most reps in a session'), value: measured('reps', pr.mostTotalReps.reps), date: pr.mostTotalReps.date });

  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {measures.map((m) => (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityState={{ selected: m === measure }}
              aria-selected={m === measure}
              onPress={() => choose({ measure: m })}
              style={{ flexGrow: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: m === measure ? p.accent : p.border }}
            >
              <Text style={{ color: m === measure ? p.accentInk : p.text, fontSize: 14, fontWeight: '600' }}>{t(MEASURE_NAME[m])}</Text>
            </Pressable>
          ))}
        </View>
        {point ? (
          <View accessibilityLiveRegion="polite">
            <Text style={{ color: p.text, fontSize: 28, fontWeight: '600', letterSpacing: -0.6 }}>{measured(measure, point.value)}</Text>
            <Body muted>{point.record ? t('{date} · new record', { date: dayText(point.date) }) : dayText(point.date)}</Body>
          </View>
        ) : null}
        {point ? (
          <CurveChart
            key={`${measure}-${period}`}
            points={points}
            from={periodStart(today, period) ?? (first!.date < today ? first!.date : periodStart(today, '1w')!)}
            today={today}
            selected={index}
            onSelect={(i) => setPicked(points[i]!.workoutId)}
            label={`${t(MEASURE_NAME[measure])}. ${changeText}`}
          />
        ) : (
          <View style={{ minHeight: 120, justifyContent: 'center', alignItems: 'center', gap: space.sm }}>
            <Body muted style={{ textAlign: 'center' }}>
              {all.length > 0 ? t('No session in this period.') : measure === 'e1rm' ? t('The 1RM estimate needs a set of 12 reps or fewer.') : t('Nothing to draw yet.')}
            </Body>
            {all.length > 0 ? <TextAction label={t('Show all sessions')} onPress={() => choose({ period: 'all' })} /> : null}
          </View>
        )}
        <Segmented options={CURVE_PERIODS.map((value) => ({ value, label: t(PERIOD_NAME[value]) }))} value={period} onChange={(value) => choose({ period: value })} />
        {point ? <Body>{changeText}</Body> : null}
        {points.some((x) => x.record) ? (
          <Row style={{ gap: space.sm }}>
            <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: p.text, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p.accent }} />
            </View>
            <Body muted style={{ fontSize: 13 }}>{t('Ringed: a new record that day')}</Body>
          </Row>
        ) : null}
      </Card>

      <Section title={t('Records')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {tiles.map((tile) => (
            <Tile
              key={tile.measure}
              tile={tile}
              selected={tile.measure === measure}
              onPress={() => {
                // Show the record itself: widen the period when it is older than what is drawn.
                const start = periodStart(today, period);
                choose({ measure: tile.measure, ...(start !== null && tile.date <= start ? { period: 'all' } : {}) });
                // Two sessions on one day: the better one holds the record.
                const day = curvePoints(history, tile.measure).filter((x) => x.date === tile.date);
                setPicked(day.sort((a, b) => b.value - a.value)[0]?.workoutId ?? null);
              }}
            />
          ))}
        </View>
        {pr.bestE1rm ? <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{t('1RM is the most you could lift once: an estimate from sets of 12 reps or fewer, not a test.')}</Body> : null}
      </Section>
    </View>
  );
}

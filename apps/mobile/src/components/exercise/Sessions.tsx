import { sessionVolume, type ExerciseSession, type WorkoutSet } from '@mizan/core';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { dayText, measured } from './measures';
import { TextAction } from '@/components/TextAction';
import { Body, Card, Row } from '@/components/ui';
import { num, t } from '@/lib/i18n';
import { space, usePalette } from '@/lib/theme';

const PAGE = 10;

/** Working sets in the order done, each drop step right after the set it lightens. */
const rows = (s: ExerciseSession): WorkoutSet[] => s.sets.flatMap((set) => [set, ...(s.drops ?? []).filter((d) => d.dropOf === set.setId)]);

/** Past sessions of one exercise, most recent first, with what I wrote about them. */
export function Sessions({ history, names, notes }: { history: ExerciseSession[]; names: Map<string, string | null>; notes: Map<string, string> }) {
  const p = usePalette();
  const [shown, setShown] = useState(PAGE);
  if (history.length === 0) return <Body muted>{t('No working sets yet.')}</Body>;
  return (
    <View style={{ gap: space.md }}>
      {history.slice(0, shown).map((s) => {
        let number = 0;
        return (
          <Card key={s.workoutId}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Body style={{ fontWeight: '600' }}>{dayText(s.date)}</Body>
              <Body muted numberOfLines={1} style={{ flexShrink: 1 }}>{names.get(s.workoutId) ?? ''}</Body>
            </Row>
            <View style={{ gap: space.xs }}>
              {rows(s).map((x) => {
                if (!x.dropOf) number++;
                return (
                  <Row key={x.setId}>
                    <Text style={{ width: 40, color: p.muted, fontSize: x.dropOf ? 13 : 14 }}>{x.dropOf ? t('drop') : number}</Text>
                    <Body style={{ flex: 1 }}>{t('{kg} kg × {reps}', { kg: num(x.weightKg), reps: x.reps })}</Body>
                    {x.rir === null ? null : <Body muted>{t('RPE {value}', { value: num(Math.max(0, 10 - x.rir)) })}</Body>}
                  </Row>
                );
              })}
            </View>
            {sessionVolume(s) > 0 ? (
              <Body muted style={{ fontSize: 13 }}>
                {s.bestE1rm > 0
                  ? t('Volume {volume} · estimated 1RM {rm}', { volume: measured('volume', sessionVolume(s)), rm: measured('e1rm', s.bestE1rm) })
                  : t('Volume {volume}', { volume: measured('volume', sessionVolume(s)) })}
              </Body>
            ) : null}
            {notes.has(s.workoutId) ? (
              <View style={{ borderLeftWidth: 2, borderLeftColor: p.accent, paddingLeft: space.md }}>
                <Body>{notes.get(s.workoutId)}</Body>
              </View>
            ) : null}
          </Card>
        );
      })}
      {history.length > shown ? <TextAction label={t('Show more sessions')} onPress={() => setShown(shown + PAGE)} /> : null}
    </View>
  );
}

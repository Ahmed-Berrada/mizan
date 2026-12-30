import { addDays, weeklyVolume, workLevels, type Workout } from '@mizan/core';
import { useState } from 'react';
import { View } from 'react-native';

import { BodyMap } from './BodyMap';
import { Chip } from './Chips';
import { MusclePanel } from './MusclePanel';
import { Body, Section } from './ui';
import { num, t } from '@/lib/i18n';
import { space } from '@/lib/theme';

/** What worked in the last 7 days, on Milon; a muscle opens on its exercises. */
export function MuscleWeek({ workouts, today }: { workouts: Workout[]; today: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const from = addDays(today, -6);
  const volume = Object.entries(weeklyVolume(workouts, from, today)).sort((a, b) => b[1] - a[1]);
  const levels = workLevels(Object.fromEntries(volume));
  const at = (strong: boolean) => volume.map(([muscle]) => muscle).filter((muscle) => (levels[muscle] === 3) === strong);
  return (
    <Section title={t('Muscles of the week')}>
      <BodyMap primary={at(true)} secondary={at(false)} label={volume.length ? undefined : t('Milon, from the front and from the back')} />
      {volume.length ? (
        <>
          <Body muted>{t('Hard sets in 7 days. Bright orange: 10 or more. Touch a muscle to see its exercises.')}</Body>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {volume.map(([muscle, sets]) => (
              <Chip key={muscle} label={`${t(muscle)} ${num(sets)}`} selected={open === muscle} onPress={() => setOpen(open === muscle ? null : muscle)} />
            ))}
          </View>
        </>
      ) : (
        <Body muted>{t('No session in the last 7 days: the muscles light up here after one.')}</Body>
      )}
      {open ? <MusclePanel muscle={open} workouts={workouts} from={from} to={today} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}

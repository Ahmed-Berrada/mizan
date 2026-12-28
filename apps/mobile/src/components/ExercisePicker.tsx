import { searchExercises, type Exercise } from '@mizan/core';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Tap } from './Tap';
import { Body, Button, Card, Field } from './ui';
import { FIGURES, figureOf } from '@/lib/figures';
import { space, useScheme } from '@/lib/theme';

/** The movement in small; an empty space keeps the names aligned when there is none. */
function Thumb({ id }: { id: string }) {
  const scheme = useScheme();
  const figure = figureOf(id);
  return figure ? <Image source={FIGURES[figure].still[scheme]} style={THUMB} contentFit="contain" accessible={false} /> : <View style={THUMB} />;
}

const THUMB = { width: 64, height: 48 } as const;

/** Search the exercise library and pick one. */
export function ExercisePicker({ onPick, onCancel }: { onPick: (e: Exercise) => void; onCancel: () => void }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => searchExercises(q, 25), [q]);
  return (
    <Card>
      <Field label="Find an exercise" value={q} onChangeText={setQ} placeholder="squat, bench dumbbell, lats…" autoFocus />
      {results.length === 0 ? <Body muted>No exercise found.</Body> : null}
      {results.map((e) => (
        <Tap key={e.id} onPress={() => onPick(e)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 }}>
          <Thumb id={e.id} />
          <View style={{ flex: 1 }}>
            <Body>{e.name}</Body>
            <Body muted>
              {e.equipment} · {e.primary.join(', ')}
            </Body>
          </View>
        </Tap>
      ))}
      <Button label="Cancel" kind="secondary" onPress={onCancel} />
    </Card>
  );
}

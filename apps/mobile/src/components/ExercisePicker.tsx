import { searchExercises, type Exercise } from '@mizan/core';
import { useMemo, useState } from 'react';
import { Pressable } from 'react-native';

import { Body, Card, Field } from './ui';

/** Search the exercise library and pick one. */
export function ExercisePicker({ onPick }: { onPick: (e: Exercise) => void }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => searchExercises(q, 25), [q]);
  return (
    <Card>
      <Field label="Find an exercise" value={q} onChangeText={setQ} placeholder="squat, bench dumbbell, lats…" autoFocus />
      {results.map((e) => (
        <Pressable key={e.id} onPress={() => onPick(e)} style={{ paddingVertical: 6 }}>
          <Body>{e.name}</Body>
          <Body muted>
            {e.equipment} · {e.primary.join(', ')}
          </Body>
        </Pressable>
      ))}
    </Card>
  );
}

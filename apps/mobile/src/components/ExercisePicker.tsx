import { searchExercises, type Exercise } from '@mizan/core';
import { useMemo, useState } from 'react';
import { Tap } from './Tap';
import { Body, Button, Card, Field } from './ui';

/** Search the exercise library and pick one. */
export function ExercisePicker({ onPick, onCancel }: { onPick: (e: Exercise) => void; onCancel: () => void }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => searchExercises(q, 25), [q]);
  return (
    <Card>
      <Field label="Find an exercise" value={q} onChangeText={setQ} placeholder="squat, bench dumbbell, lats…" autoFocus />
      {results.length === 0 ? <Body muted>No exercise found.</Body> : null}
      {results.map((e) => (
        <Tap key={e.id} onPress={() => onPick(e)} style={{ paddingVertical: 6 }}>
          <Body>{e.name}</Body>
          <Body muted>
            {e.equipment} · {e.primary.join(', ')}
          </Body>
        </Tap>
      ))}
      <Button label="Cancel" kind="secondary" onPress={onCancel} />
    </Card>
  );
}

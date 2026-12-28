import type { PlannedExercise, Routine } from '@mizan/core';
import { useState } from 'react';

import { Body, Button, Field, Screen, Title } from './ui';
import { TextAction } from './TextAction';

interface Props {
  /** The routine followed, when it was one. */
  followed: Routine | null;
  routines: Routine[];
  exercises: PlannedExercise[];
  names: string;
  onAdd: (name: string) => Promise<void>;
  onReplace: (routine: Routine) => Promise<void>;
  onKeep: () => void;
}

/** Asked once, when a free or changed session ends. The workout is already saved. */
export function KeepSession({ followed, routines, exercises, names, onAdd, onReplace, onKeep }: Props) {
  const free = followed ? `${followed.name} 2` : `Session ${routines.length + 1}`;
  const [name, setName] = useState(free);
  const [listing, setListing] = useState(false);
  const others = routines.filter((r) => r.routineId !== followed?.routineId);
  const tooMany = exercises.length > 20;
  return (
    <Screen>
      <Title>Keep this session?</Title>
      <Body muted>Your workout is saved. {names}</Body>
      {tooMany ? <Body muted>A programme session holds 20 exercises: only the first 20 would be kept.</Body> : null}
      <Field label="Name" maxLength={100} value={name} onChangeText={setName} />
      <Button label="Add as a new session" disabled={!name.trim()} onPress={() => onAdd(name.trim())} />
      {followed ? <Button label={`Replace ${followed.name}`} kind="secondary" onPress={() => onReplace(followed)} /> : null}
      {others.length === 0 ? null : listing ? (
        others.map((r) => <Button key={r.routineId} label={`Replace ${r.name}`} kind="secondary" onPress={() => onReplace(r)} />)
      ) : (
        <TextAction label={followed ? 'Replace another session' : 'Replace a session'} onPress={() => setListing(true)} />
      )}
      <Button label="Keep in history only" kind="secondary" onPress={onKeep} />
    </Screen>
  );
}

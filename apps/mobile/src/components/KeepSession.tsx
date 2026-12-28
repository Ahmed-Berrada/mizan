import type { PlannedExercise, Routine } from '@mizan/core';
import { useState } from 'react';

import { Body, Button, Field, Screen, Title } from './ui';
import { TextAction } from './TextAction';
import { t } from '@/lib/i18n';
import { routineName } from '@/lib/names';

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
  const free = followed ? `${routineName(followed.name)} 2` : t('Session {n}', { n: routines.length + 1 });
  const [name, setName] = useState(free);
  const [listing, setListing] = useState(false);
  const others = routines.filter((r) => r.routineId !== followed?.routineId);
  const tooMany = exercises.length > 20;
  return (
    <Screen>
      <Title>{t('Keep this session?')}</Title>
      <Body muted>{t('Your workout is saved. {names}', { names })}</Body>
      {tooMany ? <Body muted>{t('A programme session holds 20 exercises: only the first 20 would be kept.')}</Body> : null}
      <Field label={t('Name')} maxLength={100} value={name} onChangeText={setName} />
      <Button label={t('Add as a new session')} disabled={!name.trim()} onPress={() => onAdd(name.trim())} />
      {followed ? <Button label={t('Replace {name}', { name: routineName(followed.name) })} kind="secondary" onPress={() => onReplace(followed)} /> : null}
      {others.length === 0 ? null : listing ? (
        others.map((r) => <Button key={r.routineId} label={t('Replace {name}', { name: routineName(r.name) })} kind="secondary" onPress={() => onReplace(r)} />)
      ) : (
        <TextAction label={followed ? t('Replace another session') : t('Replace a session')} onPress={() => setListing(true)} />
      )}
      <Button label={t('Keep in history only')} kind="secondary" onPress={onKeep} />
    </Screen>
  );
}

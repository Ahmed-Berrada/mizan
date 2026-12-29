import { exerciseMemo } from '@mizan/core';
import { useCallback, useMemo } from 'react';

import { TRAINING_TYPES } from './training';
import { useEvents, useRecord } from './useEvents';

/** My standing note on an exercise ("seat at 4"), and how to change it; an empty text removes it. */
export function useExerciseMemo(exerciseId: string) {
  const { data: events, isSuccess } = useEvents(TRAINING_TYPES);
  const record = useRecord();
  const memo = useMemo(() => exerciseMemo(events ?? [], exerciseId), [events, exerciseId]);
  const save = useCallback((text: string) => record({ type: 'exercise_memo', payload: { exerciseId, text: text.trim() } }), [record, exerciseId]);
  return { memo, save, ready: isSuccess };
}

import type { EventType, MizanEvent } from '@mizan/core';

export const TRAINING_TYPES: EventType[] = ['workout_set', 'set_delete', 'workout_finish', 'routine', 'routine_delete'];

/** The routine a workout was started from, as noted on its sets, so it can be resumed. */
export function routineOfSets(events: MizanEvent[], workoutId: string): string | null {
  for (const e of events) {
    if (e.type !== 'workout_set' || e.payload.workoutId !== workoutId) continue;
    // Optional field, read loosely so this compiles whether or not core declares it.
    const { routineId } = e.payload as { routineId?: string | null };
    if (routineId) return routineId;
  }
  return null;
}

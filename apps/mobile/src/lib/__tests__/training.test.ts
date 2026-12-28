import type { MizanEvent } from '@mizan/core';

import { routineOfSets } from '../training';

const set = (workoutId: string, routineId?: string) => ({ type: 'workout_set', payload: { workoutId, routineId } }) as unknown as MizanEvent;

it('finds the routine noted on the sets of a workout', () => {
  expect(routineOfSets([set('a'), set('b', 'other'), set('a', 'push')], 'a')).toBe('push');
  expect(routineOfSets([set('a')], 'a')).toBeNull();
});

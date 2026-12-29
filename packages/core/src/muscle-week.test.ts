import { expect, it } from 'vitest';

import type { MizanEvent } from './events';
import { muscleWeek, workLevels } from './muscle-week';
import { buildWorkouts } from './training';

const W = '11111111-1111-4111-8111-111111111111';
let n = 0;
const set = (day: string, exerciseId: string, more: object = {}) =>
  ({
    id: `22222222-2222-4222-8222-${String(++n).padStart(12, '0')}`,
    occurredAt: `2026-03-${day}T12:00:00.000Z`,
    type: 'workout_set',
    payload: { workoutId: W, setId: `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`, exerciseId, weightKg: 50, reps: 10, rir: null, warmup: false, ...more },
  }) as MizanEvent;

it('names the exercises that worked a muscle', () => {
  const workouts = buildWorkouts([set('02', 'Barbell_Squat'), set('02', 'Barbell_Squat'), set('02', 'Barbell_Squat', { warmup: true }), set('02', 'Pushups')]);
  expect(muscleWeek(workouts, 'quadriceps', '2026-03-01', '2026-03-07')).toMatchObject({ sets: 2, exercises: [{ id: 'Barbell_Squat', sets: 2 }] });
  // Helped by the push-ups only: half a set.
  expect(muscleWeek(workouts, 'triceps', '2026-03-01', '2026-03-07')).toMatchObject({ sets: 0.5, exercises: [{ id: 'Pushups' }] });
  expect(muscleWeek(workouts, 'quadriceps', '2026-03-03', '2026-03-09')).toEqual({ sets: 0, exercises: [] });
});

it('grades the work of a week', () => {
  expect(workLevels({ chest: 12, lats: 5, calves: 0.5 })).toEqual({ chest: 3, lats: 2, calves: 1 });
});

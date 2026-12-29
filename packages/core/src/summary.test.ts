import { describe, expect, it } from 'vitest';

import type { MizanEvent } from './events';
import { exerciseNotes, muscleSplit, splitOnMap, workoutHealthOf, workoutSummary } from './summary';
import { buildWorkouts } from './training';

const W = '11111111-1111-4111-8111-111111111111';
let n = 0;
const id = () => `22222222-2222-4222-8222-${String(++n).padStart(12, '0')}`;
const at = (minute: number) => new Date(Date.UTC(2026, 2, 2, 9, minute)).toISOString();
const ev = (minute: number, type: string, payload: object) => ({ id: id(), occurredAt: at(minute), type, payload }) as MizanEvent;
const set = (minute: number, exerciseId: string, more: object = {}) => ev(minute, 'workout_set', { workoutId: W, setId: id(), exerciseId, weightKg: 50, reps: 10, rir: null, warmup: false, ...more });
const finish = (minute: number, more: object = {}) => ev(minute, 'workout_finish', { workoutId: W, name: 'A', routineId: null, ...more });
const first = (events: MizanEvent[]) => buildWorkouts(events)[0]!;

describe('workoutSummary', () => {
  it('counts from the opening of the session to its first finish', () => {
    const w = first([set(10, 'Pushups'), set(40, 'Pushups'), finish(45, { startedAt: at(0) }), finish(300)]);
    expect(workoutSummary(w)).toEqual({ sets: 2, volumeKg: 1000, minutes: 45 });
  });
  it('ignores a finish pressed hours later', () => {
    expect(workoutSummary(first([set(0, 'Pushups'), set(40, 'Pushups'), finish(400)])).minutes).toBe(70);
  });
  it('leaves warm-ups out and counts a drop set once, with all its kilos', () => {
    const head = id();
    const w = first([set(0, 'Pushups', { warmup: true }), set(1, 'Pushups', { setId: head }), set(2, 'Pushups', { dropOf: head, weightKg: 40 })]);
    expect(workoutSummary(w)).toMatchObject({ sets: 1, volumeKg: 900 });
  });
  it('has no duration with one set and nothing else', () => {
    expect(workoutSummary(first([set(0, 'Pushups')])).minutes).toBeNull();
  });
});

describe('muscleSplit', () => {
  it('shares the session between the muscles', () => {
    const split = muscleSplit(first([set(0, 'Barbell_Curl'), set(1, 'Barbell_Curl')]));
    expect(split.map((x) => [x.muscle, x.sets])).toEqual([['biceps', 2], ['forearms', 1]]);
    expect(split.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
    expect(splitOnMap(split).primary).toContain('biceps');
  });
  it('is empty with warm-ups only', () => {
    const split = muscleSplit(first([set(0, 'Barbell_Curl', { warmup: true })]));
    expect(split).toEqual([]);
    expect(splitOnMap(split)).toEqual({ primary: [], secondary: [] });
  });
});

it('keeps the last note, and an empty one removes it', () => {
  const note = (minute: number, exerciseId: string, text: string) => ev(minute, 'exercise_note', { workoutId: W, exerciseId, text });
  expect(exerciseNotes([note(3, 'Pushups', ''), note(1, 'Pushups', 'easy'), note(2, 'Barbell_Curl', 'a'), note(4, 'Barbell_Curl', 'b')], W)).toEqual({ Barbell_Curl: 'b' });
});

it('reads the last measures of the watch', () => {
  const health = (minute: number, averageHr: number) => ev(minute, 'workout_health', { workoutId: W, averageHr, maxHr: 170, activeKcal: 300 });
  expect(workoutHealthOf([health(5, 130), health(1, 120)], W)).toEqual({ averageHr: 130, maxHr: 170, activeKcal: 300 });
  expect(workoutHealthOf([], W)).toBeNull();
});

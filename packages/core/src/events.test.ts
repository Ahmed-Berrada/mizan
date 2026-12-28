import { describe, expect, it } from 'vitest';

import { eventBatchSchema, eventSchema } from './events';

const base = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', occurredAt: '2026-11-30T08:15:00+01:00' };

describe('eventSchema', () => {
  it('accepts a scan and a weight', () => {
    expect(eventSchema.safeParse({ ...base, type: 'scan', payload: { code: '3017620422003', source: 'camera' } }).success).toBe(true);
    expect(eventSchema.safeParse({ ...base, type: 'weight', payload: { kg: 78.4 } }).success).toBe(true);
  });

  it('rejects unknown types, bad barcodes, absurd weights and bad ids', () => {
    expect(eventSchema.safeParse({ ...base, type: 'drop_table', payload: {} }).success).toBe(false);
    expect(eventSchema.safeParse({ ...base, type: 'scan', payload: { code: "1' OR 1=1", source: 'camera' } }).success).toBe(false);
    expect(eventSchema.safeParse({ ...base, type: 'weight', payload: { kg: 4000 } }).success).toBe(false);
    expect(eventSchema.safeParse({ ...base, id: 'nope', type: 'weight', payload: { kg: 70 } }).success).toBe(false);
  });

  it('keeps old events valid and carries the new optional fields', () => {
    const day = { date: '2026-11-30', status: 'complete' };
    const set = { workoutId: base.id, setId: base.id, exerciseId: 'Pushups', weightKg: 0, reps: 10, rir: null, warmup: false };
    const parse = (type: string, payload: object) => eventSchema.parse({ ...base, type, payload }).payload;
    expect(parse('day_status', day)).toEqual(day);
    expect(parse('day_status', { ...day, fasted: true })).toEqual({ ...day, fasted: true });
    expect(parse('workout_set', set)).toEqual(set);
    expect(parse('workout_set', { ...set, routineId: base.id })).toEqual({ ...set, routineId: base.id });
    expect(parse('workout_set', { ...set, routineId: null })).toEqual({ ...set, routineId: null });
  });

  it('caps batch size', () => {
    const event = { ...base, type: 'weight', payload: { kg: 70 } };
    expect(eventBatchSchema.safeParse({ events: [] }).success).toBe(false);
    expect(eventBatchSchema.safeParse({ events: Array(501).fill(event) }).success).toBe(false);
  });
});

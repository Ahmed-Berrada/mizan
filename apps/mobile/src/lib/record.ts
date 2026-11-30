import type { MizanEvent } from '@mizan/core';
import { eventSchema } from '@mizan/core';
import { randomUUID } from 'expo-crypto';

import { addEvent } from './localdb';

type NewEvent = Omit<MizanEvent, 'id' | 'occurredAt'>;

/** Validate and store an event locally; the sync sends it to the server later. */
export async function record(event: NewEvent, at: Date = new Date()): Promise<MizanEvent> {
  const full = eventSchema.parse({ ...event, id: randomUUID(), occurredAt: at.toISOString() });
  await addEvent(full);
  return full;
}

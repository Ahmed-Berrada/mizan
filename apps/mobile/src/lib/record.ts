import type { MizanEvent } from '@mizan/core';
import { eventSchema } from '@mizan/core';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';

import { addEvent } from './localdb';

type NewEvent = Omit<MizanEvent, 'id' | 'occurredAt'>;

/** Validate and store an event locally; the sync sends it to the server later. */
export async function record(event: NewEvent, at: Date = new Date(), id: string = randomUUID()): Promise<MizanEvent> {
  const full = eventSchema.parse({ ...event, id, occurredAt: at.toISOString() });
  await addEvent(full);
  return full;
}

/** Deterministic UUID (v5-style layout) from text, so re-importing the same sample is a no-op. */
export async function stableUuid(text: string): Promise<string> {
  const hex = await digestStringAsync(CryptoDigestAlgorithm.SHA256, text);
  const variant = ((parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

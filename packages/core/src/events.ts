import { z } from 'zod';

/**
 * Everything the phone records is an event with a client-generated id, so syncing is
 * idempotent: sending the same event twice changes nothing. New types are added here and
 * validated identically on the phone and on the server.
 */
const barcode = z.string().regex(/^\d{6,14}$/);

const scan = z.object({
  type: z.literal('scan'),
  payload: z.object({
    code: barcode,
    source: z.enum(['camera', 'search', 'manual']),
  }),
});

const weight = z.object({
  type: z.literal('weight'),
  payload: z.object({ kg: z.number().min(20).max(400) }),
});

export const eventSchema = z
  .object({
    id: z.uuid(),
    occurredAt: z.iso.datetime({ offset: true }),
  })
  .and(z.discriminatedUnion('type', [scan, weight]));

export type MizanEvent = z.infer<typeof eventSchema>;
export type EventType = MizanEvent['type'];

export const MAX_EVENTS_PER_BATCH = 500;

export const eventBatchSchema = z.object({
  events: z.array(eventSchema).min(1).max(MAX_EVENTS_PER_BATCH),
});

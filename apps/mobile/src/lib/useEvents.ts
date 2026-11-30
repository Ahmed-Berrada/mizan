import type { EventType, MizanEvent } from '@mizan/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { eventsOfType } from './localdb';
import { exportToHealth } from './health/sync';
import { record } from './record';

/** All local events of some types (synced and pending), refreshed when the screen gains focus. */
export function useEvents(types: EventType[]) {
  const query = useQuery({
    queryKey: ['events', ...types],
    queryFn: async () => (await eventsOfType(types, undefined, 50_000)) as unknown as MizanEvent[],
  });
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  return query;
}

/** Record an event and refresh every event-based screen. */
export function useRecord() {
  const queryClient = useQueryClient();
  return useCallback(
    async (event: Parameters<typeof record>[0]) => {
      const saved = await record(event);
      void exportToHealth(saved);
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      return saved;
    },
    [queryClient],
  );
}

export const LOG_TYPES: EventType[] = ['food_entry', 'food_entry_delete', 'targets', 'day_status'];

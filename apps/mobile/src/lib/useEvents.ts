import type { EventType, MizanEvent } from '@mizan/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { eventsOfType } from './localdb';
import { exportToHealth } from './health/sync';
import { t } from './i18n';
import { notify } from './notify';
import { record } from './record';

/** All local events of some types (synced and pending), refreshed when the screen gains focus. */
export function useEvents(types: EventType[]) {
  const query = useQuery({
    queryKey: ['events', ...types],
    // The events are on the phone: without this, nothing would be reread while offline.
    networkMode: 'always',
    queryFn: async () => (await eventsOfType(types, undefined, 50_000)) as unknown as MizanEvent[],
  });
  const { refetch, isError } = query;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  useEffect(() => {
    if (isError) notify(t('Couldn’t read the data on this phone.'), 'error');
  }, [isError]);
  return query;
}

/** Record an event and refresh every event-based screen. Rejects when nothing was saved. */
export function useRecord() {
  const queryClient = useQueryClient();
  return useCallback(
    async (event: Parameters<typeof record>[0], at?: Date) => {
      const saved = await record(event, at);
      Promise.resolve(exportToHealth(saved)).catch(() => notify(t('Saved, but not written to the health app.'), 'info'));
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      return saved;
    },
    [queryClient],
  );
}

export const LOG_TYPES: EventType[] = ['food_entry', 'food_entry_delete', 'targets', 'day_status'];

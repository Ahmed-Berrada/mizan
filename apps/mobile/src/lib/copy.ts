import { copyEntries, type Entry, type Meal } from '@mizan/core';
import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useCallback } from 'react';

import { exportToHealth } from './health/sync';
import { t, tn } from './i18n';
import { notify } from './notify';
import { recordAll } from './record';

/** A second press of the same copy this soon is a double tap, not a second helping. */
const REPEAT_MS = 1200;
const recent = new Map<string, number>();

/**
 * Add copies of journal entries to a day (they never replace anything), then offer one Undo that
 * removes exactly those. `where` ends the confirmation: "2 foods added to today".
 */
export function useCopy() {
  const queryClient = useQueryClient();
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ['events'] }), [queryClient]);
  return useCallback(
    async (entries: Pick<Entry, 'entryId' | 'meal' | 'grams' | 'food'>[], to: { date: string; meal?: Meal }, where: string): Promise<boolean> => {
      const key = JSON.stringify([entries.map((e) => [e.entryId, e.grams]), to.date, to.meal]);
      if (!entries.length || Date.now() - (recent.get(key) ?? -REPEAT_MS) < REPEAT_MS) return false;
      recent.set(key, Date.now());

      const payloads = copyEntries(entries, to, randomUUID);
      try {
        // All or nothing: half a day would be hard to spot.
        const saved = await recordAll(payloads.map((payload) => ({ type: 'food_entry' as const, payload })));
        for (const event of saved) Promise.resolve(exportToHealth(event)).catch(() => notify(t('Saved, but not written to the health app.'), 'info'));
      } catch (error) {
        recent.delete(key);
        throw error;
      }
      await refresh();
      notify(tn(payloads.length, '{n} food added to {where}', '{n} foods added to {where}', { where }), 'success', {
        label: t('Undo'),
        run: async () => {
          await recordAll(payloads.map(({ entryId }) => ({ type: 'food_entry_delete' as const, payload: { entryId } })));
          recent.delete(key);
          await refresh();
          notify(t('Copy undone'), 'info');
        },
      });
      return true;
    },
    [refresh],
  );
}

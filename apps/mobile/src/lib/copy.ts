import { copyEntries, type Entry, type Meal } from '@mizan/core';
import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useCallback } from 'react';

import { exportToHealth } from './health/sync';
import { notify } from './notify';
import { record } from './record';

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

      const added: string[] = [];
      const remove = async () => {
        for (const entryId of added) await record({ type: 'food_entry_delete', payload: { entryId } });
      };
      try {
        const start = Date.now();
        for (const [i, payload] of copyEntries(entries, to, randomUUID).entries()) {
          // A millisecond apart, so the copies keep the order of the originals.
          const saved = await record({ type: 'food_entry', payload }, new Date(start + i));
          added.push(payload.entryId);
          Promise.resolve(exportToHealth(saved)).catch(() => notify('Saved, but not written to the health app.', 'info'));
        }
      } catch (error) {
        // All or nothing: half a day would be hard to spot.
        recent.delete(key);
        await remove().catch(() => undefined);
        throw error;
      } finally {
        await refresh();
      }
      notify(`${added.length} ${added.length === 1 ? 'food' : 'foods'} added to ${where}`, 'success', {
        label: 'Undo',
        run: async () => {
          await remove();
          recent.delete(key);
          await refresh();
          notify('Copy undone', 'info');
        },
      });
      return true;
    },
    [refresh],
  );
}

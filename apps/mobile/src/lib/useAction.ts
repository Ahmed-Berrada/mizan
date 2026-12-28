import { useCallback, useState } from 'react';

import { describeError } from './errors';
import { createLock } from './lock';
import { notify } from './notify';

/** Run a button's action: guarded against double presses, and failures are shown. */
export function useAction() {
  const [lock] = useState(() => createLock());
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (task: () => unknown): Promise<void> => {
      try {
        await lock(task, setBusy);
      } catch (error) {
        notify(describeError(error), 'error');
      }
    },
    [lock],
  );
  return { busy, run };
}

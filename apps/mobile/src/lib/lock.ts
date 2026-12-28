/**
 * One asynchronous action at a time: a second press while the first one runs (or just after,
 * while the screen is closing) is ignored. Synchronous actions such as navigation aren't held.
 */
export function createLock(cooldownMs = 400) {
  let held = false;
  return async function run(task: () => unknown, onPending?: (pending: boolean) => void): Promise<boolean> {
    if (held) return false;
    held = true;
    let result: unknown;
    let async = false;
    try {
      result = task();
      async = typeof (result as PromiseLike<unknown> | null | undefined)?.then === 'function';
      if (async) {
        onPending?.(true);
        await result;
      }
      return true;
    } finally {
      if (async) {
        onPending?.(false);
        if (cooldownMs > 0) setTimeout(() => (held = false), cooldownMs);
        else held = false;
      } else {
        held = false;
      }
    }
  };
}

/** Lets one press through, then none for a moment: a double tap must not count twice. */
export function createCooldown(ms: number) {
  let until = 0;
  return (): boolean => {
    if (Date.now() < until) return false;
    until = Date.now() + ms;
    return true;
  };
}

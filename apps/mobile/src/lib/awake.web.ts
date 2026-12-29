import { useEffect } from 'react';

/** Keeps the screen on while it is mounted. The browser lets go when I leave the app: asked again on return. */
export function KeepAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const ask = async () => {
      if (gone || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (gone) await got.release();
        else lock = got;
      } catch {
        // Refused (battery saver, old iOS): the phone sleeps as usual.
      }
    };
    const again = () => void ask();
    again();
    document.addEventListener('visibilitychange', again);
    // iOS may refuse until the page is touched.
    document.addEventListener('pointerdown', again);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', again);
      document.removeEventListener('pointerdown', again);
      void lock?.release().catch(() => undefined);
    };
  }, []);
  return null;
}

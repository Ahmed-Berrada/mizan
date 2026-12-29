import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { describeError } from './errors';
import { notify } from './notify';

/** Saves a text still waiting when its screen closes or the app goes to the background. null = nothing waits. */
export function useSaveOnLeave(waiting: string | null, save: (text: string) => Promise<unknown>): void {
  const latest = useRef({ waiting, save });
  useEffect(() => {
    latest.current = { waiting, save };
  });
  useEffect(() => {
    const flush = () => {
      const { waiting: text, save: keep } = latest.current;
      if (text === null) return;
      latest.current = { waiting: null, save: keep };
      keep(text).catch((error: unknown) => notify(describeError(error), 'error'));
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, []);
}

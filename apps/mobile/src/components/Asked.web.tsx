import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useApi, useConnection } from '@/lib/connection';
import { onAsked, repairPush } from '@/lib/push';

/** Opens the question of a notification tapped while the app is open, and keeps the subscription working. */
export function Asked() {
  const api = useApi();
  const { server } = useConnection();
  const path = usePathname();

  useEffect(
    () =>
      onAsked(({ question, date }) => {
        const to = { pathname: '/ask' as const, params: { question, date } };
        // Two questions in a row must not pile up.
        if (path === '/ask') router.replace(to);
        else router.push(to);
      }),
    [path],
  );

  useEffect(() => {
    if (server !== 'ready') return;
    // Settings shows what is wrong, if anything.
    const repair = () => void repairPush(api).catch(() => undefined);
    repair();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') repair();
    });
    return () => sub.remove();
  }, [api, server]);

  return null;
}

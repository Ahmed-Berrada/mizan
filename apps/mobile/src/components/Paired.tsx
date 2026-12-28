import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { useConnection } from '@/lib/connection';

/** For screens that need the server: an unpaired phone goes to setup instead of crashing. */
export function Paired({ children }: { children: ReactNode }) {
  const { conn } = useConnection();
  return conn ? children : <Redirect href="/setup" />;
}

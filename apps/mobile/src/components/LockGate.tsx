import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';

import { Body, Button, Title } from './ui';
import { lockEnabled } from '@/lib/settings';
import { usePalette } from '@/lib/theme';

/** Re-lock after this long in the background. */
const RELOCK_AFTER_MS = 60_000;

/**
 * Optional biometric lock (Face ID, fingerprint, or the device passcode as fallback). Health
 * data stays hidden until the phone's owner unlocks; the setting lives in Me → Security.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const p = usePalette();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(true);
  const backgroundAt = useRef<number | null>(null);
  // Hide content in the app switcher while the app isn't in front.
  const [hidden, setHidden] = useState(false);

  const unlock = useCallback(async () => {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Mizan' });
    if (result.success) setLocked(false);
  }, []);

  useEffect(() => {
    void lockEnabled().then((on) => {
      setEnabled(on);
      if (on) void unlock();
      else setLocked(false);
    });
  }, [unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (!enabled) return;
      setHidden(state !== 'active');
      if (state === 'background') backgroundAt.current = Date.now();
      if (state === 'active' && backgroundAt.current && Date.now() - backgroundAt.current > RELOCK_AFTER_MS) {
        setLocked(true);
        void unlock();
      }
    });
    return () => sub.remove();
  }, [enabled, unlock]);

  if (enabled === null) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  if (enabled && (locked || hidden)) {
    if (!locked) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }}>
        <Title>Mizan is locked</Title>
        <Body muted>Your health data is hidden until you unlock.</Body>
        <Button label="Unlock" onPress={unlock} />
      </View>
    );
  }
  return <>{children}</>;
}

export async function biometricsReady(): Promise<boolean> {
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
}

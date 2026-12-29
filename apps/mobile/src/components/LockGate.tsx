import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Keyboard, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { Body, Button, Title } from './ui';
import { lockEnabled, setLockEnabled } from '@/lib/settings';
import { usePalette } from '@/lib/theme';
import { t } from '@/lib/i18n';

/** Re-lock after this long in the background. */
const RELOCK_AFTER_MS = 60_000;

/** The mounted gate, told at once when the setting changes. */
let onSettingChange: ((on: boolean) => void) | null = null;

/** Turn the app lock on or off. Use this rather than `setLockEnabled`: it takes effect right away. */
export async function changeLock(on: boolean): Promise<void> {
  await setLockEnabled(on);
  onSettingChange?.(on);
}

/** On iOS modal screens are separate windows' controllers: only a full-window overlay covers them. */
function Cover({ children }: { children?: ReactNode }) {
  const p = usePalette();
  const screen = (
    <View
      testID="lock-cover"
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
      ]}
    >
      {children}
    </View>
  );
  return Platform.OS === 'ios' ? <FullWindowOverlay>{screen}</FullWindowOverlay> : screen;
}

/**
 * Optional biometric lock (Face ID, fingerprint, or the device passcode as fallback). Health
 * data stays hidden until the phone's owner unlocks; the setting lives in Me → Security.
 * The app stays mounted under an opaque cover, so locking never loses what was being typed.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(true);
  // Hide content in the app switcher while the app isn't in front.
  const [hidden, setHidden] = useState(false);
  const backgroundAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: t('Unlock Milon') });
    if (result.success) setLocked(false);
  }, []);

  useEffect(() => {
    lockEnabled()
      // The setting can't be read: assume it's on rather than show health data.
      .catch(() => true)
      .then((on) => {
        setEnabled(on);
        if (on) void unlock();
        else setLocked(false);
      });
    onSettingChange = setEnabled;
    return () => {
      onSettingChange = null;
    };
  }, [unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setHidden(state !== 'active');
      if (state === 'background') backgroundAt.current = Date.now();
      if (state !== 'active') return;
      const since = backgroundAt.current;
      // Forget it, or the prompt's own inactive → active change would lock again right after.
      backgroundAt.current = null;
      if (enabled && since !== null && Date.now() - since > RELOCK_AFTER_MS) {
        setLocked(true);
        void unlock();
      }
    });
    return () => sub.remove();
  }, [enabled, unlock]);

  const asking = enabled === true && locked;
  const covered = enabled === null || asking || (enabled && hidden);

  useEffect(() => {
    if (!covered) return;
    Keyboard.dismiss();
    // The back button must not move the screens underneath.
    if (Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [covered]);

  return (
    <View style={{ flex: 1 }}>
      <View
        testID="lock-content"
        style={{ flex: 1 }}
        pointerEvents={covered ? 'none' : 'auto'}
        aria-hidden={covered}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {covered ? (
        <Cover>
          {asking ? (
            <>
              <Title>{t('Milon is locked')}</Title>
              <Body muted>{t('Your health data is hidden until you unlock.')}</Body>
              <Button label={t('Unlock')} onPress={unlock} />
            </>
          ) : null}
        </Cover>
      ) : null}
    </View>
  );
}

export async function biometricsReady(): Promise<boolean> {
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
}

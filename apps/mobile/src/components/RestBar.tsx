import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tap } from './Tap';
import { space, usePalette } from '@/lib/theme';
import { t } from '@/lib/i18n';

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

interface Props {
  endsAt: number;
  seconds: number;
  /** Seconds added to the end (negative takes some away). */
  onShift: (seconds: number) => void;
  onDone: () => void;
}

/** The rest countdown, pinned under the screen. Based on the end time, not on ticks. */
export function RestBar({ endsAt, seconds, onShift, onDone }: Props) {
  const p = usePalette();
  // Clear of the home indicator.
  const { bottom } = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  useEffect(() => {
    const timer = setTimeout(
      () => {
        // A rest that ran out while the app was away ends without a buzz.
        if (Date.now() - endsAt < 2000) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onDone();
      },
      Math.max(0, endsAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [endsAt, onDone]);

  const action = (label: string, text: string, onPress: () => void) => (
    <Tap accessibilityLabel={label} onPress={onPress} style={styles.action}>
      <Text style={{ color: p.accentInk, fontSize: 16, fontWeight: '600' }}>{text}</Text>
    </Tap>
  );
  return (
    <View style={{ backgroundColor: p.card, paddingBottom: bottom }}>
      <View style={{ height: 2, backgroundColor: p.accent, width: `${Math.min(100, (left / Math.max(seconds, 1)) * 100)}%` }} />
      <View style={styles.bar}>
        <Text accessibilityRole="timer" numberOfLines={1} style={[styles.time, { color: p.text }]}>{t('Rest {time}', { time: clock(left) })}</Text>
        {action(t('15 seconds less rest'), '−15', () => onShift(-15))}
        {action(t('15 seconds more rest'), '+15', () => onShift(15))}
        {action(t('Skip rest'), t('Skip'), onDone)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: '100%', maxWidth: 480, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm },
  time: { flex: 1, fontSize: 22, fontWeight: '500', fontVariant: ['tabular-nums'] },
  action: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});

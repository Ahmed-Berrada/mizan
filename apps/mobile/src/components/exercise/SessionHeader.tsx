import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { clock } from '@/components/RestBar';
import { locale, t, tn } from '@/lib/i18n';
import { space, usePalette } from '@/lib/theme';

import { TextAction } from '@/components/TextAction';

/** "7:05", then "1:02:09". */
const elapsed = (seconds: number) => (seconds < 3600 ? clock(seconds) : `${Math.floor(seconds / 3600)}:${clock(seconds % 3600).padStart(5, '0')}`);

/** The line that stays on top of a running session: time, sets, volume, Finish. */
export function SessionHeader({ since, done, total, volumeKg, onFinish }: { since: number; done: number; total: number; volumeKg: number; /** Absent until a first set is logged. */ onFinish?: () => unknown }) {
  const p = usePalette();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: p.border }}>
      <View style={styles.line}>
        <Text style={[styles.time, { color: p.text }]}>{elapsed(Math.max(0, Math.floor((now - since) / 1000)))}</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.small, { color: p.muted }]}>{tn(done, '{n} set of {total}', '{n} sets of {total}', { total })}</Text>
          <Text style={[styles.small, { color: p.muted }]}>{`${Math.round(volumeKg).toLocaleString(locale())} kg`}</Text>
        </View>
        {onFinish ? <TextAction label={t('Finish workout')} text={t('Finish')} onPress={onFinish} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { width: '100%', maxWidth: 480, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: 64 },
  time: { fontSize: 32, fontWeight: '600', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  small: { fontSize: 14, lineHeight: 19, fontVariant: ['tabular-nums'] },
});

import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Tap } from './Tap';
import { useConnection } from '@/lib/connection';
import { t, tn } from '@/lib/i18n';
import { radius, space, usePalette } from '@/lib/theme';

/** Says that the server can't take anything now, and what waits for it. */
export function ServerBanner() {
  const { server, pending } = useConnection();
  const p = usePalette();
  if (server !== 'locked' && server !== 'unreachable') return null;
  const text = { color: p.warningText };
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: p.warning, paddingHorizontal: space.lg, paddingVertical: space.sm }}
    >
      <View style={{ flex: 1 }}>
        <Text style={[text, { fontSize: 16, fontWeight: '700' }]}>{server === 'locked' ? t('Server locked') : t('Server unreachable')}</Text>
        <Text style={[text, { fontSize: 14 }]}>
          {pending ? tn(pending, '{n} entry waiting to be sent.', '{n} entries waiting to be sent.', { n: pending }) : t('Nothing is waiting to be sent.')}
        </Text>
      </View>
      {server === 'locked' ? (
        <Tap onPress={() => router.push('/unlock')} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.sm, backgroundColor: p.warningText }}>
          <Text style={{ color: p.warning, fontWeight: '700', fontSize: 15 }}>{t('Unlock')}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

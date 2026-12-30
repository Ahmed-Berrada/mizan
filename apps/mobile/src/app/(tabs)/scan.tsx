import { useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { Notices } from '@/components/Notices';
import { ScanSheet } from '@/components/ScanSheet';
import { Scanner } from '@/components/Scanner';
import { ServerBanner } from '@/components/ServerBanner';
import { Body, Button, Row, Screen, Title } from '@/components/ui';
import { notify } from '@/lib/notify';
import { useWatch } from '@/lib/useCare';
import { record } from '@/lib/record';
import { radius, space, usePalette } from '@/lib/theme';
import { t } from '@/lib/i18n';

const BARCODE = /^\d{8,14}$/;
/** The other tabs. Logging a food ends on the first one. */
const ELSEWHERE = ['/', '/train', '/progress', '/settings'];

export default function Scan() {
  const p = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [active, setActive] = useState(true);
  const { unread } = useWatch();
  const myProducts = unread.length > 0 ? t('My products ({n})', { n: unread.length }) : t('My products');
  const lastCode = useRef<{ code: string; at: number } | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const sheetOpen = useRef(false);
  const closeSheet = useCallback(() => {
    // The pack is probably still in view: it must leave before the same code opens again.
    if (lastCode.current) lastCode.current.at = Date.now();
    sheetOpen.current = false;
    setSheet(null);
  }, []);

  // Done with this product once I am on another tab; a page opened from the sheet comes back to it.
  const elsewhere = ELSEWHERE.includes(usePathname());
  if (elsewhere && sheet) setSheet(null);
  useEffect(() => {
    if (elsewhere) sheetOpen.current = false;
  }, [elsewhere]);

  // The camera only runs while this tab is visible.
  useFocusEffect(
    useCallback(() => {
      setActive(true);
      // Coming back from a product with the pack still in view must not open it again at once.
      if (lastCode.current) lastCode.current.at = Date.now();
      return () => setActive(false);
    }, []),
  );

  const onScanned = useCallback(async (data: string) => {
    if (!BARCODE.test(data)) return;
    const now = Date.now();
    const same = lastCode.current?.code === data && now - lastCode.current.at < 3000;
    if (same && lastCode.current) lastCode.current.at = now;
    // The camera stays on behind the sheet; nothing else is read until it is closed.
    if (same || sheetOpen.current) return;
    lastCode.current = { code: data, at: now };
    sheetOpen.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await record({ type: 'scan', payload: { code: data, source: 'camera' } });
    } catch {
      notify(t('Couldn’t save this scan in your history.'), 'error');
    }
    setSheet(data);
  }, []);

  // On the web the scanner asks for the camera itself and explains a refusal.
  const web = Platform.OS === 'web';
  if (!web && !permission) return <Screen>{null}</Screen>;

  if (!web && !permission?.granted) {
    return (
      <Screen>
        <Title>{t('Scan')}</Title>
        <Body muted>{t('Milon needs the camera to read barcodes. Nothing is recorded except the barcode.')}</Body>
        {permission?.canAskAgain ? (
          <Button label={t('Allow camera')} onPress={requestPermission} />
        ) : (
          <>
            <Body>{t('Camera access was refused. Allow it for Milon in the system settings.')}</Body>
            <Button label={t('Open settings')} onPress={() => Linking.openSettings()} />
          </>
        )}
        <Button label={t('Search instead')} kind="secondary" onPress={() => router.push('/search')} />
        <Button label={myProducts} kind="secondary" onPress={() => router.push('/care')} />
        <Button label={t('Scan history')} kind="secondary" onPress={() => router.push('/history')} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {active ? (
        <Scanner onCode={(code) => void onScanned(code)} />
      ) : null}
      {sheet ? (
        <ScanSheet key={sheet} code={sheet} onClose={closeSheet} />
      ) : (
        <View style={styles.overlay} pointerEvents="box-none">
          <View style={styles.frame} />
          <Text style={styles.hint}>{t('Point at a barcode')}</Text>
          <View style={[styles.bottom, { backgroundColor: p.card }]}>
            {/* Down here: at the top it would hide what the camera says. */}
            <ServerBanner />
            <Button label={t('Search or type a code')} kind="secondary" onPress={() => router.push('/search')} />
            <Row style={{ gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Button label={myProducts} kind="secondary" onPress={() => router.push('/care')} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label={t('Scan history')} kind="secondary" onPress={() => router.push('/history')} />
              </View>
            </Row>
          </View>
        </View>
      )}
      <Notices />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  frame: { width: '78%', aspectRatio: 1.8, borderRadius: radius.lg, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  hint: { color: '#fff', fontSize: 16, fontWeight: '600' },
  bottom: { position: 'absolute', bottom: space.xl, left: space.lg, right: space.lg, borderRadius: radius.md, padding: space.sm, gap: space.sm },
});

import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { Notices } from '@/components/Notices';
import { Body, Button, Screen, Title } from '@/components/ui';
import { notify } from '@/lib/notify';
import { record } from '@/lib/record';
import { radius, space, usePalette } from '@/lib/theme';

const BARCODE = /^\d{8,14}$/;

export default function Scan() {
  const p = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [active, setActive] = useState(true);
  const lastCode = useRef<{ code: string; at: number } | null>(null);

  // The camera only runs while this tab is visible.
  useFocusEffect(
    useCallback(() => {
      setActive(true);
      // Coming back from a product with the pack still in view must not open it again at once.
      if (lastCode.current) lastCode.current.at = Date.now();
      return () => setActive(false);
    }, []),
  );

  const onScanned = useCallback(async ({ data }: BarcodeScanningResult) => {
    if (!BARCODE.test(data)) return;
    const now = Date.now();
    if (lastCode.current && lastCode.current.code === data && now - lastCode.current.at < 3000) return;
    lastCode.current = { code: data, at: now };
    setActive(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await record({ type: 'scan', payload: { code: data, source: 'camera' } });
    } catch {
      notify('Couldn’t save this scan in your history.', 'error');
    }
    router.push({ pathname: '/product/[code]', params: { code: data } });
  }, []);

  if (!permission) return <Screen>{null}</Screen>;

  if (!permission.granted) {
    return (
      <Screen>
        <Title>Scan</Title>
        <Body muted>Mizan needs the camera to read barcodes. Nothing is recorded except the barcode.</Body>
        {permission.canAskAgain ? (
          <Button label="Allow camera" onPress={requestPermission} />
        ) : Platform.OS === 'web' ? (
          <Body>The camera is blocked. Allow it for this site in your browser settings, then reload the page.</Body>
        ) : (
          <>
            <Body>Camera access was refused. Allow it for Mizan in the system settings.</Body>
            <Button label="Open settings" onPress={() => Linking.openSettings()} />
          </>
        )}
        <Button label="Search instead" kind="secondary" onPress={() => router.push('/search')} />
        <Button label="Scan history" kind="secondary" onPress={() => router.push('/history')} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {active ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
          onBarcodeScanned={onScanned}
        />
      ) : null}
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={styles.frame} />
        <Text style={styles.hint}>Point at a barcode</Text>
        <View style={[styles.bottom, { backgroundColor: p.card }]}>
          <Button label="Search by name" kind="secondary" onPress={() => router.push('/search')} />
          <Button label="Scan history" kind="secondary" onPress={() => router.push('/history')} />
        </View>
      </View>
      <Notices />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  frame: { width: '78%', aspectRatio: 1.8, borderRadius: radius.lg, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  hint: { color: '#fff', fontSize: 16, fontWeight: '600' },
  bottom: { position: 'absolute', bottom: space.xl, left: space.lg, right: space.lg, borderRadius: radius.md, padding: space.sm },
});

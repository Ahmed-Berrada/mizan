import { entryTotals, localDate, mealForTime, type LoggedFood, type Meal } from '@mizan/core';
import { useCameraPermissions } from 'expo-camera';
import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { NumberField } from '@/components/NumberField';
import { Paired } from '@/components/Paired';
import { Scanner } from '@/components/Scanner';
import { Body, Button, Card, Field, Screen, Title } from '@/components/ui';
import { defaultGrams, MEAL_NAME, toLoggedFood } from '@/lib/food';
import { num, t } from '@/lib/i18n';
import { LIMITS } from '@/lib/limits';
import { useTween } from '@/lib/motion';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { recentFoods } from '@/lib/recent';
import { record } from '@/lib/record';
import { radius, space, usePalette } from '@/lib/theme';
import { useEvents, useRecord } from '@/lib/useEvents';
import { useProduct } from '@/lib/useProduct';

const BARCODE = /^\d{8,14}$/;

/** Scan inside a meal: barcode, amount, added, next. */
export default function GuardedMealScan() {
  return (
    <Paired>
      <MealScan />
    </Paired>
  );
}

function MealScan() {
  const params = useLocalSearchParams<{ meal?: Meal; date?: string }>();
  const meal = params.meal ?? mealForTime(new Date());
  const date = params.date ?? localDate(new Date());
  const [code, setCode] = useState<string | null>(null);
  const [added, setAdded] = useState<{ name: string; grams: number; kcal: number } | null>(null);
  const mealName = t(MEAL_NAME[meal]);
  // Back to the add screen when I came from it, rather than a second one.
  const search = () => (router.canDismiss() ? router.dismissTo({ pathname: '/add', params: { meal, date } }) : router.replace({ pathname: '/add', params: { meal, date } }));
  const again = () => {
    setCode(null);
    setAdded(null);
  };

  const scanned = useCallback(async (data: string) => {
    if (!BARCODE.test(data)) return;
    setCode(data);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await record({ type: 'scan', payload: { code: data, source: 'camera' } });
    } catch {
      notify(t('Couldn’t save this scan in your history.'), 'error');
    }
  }, []);

  return (
    <>
      <Stack.Screen options={{ title: t('Scan: {meal}', { meal: mealName }) }} />
      {added ? (
        <Screen>
          <Card>
            <Body style={{ fontWeight: '600', fontSize: 18 }}>{t('Added to {meal}', { meal: mealName })}</Body>
            <Body>{added.name}</Body>
            <Body muted>{t('{g} g · {kcal} kcal', { g: num(added.grams), kcal: added.kcal })}</Body>
          </Card>
          <Button label={t('Scan another')} onPress={again} />
          <Button label={t('Done')} kind="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </Screen>
      ) : code ? (
        <Found key={code} code={code} meal={meal} date={date} onAdded={setAdded} onAgain={again} onSearch={search} />
      ) : (
        <Camera onCode={(c) => void scanned(c)} onSearch={search} />
      )}
    </>
  );
}

function Camera({ onCode, onSearch }: { onCode: (code: string) => void; onSearch: () => void }) {
  const p = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(false);
  // On the web the scanner asks for the camera itself and explains a refusal.
  const allowed = Platform.OS === 'web' || permission?.granted;

  if (typing) {
    return (
      <Screen>
        <Field label={t('Barcode number')} value={typed} onChangeText={(v) => setTyped(v.replace(/\D/g, ''))} keyboardType="number-pad" autoFocus maxLength={14} />
        <Button label={t('Find this code')} onPress={() => onCode(typed)} disabled={!BARCODE.test(typed)} />
        <Button label={t('Back to the camera')} kind="secondary" onPress={() => setTyping(false)} />
      </Screen>
    );
  }

  const manual = (
    <>
      <Button label={t('Type the code')} kind="secondary" onPress={() => setTyping(true)} />
      <Button label={t('Search by name')} kind="secondary" onPress={onSearch} />
    </>
  );
  if (!allowed) {
    return (
      <Screen>
        {permission ? <Body muted>{t('Milon needs the camera to read barcodes. Nothing is recorded except the barcode.')}</Body> : null}
        {permission?.canAskAgain ? <Button label={t('Allow camera')} onPress={requestPermission} /> : null}
        {permission && !permission.canAskAgain ? <Button label={t('Open settings')} onPress={() => Linking.openSettings()} /> : null}
        {manual}
      </Screen>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Scanner onCode={onCode} />
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={styles.frame} />
        <Text style={styles.hint}>{t('Point at a barcode')}</Text>
        <View style={[styles.bottom, { backgroundColor: p.card }]}>{manual}</View>
      </View>
    </View>
  );
}

interface FoundProps {
  code: string;
  meal: Meal;
  date: string;
  onAdded: (added: { name: string; grams: number; kcal: number }) => void;
  onAgain: () => void;
  onSearch: () => void;
}

/** What the barcode is, and how much of it. */
function Found({ code, meal, date, onAdded, onAgain, onSearch }: FoundProps) {
  const { data, error, refetch } = useProduct(code);
  const food = useMemo(() => (data?.data ? toLoggedFood(data.data) : null), [data]);
  const { data: events, isPending } = useEvents(['food_entry', 'food_entry_delete']);
  const last = useMemo(() => recentFoods(events ?? [], Infinity).find((r) => r.food.code === food?.code)?.grams, [events, food]);
  const shown = useTween(data || error ? 1 : 0, { from: 0, ms: 250 });

  const others = (
    <>
      <Button label={t('Scan another')} kind="secondary" onPress={onAgain} />
      <Button label={t('Search or quick add')} kind="secondary" onPress={onSearch} />
    </>
  );
  if (error) {
    return (
      <Screen>
        <Body>
          {error.locked
            ? t('The server is locked after a restart.')
            : error.offline
              ? t('Can’t reach the server, and this product isn’t saved on the phone.')
              : t('The server couldn’t load this product.')}
        </Body>
        {error.locked ? <Button label={t('Unlock')} onPress={() => router.push('/unlock')} /> : null}
        <Button label={t('Retry')} onPress={() => refetch()} />
        {others}
      </Screen>
    );
  }
  if (!data || isPending) return <Screen><ActivityIndicator accessibilityLabel={t('Loading')} /></Screen>;
  if (!food) {
    return (
      <Screen>
        <Body>
          {data.data
            ? t('This product has no usable energy value, so it can’t be logged. Use quick add instead.')
            : t('Barcode {code} isn’t in the database yet.', { code })}
        </Body>
        {others}
      </Screen>
    );
  }
  return (
    <Screen>
      <Animated.View style={{ opacity: shown, transform: [{ translateY: (1 - shown) * 16 }], gap: space.xl }}>
        <Portion food={food} start={last ?? defaultGrams(data.data?.product.servingG ?? null)} usual={last !== undefined} meal={meal} date={date} onAdded={onAdded} />
        <Button label={t('Scan another')} kind="secondary" onPress={onAgain} />
      </Animated.View>
    </Screen>
  );
}

function Portion({ food, start, usual, meal, date, onAdded }: { food: LoggedFood; start: number; usual: boolean; meal: Meal; date: string; onAdded: FoundProps['onAdded'] }) {
  const save = useRecord();
  const [grams, setGrams] = useState(num(start));
  const amount = checkNumber(grams, LIMITS.grams).value;
  const totals = amount !== null ? entryTotals({ grams: amount, food }) : null;
  const add = async () => {
    if (amount === null) return;
    await save({ type: 'food_entry', payload: { entryId: randomUUID(), date, meal, grams: amount, food } });
    onAdded({ name: food.name, grams: amount, kcal: Math.round(totals?.kcal ?? 0) });
  };
  return (
    <>
      <View>
        <Title>{food.name}</Title>
        {food.brand ? <Body muted>{food.brand}</Body> : null}
      </View>
      <Card>
        <NumberField label={t('Amount (g or ml)')} rules={LIMITS.grams} value={grams} onChangeText={setGrams} selectTextOnFocus />
        {usual ? <Body muted>{t('The amount you had last time.')}</Body> : null}
        {totals ? (
          <Body>{t('{kcal} kcal · P {protein} g · C {carbs} g · F {fat} g', { kcal: totals.kcal, protein: num(totals.protein), carbs: num(totals.carbs), fat: num(totals.fat) })}</Body>
        ) : null}
        <Button label={t('Add to {meal}', { meal: t(MEAL_NAME[meal]) })} onPress={add} disabled={amount === null} />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  frame: { width: '78%', aspectRatio: 1.8, borderRadius: radius.lg, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  hint: { color: '#fff', fontSize: 16, fontWeight: '600' },
  bottom: { position: 'absolute', bottom: space.xl, left: space.lg, right: space.lg, borderRadius: radius.md, padding: space.sm, gap: space.sm },
});

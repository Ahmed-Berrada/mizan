import { entryTotals, sumTotals, type Entry } from '@mizan/core';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { gramsOf, Portions, Stepper } from './Amount';
import { EntryKcal } from './EntryKcal';
import { Tap } from './Tap';
import { Body, Button, Row } from './ui';
import { isQuick, portionsOf } from '@/lib/food';
import { num, t, tn } from '@/lib/i18n';
import { foodName } from '@/lib/names';
import { space, usePalette } from '@/lib/theme';
import { useSaveOnLeave } from '@/lib/useSaveOnLeave';

interface Props {
  mealName: string;
  entries: Entry[];
  /** The entry whose amount is shown. */
  picked: Entry | null;
  servingG: number | null;
  onPick: (entryId: string | null) => void;
  onGrams: (entry: Entry, grams: number) => Promise<unknown>;
  onRemove: (entry: Entry) => unknown;
  onDone: () => void;
}

/** Under the list, always in reach: the food just added with its amount, the meal so far, and the way out. */
export function MealTray({ mealName, entries, picked, servingG, onPick, onGrams, onRemove, onDone }: Props) {
  const p = usePalette();
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const total = Math.round(sumTotals(entries.map(entryTotals)).kcal);
  const count = tn(entries.length, '{n} food', '{n} foods');
  return (
    <View style={{ backgroundColor: p.card, borderTopWidth: 1, borderTopColor: p.border, paddingBottom: Math.max(bottom, space.md) }}>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md }}>
        {open && entries.length ? (
          <ScrollView style={{ maxHeight: 220 }}>
            {entries.map((e) => (
              <Tap key={e.entryId} accessibilityLabel={t('Change the amount of {name}', { name: foodName(e.food.name) })} onPress={() => { onPick(e.entryId); setOpen(false); }}>
                <Row style={{ minHeight: 44 }}>
                  <Body numberOfLines={1} style={{ flex: 1 }}>{foodName(e.food.name)}</Body>
                  {isQuick(e.food) ? null : <Body muted style={{ fontSize: 14 }}>{num(e.grams)} g</Body>}
                  <EntryKcal entry={e} style={{ fontSize: 14 }} />
                </Row>
              </Tap>
            ))}
          </ScrollView>
        ) : null}
        {picked && !open ? <Picked key={picked.entryId} entry={picked} servingG={servingG} onGrams={onGrams} onRemove={onRemove} /> : null}
        <Row>
          <Tap
            accessibilityLabel={t('{meal}: {count}, {kcal} kcal', { meal: mealName, count, kcal: total })}
            aria-expanded={open}
            disabled={!entries.length}
            onPress={() => setOpen(!open)}
            style={{ flex: 1, minHeight: 48, justifyContent: 'center' }}
          >
            <Body style={{ fontWeight: '600' }}>{num(total)} kcal</Body>
            <Body muted style={{ fontSize: 13 }}>{`${count}${entries.length ? (open ? ' ▾' : ' ▴') : ''}`}</Body>
          </Tap>
          <View style={{ width: 150 }}>
            <Button label={t('Done')} onPress={onDone} />
          </View>
        </Row>
      </View>
    </View>
  );
}

const SAVE_AFTER_MS = 500;

function Picked({ entry, servingG, onGrams, onRemove }: { entry: Entry; servingG: number | null; onGrams: Props['onGrams']; onRemove: Props['onRemove'] }) {
  const p = usePalette();
  const [typed, setTyped] = useState(num(entry.grams));
  const grams = gramsOf(typed);
  const waiting = grams !== null && grams !== entry.grams ? grams : null;
  // Not after removing it: that would bring it back.
  const removed = useRef(false);
  // Saved by itself once I stop changing it, or when the screen closes.
  useEffect(() => {
    if (waiting === null) return;
    const timer = setTimeout(() => {
      if (!removed.current) void onGrams(entry, waiting);
    }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waiting, entry, onGrams]);
  useSaveOnLeave(waiting === null ? null : String(waiting), async (text) => {
    if (!removed.current) await onGrams(entry, Number(text));
  });
  const remove = async () => {
    removed.current = true;
    try {
      await onRemove(entry);
    } catch (error) {
      removed.current = false;
      throw error;
    }
  };

  const name = foodName(entry.food.name);
  const { portions } = portionsOf(entry.food, servingG);
  const code = entry.food.code;
  const quick = isQuick(entry.food);
  return (
    <View style={{ gap: space.sm }}>
      <Row>
        <Tap disabled={!code} accessibilityLabel={t('Details of {name}', { name })} onPress={() => code && router.push({ pathname: '/product/[code]', params: { code } })} style={{ flex: 1 }}>
          <Body numberOfLines={1} style={{ fontWeight: '600' }}>{name}</Body>
        </Tap>
        {grams === null ? <Body style={{ fontWeight: '600' }}>–</Body> : <EntryKcal entry={{ grams, food: entry.food }} style={{ fontWeight: '600' }} />}
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        {quick ? <View /> : <Stepper name={name} value={typed} onChange={setTyped} />}
        <Tap accessibilityLabel={t('Remove {name}', { name })} onPress={remove} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Body style={{ color: p.danger, fontWeight: '600', fontSize: 15 }}>{t('Remove')}</Body>
        </Tap>
      </Row>
      {quick ? null : <Portions portions={portions} value={typed} onChange={setTyped} />}
    </View>
  );
}

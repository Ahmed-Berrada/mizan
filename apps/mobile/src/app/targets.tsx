import { currentTargets, type Targets } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Card, Field, Row, Screen } from '@/components/ui';
import { useEvents, useRecord } from '@/lib/useEvents';

/** Manual targets. The weekly check-in (Progress tab) proposes new ones from real data. */
export default function TargetsScreen() {
  const { data: events = [] } = useEvents(['targets']);
  const current = useMemo(() => currentTargets(events), [events]);
  const save = useRecord();
  return <TargetsForm key={current?.setAt ?? 'none'} current={current} save={save} />;
}

function TargetsForm({ current, save }: { current: Targets | null; save: ReturnType<typeof useRecord> }) {
  const [v, setV] = useState(
    current
      ? { kcal: String(current.kcal), protein: String(current.protein), carbs: String(current.carbs), fat: String(current.fat) }
      : { kcal: '', protein: '', carbs: '', fat: '' },
  );

  const n = { kcal: Number(v.kcal), protein: Number(v.protein), carbs: Number(v.carbs), fat: Number(v.fat) };
  const macroKcal = n.protein * 4 + n.carbs * 4 + n.fat * 9;
  const valid = n.kcal >= 800 && n.kcal <= 6000 && [n.protein, n.carbs, n.fat].every((x) => Number.isInteger(x) && x >= 0);

  return (
    <Screen>
      <Card>
        <Field label="Calories (kcal)" value={v.kcal} onChangeText={(kcal) => setV({ ...v, kcal })} keyboardType="number-pad" />
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="Protein g" value={v.protein} onChangeText={(protein) => setV({ ...v, protein })} keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Carbs g" value={v.carbs} onChangeText={(carbs) => setV({ ...v, carbs })} keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Fat g" value={v.fat} onChangeText={(fat) => setV({ ...v, fat })} keyboardType="number-pad" />
          </View>
        </Row>
        {valid ? <Body muted>Macros add up to {Math.round(macroKcal)} kcal.</Body> : null}
        <Button
          label="Save targets"
          disabled={!valid}
          onPress={async () => {
            await save({ type: 'targets', payload: { ...n, reason: 'manual' } });
            router.back();
          }}
        />
      </Card>
    </Screen>
  );
}

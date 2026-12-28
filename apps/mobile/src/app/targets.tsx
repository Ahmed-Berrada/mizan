import { currentTargets, type Targets } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { NumberField } from '@/components/NumberField';
import { Body, Button, Card, Row, Screen } from '@/components/ui';
import { LIMITS } from '@/lib/limits';
import { macroGapText } from '@/lib/macros';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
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

  const kcal = checkNumber(v.kcal, LIMITS.targetKcal).value;
  const protein = checkNumber(v.protein, LIMITS.targetProtein).value;
  const carbs = checkNumber(v.carbs, LIMITS.targetCarbs).value;
  const fat = checkNumber(v.fat, LIMITS.targetFat).value;
  const valid = kcal !== null && protein !== null && carbs !== null && fat !== null;

  return (
    <Screen>
      <Card>
        <NumberField label="Calories (kcal)" rules={LIMITS.targetKcal} value={v.kcal} onChangeText={(t) => setV({ ...v, kcal: t })} />
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <NumberField label="Protein g" rules={LIMITS.targetProtein} value={v.protein} onChangeText={(t) => setV({ ...v, protein: t })} />
          </View>
          <View style={{ flex: 1 }}>
            <NumberField label="Carbs g" rules={LIMITS.targetCarbs} value={v.carbs} onChangeText={(t) => setV({ ...v, carbs: t })} />
          </View>
          <View style={{ flex: 1 }}>
            <NumberField label="Fat g" rules={LIMITS.targetFat} value={v.fat} onChangeText={(t) => setV({ ...v, fat: t })} />
          </View>
        </Row>
        {valid ? (
          <Body muted>{macroGapText(kcal, protein, carbs, fat)}</Body>
        ) : (
          <Body muted>Fill in calories and all three macros to save.</Body>
        )}
        <Button
          label="Save targets"
          disabled={!valid}
          onPress={async () => {
            if (!valid) return;
            await save({ type: 'targets', payload: { kcal, protein, carbs, fat, reason: 'manual' } });
            notify('Saved');
            router.back();
          }}
        />
      </Card>
    </Screen>
  );
}

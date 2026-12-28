import { latestGoal, latestProfile, type Profile } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Chips } from '@/components/Chips';
import { NumberField } from '@/components/NumberField';
import { Body, Button, Card, Row, Screen, Section } from '@/components/ui';
import { birthYearRules, LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { useEvents, useRecord } from '@/lib/useEvents';

const ACTIVITY = [
  { value: 1.2, label: 'Sedentary' },
  { value: 1.375, label: 'Light' },
  { value: 1.55, label: 'Moderate' },
  { value: 1.725, label: 'Very active' },
];
const RATES = [-0.75, -0.5, -0.25, 0, 0.25];

export default function ProfileScreen() {
  const { data: events = [] } = useEvents(['profile', 'goal']);
  const profile = useMemo(() => latestProfile(events), [events]);
  const goal = useMemo(() => latestGoal(events), [events]);
  return <ProfileForm key={`${JSON.stringify(profile)}:${goal?.ratePerWeekKg}`} profile={profile} rate={goal?.ratePerWeekKg ?? -0.25} />;
}

function ProfileForm({ profile, rate: initialRate }: { profile: Profile | null; rate: number }) {
  const save = useRecord();
  const [sex, setSex] = useState<Profile['sex']>(profile?.sex ?? 'male');
  const [birthYear, setBirthYear] = useState(profile ? String(profile.birthYear) : '');
  const [height, setHeight] = useState(profile ? String(profile.heightCm) : '');
  const [activity, setActivity] = useState(profile?.activity ?? 1.375);
  const [rate, setRate] = useState(initialRate);
  const yearRules = birthYearRules(new Date().getFullYear());
  const year = checkNumber(birthYear, yearRules).value;
  const cm = checkNumber(height, LIMITS.heightCm).value;
  const valid = year !== null && cm !== null;

  return (
    <Screen>
      <Section title="Profile">
        <Card>
          <Chips options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} value={sex} onChange={setSex} />
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <NumberField label="Birth year" rules={yearRules} value={birthYear} onChangeText={setBirthYear} />
            </View>
            <View style={{ flex: 1 }}>
              <NumberField label="Height (cm)" rules={LIMITS.heightCm} value={height} onChangeText={setHeight} />
            </View>
          </Row>
          <Body muted>Activity (only for the first estimate)</Body>
          <Chips options={ACTIVITY} value={activity} onChange={setActivity} />
        </Card>
      </Section>
      <Section title="Goal">
        <Card>
          <Chips options={RATES.map((r) => ({ value: r, label: r === 0 ? 'Maintain' : `${r > 0 ? '+' : ''}${r} kg/wk` }))} value={rate} onChange={setRate} />
          <Body muted>Losing 0.25–0.5 kg a week is easier to sustain and protects muscle.</Body>
        </Card>
      </Section>
      {!valid ? <Body muted>Fill in your birth year and height to save.</Body> : null}
      <Button
        label="Save"
        disabled={!valid}
        onPress={async () => {
          if (year === null || cm === null) return;
          await save({ type: 'profile', payload: { sex, birthYear: year, heightCm: cm, activity } });
          await save({ type: 'goal', payload: { ratePerWeekKg: rate } });
          notify('Saved');
          router.back();
        }}
      />
    </Screen>
  );
}

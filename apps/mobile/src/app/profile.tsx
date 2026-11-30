import { latestGoal, latestProfile, type Profile } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, Card, Field, Row, Screen, Section } from '@/components/ui';
import { useEvents, useRecord } from '@/lib/useEvents';
import { usePalette } from '@/lib/theme';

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

function Chips<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const p = usePalette();
  return (
    <Row style={{ flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Pressable
          key={String(o.value)}
          onPress={() => onChange(o.value)}
          style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: o.value === value ? p.accent : p.border, backgroundColor: o.value === value ? p.accent : 'transparent' }}
        >
          <Text style={{ color: o.value === value ? p.accentText : p.text, fontWeight: '600' }}>{o.label}</Text>
        </Pressable>
      ))}
    </Row>
  );
}

function ProfileForm({ profile, rate: initialRate }: { profile: Profile | null; rate: number }) {
  const save = useRecord();
  const [sex, setSex] = useState<Profile['sex']>(profile?.sex ?? 'male');
  const [birthYear, setBirthYear] = useState(profile ? String(profile.birthYear) : '');
  const [height, setHeight] = useState(profile ? String(profile.heightCm) : '');
  const [activity, setActivity] = useState(profile?.activity ?? 1.375);
  const [rate, setRate] = useState(initialRate);
  const year = Number(birthYear);
  const cm = Number(height);
  const valid = year >= 1900 && year <= new Date().getFullYear() - 10 && cm >= 100 && cm <= 250;

  return (
    <Screen>
      <Section title="Profile">
        <Card>
          <Chips options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} value={sex} onChange={setSex} />
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="Birth year" value={birthYear} onChangeText={setBirthYear} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" />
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
      <Button
        label="Save"
        disabled={!valid}
        onPress={async () => {
          await save({ type: 'profile', payload: { sex, birthYear: year, heightCm: cm, activity } });
          await save({ type: 'goal', payload: { ratePerWeekKg: rate } });
          router.back();
        }}
      />
    </Screen>
  );
}

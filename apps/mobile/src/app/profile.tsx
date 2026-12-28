import { addDays, currentTargets, initialExpenditure, planFor, startingTargets, weeksToTarget, type Goal, type Plan, type Profile } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Chips } from '@/components/Chips';
import { Digits } from '@/components/Digits';
import { NumberField } from '@/components/NumberField';
import { Body, Button, Card, Row, Screen, Section } from '@/components/ui';
import { birthYearRules, LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';
import { locale, msg, num, t, tn } from '@/lib/i18n';

const ACTIVITY = [
  { value: 1.2, label: msg('Sedentary') },
  { value: 1.375, label: msg('Light{activity}') },
  { value: 1.55, label: msg('Moderate') },
  { value: 1.725, label: msg('Very active') },
];

/** A gain is a share of body weight, so it stays lean at any weight; a loss is in kg a week. */
const RATES = [
  { value: 'gain-0.5', label: msg('Gain') },
  { value: 'gain-0.25', label: msg('Gain slowly') },
  { value: 'hold', label: msg('Maintain') },
  { value: 'lose-0.25', label: msg('Lose slowly') },
  { value: 'lose-0.5', label: msg('Lose') },
  { value: 'lose-0.75', label: msg('Lose fast') },
] as const;
type Rate = (typeof RATES)[number]['value'];

function rateOf(goal: Goal | null): Rate {
  if (!goal) return 'gain-0.5';
  if (goal.ratePercent !== undefined) return goal.ratePercent > 0.25 ? 'gain-0.5' : 'gain-0.25';
  const kg = goal.ratePerWeekKg;
  if (kg === 0) return 'hold';
  if (kg > 0) return 'gain-0.25';
  return kg <= -0.75 ? 'lose-0.75' : kg <= -0.5 ? 'lose-0.5' : 'lose-0.25';
}

function goalOf(rate: Rate, kg: number, targetKg: number | null): Goal {
  if (rate === 'hold') return { ratePerWeekKg: 0 };
  const [way, amount] = rate.split('-') as ['gain' | 'lose', string];
  const target = targetKg === null ? {} : { targetKg };
  if (way === 'lose') return { ratePerWeekKg: -Number(amount), ...target };
  const ratePercent = Number(amount);
  return { ratePerWeekKg: Math.min(1, Math.round(kg * ratePercent) / 100), ratePercent, ...target };
}

export default function ProfileScreen() {
  const today = useToday();
  const { data: events = [], isPending } = useEvents([...LOG_TYPES, 'profile', 'goal', 'weight']);
  const plan = useMemo(() => planFor(events, today), [events, today]);
  // A sync that brings another profile or goal restarts the form; its own save doesn't.
  const fresh = JSON.stringify([plan.profile, plan.goal]);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  if (isPending) return <Screen>{null}</Screen>;
  return <ProfileForm key={savingKey ?? fresh} onSaving={() => setSavingKey(fresh)} plan={plan} hasTargets={currentTargets(events) !== null} today={today} />;
}

interface FormProps {
  plan: Plan;
  hasTargets: boolean;
  today: string;
  onSaving: () => void;
}

function ProfileForm({ plan, hasTargets, today, onSaving }: FormProps) {
  const { profile, goal, trendKg, estimate } = plan;
  const save = useRecord();
  const [sex, setSex] = useState<Profile['sex']>(profile?.sex ?? 'male');
  const [birthYear, setBirthYear] = useState(profile ? String(profile.birthYear) : '');
  const [height, setHeight] = useState(profile ? String(profile.heightCm) : '');
  const [activity, setActivity] = useState(profile?.activity ?? 1.55);
  const [weight, setWeight] = useState('');
  const [rate, setRate] = useState<Rate>(rateOf(goal));
  const [target, setTarget] = useState(goal?.targetKg === undefined ? '' : String(goal.targetKg));

  const yearRules = birthYearRules(Number(today.slice(0, 4)));
  const year = checkNumber(birthYear, yearRules).value;
  const cm = checkNumber(height, LIMITS.heightCm).value;
  const typedKg = checkNumber(weight, LIMITS.weighIn).value;
  const kg = trendKg ?? typedKg;
  const targetRules = { ...LIMITS.weighIn, optional: true };
  const targetCheck = checkNumber(target, targetRules);
  const gaining = rate.startsWith('gain');
  const holding = rate === 'hold';
  const targetKg = holding ? null : targetCheck.value;
  const wrongWay = kg !== null && targetKg !== null && (gaining ? targetKg <= kg : targetKg >= kg);

  const next =
    year !== null && cm !== null && kg !== null && (holding || targetCheck.error === null)
      ? { profile: { sex, birthYear: year, heightCm: cm, activity }, goal: goalOf(rate, kg, targetKg), kg }
      : null;
  // My own data beats the formula as soon as it counts.
  const thisYear = Number(today.slice(0, 4));
  const guess = next ? initialExpenditure(next.profile, next.kg, thisYear) : 0;
  const known = estimate.dataWeight > 0 && estimate.kcal ? Math.round(estimate.kcal + (1 - estimate.dataWeight) * (guess - (plan.prior ?? guess))) : guess;
  const targets = next ? startingTargets(next.profile, next.goal, next.kg, thisYear, known) : null;
  const weeks = next && !wrongWay ? weeksToTarget(next.goal, next.kg) : null;
  const goalChanged = !goal || rate !== rateOf(goal) || (targetKg ?? undefined) !== goal.targetKg;
  const setsTargets = !hasTargets || goalChanged;

  const submit = async (withTargets: boolean) => {
    if (!next || !targets) return;
    onSaving();
    if (trendKg === null) await save({ type: 'weight', payload: { kg: Math.round(next.kg * 10) / 10 } });
    await save({ type: 'profile', payload: next.profile });
    if (goalChanged) await save({ type: 'goal', payload: next.goal });
    if (withTargets) await save({ type: 'targets', payload: { ...targets, reason: 'new goal' } });
    notify(t('Saved'));
    router.back();
  };

  return (
    <Screen>
      <Section title={t('Goal')}>
        <Card>
          <Chips options={RATES.map((o) => ({ ...o, label: t(o.label) }))} value={rate} onChange={setRate} />
          <Row style={{ alignItems: 'flex-start' }}>
            {trendKg === null ? (
              <View style={{ flex: 1 }}>
                <NumberField label={t('Weight now (kg)')} rules={LIMITS.weighIn} value={weight} onChangeText={setWeight} />
              </View>
            ) : null}
            {holding ? null : (
              <View style={{ flex: 1 }}>
                <NumberField label={t('Target weight (kg, optional)')} rules={targetRules} value={target} onChangeText={setTarget} />
              </View>
            )}
          </Row>
          {gaining ? <Body muted>{t('{percent} % of your weight a week: enough to build muscle, slow enough to stay lean.', { percent: num(rate === 'gain-0.5' ? '0.5' : '0.25') })}</Body> : null}
          {rate.startsWith('lose') ? <Body muted>{t('Losing 0.25–0.5 kg a week is easier to sustain and protects muscle.')}</Body> : null}
          {wrongWay ? <Body>{t('You’re already there: you’d eat to maintain your weight.')}</Body> : null}
        </Card>
      </Section>

      <Section title={t('Profile')}>
        <Card>
          <Chips options={[{ value: 'male', label: t('Male') }, { value: 'female', label: t('Female') }]} value={sex} onChange={setSex} />
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <NumberField label={t('Birth year')} rules={yearRules} value={birthYear} onChangeText={setBirthYear} />
            </View>
            <View style={{ flex: 1 }}>
              <NumberField label={t('Height (cm)')} rules={LIMITS.heightCm} value={height} onChangeText={setHeight} />
            </View>
          </Row>
          <Body muted>{t('Activity (only for the first estimate)')}</Body>
          <Chips options={ACTIVITY.map((o) => ({ ...o, label: t(o.label, { activity: '' }) }))} value={activity} onChange={setActivity} />
        </Card>
      </Section>

      {targets && setsTargets ? (
        <Card>
          <Digits text={String(targets.kcal)} height={64} />
          <Body>
            {t('kcal a day · {protein} g protein · {carbs} g carbs · {fat} g fat', { protein: targets.protein, carbs: targets.carbs, fat: targets.fat })}
          </Body>
          {weeks ? (
            <Body muted>
              {tn(weeks, '{kg} kg in about {n} week, around {month}. The weekly check-in adjusts it to what the scale says.', '{kg} kg in about {n} weeks, around {month}. The weekly check-in adjusts it to what the scale says.', {
                kg: num(targetKg ?? ''),
                month: new Date(`${addDays(today, weeks * 7)}T12:00:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }),
              })}
            </Body>
          ) : null}
        </Card>
      ) : null}
      {!next ? <Body muted>{t('Fill in your weight, birth year and height to see your calories.')}</Body> : null}
      <Button
        label={setsTargets ? t('Use these targets') : t('Save')}
        disabled={!next}
        onPress={() => submit(setsTargets)}
      />
      {hasTargets && goalChanged ? <Button label={t('Save, keep my targets')} kind="secondary" disabled={!next} onPress={() => submit(false)} /> : null}
    </Screen>
  );
}

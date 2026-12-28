import { TARGET_REASONS, type Proposal, type Review, type Targets } from '@mizan/core';

import { Body, Button, Card, Section } from './ui';
import { notify } from '@/lib/notify';
import type { useRecord } from '@/lib/useEvents';

const longDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

const WHY: Record<Exclude<Proposal['kind'], 'week' | 'maintain'>, string> = {
  too_fast: 'You gained more than 1.5 times your goal two weeks in a row. A little less food keeps the gain lean.',
  cut: 'You held your weight for two weeks after the bulk. A small cut, 0.25 kg a week, would uncover the muscle.',
};
const STOP = {
  weight: 'You reached your target weight. Time to hold it.',
  waist: 'Your waist reached half your height. Time to stop gaining and hold your weight.',
} as const;
const ACTION: Record<Proposal['kind'], string> = {
  week: 'Apply new targets',
  too_fast: 'Eat a little less',
  maintain: 'Switch to maintenance',
  cut: 'Start a small cut',
};

interface Props {
  review: Review;
  current: Targets | null;
  save: ReturnType<typeof useRecord>;
}

/** The weekly check-in. Nothing changes until I tap. */
export function WeeklyReview({ review, current, save }: Props) {
  return (
    <Section title="Weekly check-in">
      <Card>
        <Content review={review} current={current} save={save} />
      </Card>
    </Section>
  );
}

function Content({ review, current, save }: Props) {
  if (review.kind === 'setup') return <Body muted>Set a goal and weigh in to get one every week.</Body>;
  if (review.kind === 'wait') return <Body muted>Next one on {longDate(review.date)}.</Body>;
  if (review.kind === 'missing') {
    return (
      <>
        <Body>Your targets stay as they are: not enough data this week.</Body>
        <Body muted>
          Full days logged: {review.loggedDays} of {review.neededDays}
        </Body>
        <Body muted>{review.weighedIn ? 'Weigh-in: done' : 'Weigh-in: missing'}</Body>
      </>
    );
  }

  const { kind, targets, change, goal, notes, stop } = review;
  const why = kind === 'maintain' ? STOP[stop ?? 'weight'] : kind === 'week' ? null : WHY[kind];
  const same = kind === 'week' && current && (['kcal', 'protein', 'carbs', 'fat'] as const).every((k) => current[k] === targets[k]);
  const apply = async () => {
    if (goal) await save({ type: 'goal', payload: { ratePerWeekKg: goal.ratePerWeekKg } });
    await save({ type: 'targets', payload: { ...targets, reason: TARGET_REASONS[kind] } });
    notify('Saved');
  };
  const stay = async () => {
    if (!current) return;
    const { kcal, protein, carbs, fat } = current;
    await save({ type: 'targets', payload: { kcal, protein, carbs, fat, reason: TARGET_REASONS.stay } });
    notify('Saved');
  };
  if (same) return <Body>Your targets are still right. Nothing to change.</Body>;
  return (
    <>
      {why ? <Body>{why}</Body> : null}
      <Body style={{ fontSize: 22, lineHeight: 28, fontWeight: '600' }}>
        {targets.kcal.toLocaleString('en-US')} kcal a day ({change >= 0 ? '+' : ''}
        {change})
      </Body>
      <Body muted>
        {targets.protein} g protein · {targets.carbs} g carbs · {targets.fat} g fat
      </Body>
      {notes.map((n) => (
        <Body key={n} muted>
          {n}
        </Body>
      ))}
      <Button label={ACTION[kind]} onPress={apply} />
      {kind === 'cut' ? <Button label="Stay at maintenance" kind="secondary" onPress={stay} /> : null}
    </>
  );
}

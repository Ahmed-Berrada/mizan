import {
  dropStepsLeft,
  dropWeights,
  exerciseById,
  exerciseHistory,
  lighterKg,
  platesPerSide,
  prefill,
  suggestNext,
  type PlannedExercise,
  type Workout,
  type WorkoutSet,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { View } from 'react-native';

import { NumberField } from './NumberField';
import { SetHeader, SetRow } from './SetRow';
import { TextAction } from './TextAction';
import { Body, Button, Row } from './ui';
import { Chip } from './Chips';
import { confirm } from '@/lib/confirm';
import { LIMITS } from '@/lib/limits';
import { checkNumber } from '@/lib/number';
import { space } from '@/lib/theme';
import { num, t } from '@/lib/i18n';
import { nameOfExercise } from '@/lib/names';

export type SetInput = Omit<WorkoutSet, 'at' | 'workoutId' | 'routineId'>;
export type Draft = { weight?: string; reps?: string };

const justLogged = (s: WorkoutSet) => Date.now() - Date.parse(s.at) < 800;

interface Props {
  plan: PlannedExercise;
  /** Planned sets of the routine followed, for the progression. */
  routineSets: number | undefined;
  workout: Workout | null;
  history: Workout[];
  drafts: Record<string, Draft>;
  onDraft: (key: string, draft: Draft) => void;
  /** null = normal sets; headId null = asked but not started. */
  drop: { headId: string | null } | null;
  onDrop: (on: boolean) => void;
  onLog: (set: SetInput) => Promise<void>;
  onEdit: (set: SetInput) => Promise<void>;
  onDelete: (setId: string) => Promise<void>;
  onAddSet: () => Promise<void>;
  /** The next set ticked is a warm-up. */
  warmup: boolean;
  onCancelWarmup: () => void;
  /** Whether this exercise is the one to do now (in a superset, only one of the two is). */
  turn: boolean;
  /** A past workout: no planned rows; a forgotten set is added on purpose. */
  finished: boolean;
  /** Back to a warm-up row, when a warm-up is unticked. */
  onWarmup: () => void;
  /** Back into a drop set, when its last step is unticked. headId null = its first step. */
  onReopenDrop: (headId: string | null) => void;
}

/** The set table of one exercise: done sets, the row to tick, then the ones to come. */
export function ExerciseSets({ plan, routineSets, workout, history, drafts, onDraft, drop, onDrop, onLog, onEdit, onDelete, onAddSet, warmup, onCancelWarmup, turn, finished, onWarmup, onReopenDrop }: Props) {
  const exercise = exerciseById(plan.exerciseId);
  const equipment = exercise?.equipment ?? null;
  const name = nameOfExercise(plan.exerciseId);
  const bodyweight = equipment === 'body only';
  const kgRules = { ...LIMITS.setKg, optional: bodyweight };
  const mine = workout?.sets.filter((s) => s.exerciseId === plan.exerciseId) ?? [];
  const hard = mine.filter((s) => !s.warmup && !s.dropOf);
  const past = exerciseHistory(history, plan.exerciseId).filter((s) => s.workoutId !== workout?.workoutId);
  const suggestion = suggestNext(past[0], { repMin: plan.repMin, repMax: plan.repMax, sets: routineSets });
  const [editing, setEditing] = useState<{ set: WorkoutSet; weight: string; reps: string; rir: string; warmup: boolean } | null>(null);

  const [adding, setAdding] = useState(false);

  const stepsLeft = drop?.headId ? dropStepsLeft(workout, drop.headId) : 0;
  const inDrop = !finished && stepsLeft > 0;
  const lastStep = inDrop ? mine.filter((s) => s.setId === drop?.headId || s.dropOf === drop?.headId).at(-1) : undefined;
  const pending = Math.max(0, plan.sets - hard.length);
  const armed = !finished && !warmup && !inDrop && drop !== null && drop.headId === null && pending > 0;

  // The row to tick: a lighter step of the running drop set, else the next planned set.
  // A warm-up keeps its own typed values, so they never fill the working set after it.
  const warmKey = `${plan.exerciseId}:warm:${hard.length}`;
  const key = warmup ? warmKey : `${plan.exerciseId}:${inDrop ? `${drop?.headId}:${stepsLeft}` : hard.length}`;
  const draft = drafts[key] ?? {};
  const filled = lastStep
    ? { weightKg: lighterKg(lastStep.weightKg, equipment), reps: lastStep.reps }
    : prefill(hard.at(-1), suggestion, plan.repMin);
  const weightText = draft.weight ?? (filled.weightKg === null ? (bodyweight ? '0' : '') : String(filled.weightKg));
  const repsText = draft.reps ?? String(filled.reps);
  const kgCheck = checkNumber(weightText, kgRules);
  const kg = kgCheck.value ?? (bodyweight && kgCheck.error === null ? 0 : null);
  const reps = checkNumber(repsText, LIMITS.setReps).value;
  const values = kg !== null && reps !== null ? { weightKg: kg, reps } : null;
  const edit = {
    name,
    onKg: (weight: string) => onDraft(key, { ...draft, weight }),
    onReps: (v: string) => onDraft(key, { ...draft, reps: v }),
    kgError: weightText !== '' && kgCheck.error !== null,
    repsError: reps === null,
  };
  const logNext = async () => {
    if (!values) return;
    const dropOf = inDrop && !warmup && drop?.headId ? { dropOf: drop.headId } : {};
    await onLog({ setId: randomUUID(), exerciseId: plan.exerciseId, ...values, rir: null, warmup, ...dropOf });
    // The typed values are used up: the same row later starts from the suggestion again.
    if (warmup) onDraft(key, {});
    setAdding(false);
  };

  const previous = (i: number) => {
    const s = past[0]?.sets[i];
    return s ? `${num(s.weightKg)}×${s.reps}` : '–';
  };
  const open = (s: WorkoutSet) =>
    setEditing(editing?.set.setId === s.setId ? null : { set: s, weight: String(s.weightKg), reps: String(s.reps), rir: s.rir === null ? '' : String(s.rir), warmup: s.warmup });

  // Unticking the last set takes it back, its numbers ready again. Older ones are edited.
  const untick = async (s: WorkoutSet) => {
    const hasSteps = mine.some((x) => x.dropOf === s.setId);
    if (s.setId !== mine.at(-1)?.setId || hasSteps) return open(s);
    // A double tap on the tick must not log the set and take it back.
    if (justLogged(s)) return;
    const index = s.dropOf ? `${s.dropOf}:${dropStepsLeft(workout, s.dropOf) + 1}` : s.warmup ? `warm:${hard.length}` : hard.length - 1;
    onDraft(`${plan.exerciseId}:${index}`, { weight: String(s.weightKg), reps: String(s.reps) });
    await onDelete(s.setId);
    if (s.warmup) onWarmup();
    else if (s.dropOf) onReopenDrop(s.dropOf);
    else if (drop?.headId === s.setId) onReopenDrop(null);
  };

  let count = 0;
  const logged = mine.map((s) => {
    const index = s.warmup || s.dropOf ? null : count++;
    const number = s.warmup ? t('W') : s.dropOf ? '↓' : String(count);
    const what = `${num(s.weightKg)} kg × ${s.reps}`;
    return (
      <View key={s.setId}>
        <SetRow
          number={number}
          previous={index === null ? '' : previous(index)}
          kg={num(s.weightKg)}
          reps={String(s.reps)}
          done
          tickLabel={finished ? t('Set {n} done, {name}', { n: number, name }) : t('Untick set {n}, {name}', { n: number, name })}
          onTick={finished ? () => open(s) : () => untick(s)}
          onOpen={() => open(s)}
          openLabel={t('Edit set {n}: {set}', { n: number, set: s.rir === null ? what : `${what} @ RIR ${s.rir}` })}
        />
        {editing?.set.setId === s.setId ? editor(editing) : null}
      </View>
    );
  });

  function editor(e: NonNullable<typeof editing>) {
    const weight = checkNumber(e.weight, kgRules);
    const newKg = weight.value ?? (bodyweight && weight.error === null ? 0 : null);
    const newReps = checkNumber(e.reps, LIMITS.setReps).value;
    const rir = checkNumber(e.rir, LIMITS.setRir);
    return (
      <View style={{ gap: space.sm, paddingVertical: space.sm }}>
        <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ flex: 1.2 }}>
            <NumberField label={t('Weight kg')} rules={kgRules} value={e.weight} onChangeText={(v) => setEditing({ ...e, weight: v })} />
          </View>
          <View style={{ flex: 1 }}>
            <NumberField label={t('Reps done')} rules={LIMITS.setReps} value={e.reps} onChangeText={(v) => setEditing({ ...e, reps: v })} />
          </View>
          <View style={{ flex: 1 }}>
            <NumberField label="RIR" rules={LIMITS.setRir} value={e.rir} onChangeText={(v) => setEditing({ ...e, rir: v })} />
          </View>
        </Row>
        <Body muted>{t('RIR: reps you still had in you. Optional.')}</Body>
        {e.set.dropOf || mine.some((x) => x.dropOf === e.set.setId) ? null : (
          <Row>
            <Chip label={t('Warm-up')} selected={e.warmup} onPress={() => setEditing({ ...e, warmup: !e.warmup })} />
          </Row>
        )}
        <Button
          label={t('Save set')}
          disabled={newKg === null || newReps === null || rir.error !== null}
          onPress={async () => {
            if (newKg === null || newReps === null) return;
            const { setId, exerciseId, dropOf } = e.set;
            await onEdit({ setId, exerciseId, weightKg: newKg, reps: newReps, rir: e.warmup ? null : rir.value, warmup: e.warmup, ...(dropOf ? { dropOf } : {}) });
            setEditing(null);
          }}
        />
        <Row style={{ justifyContent: 'space-between' }}>
          <TextAction
            label={t('Delete set')}
            danger
            onPress={async () => {
              if (!(await confirm(t('Delete set?'), t('{name}, {kg} kg × {reps} will be removed.', { name, kg: num(e.set.weightKg), reps: e.set.reps }), t('Delete')))) return;
              await onDelete(e.set.setId);
              setEditing(null);
            }}
          />
          <TextAction label={t('Cancel')} onPress={() => setEditing(null)} />
        </Row>
      </View>
    );
  }

  // Lighter steps still to show under the row to tick.
  const stepPreview = inDrop ? dropWeights(kg ?? filled.weightKg ?? 0, equipment).slice(1, stepsLeft) : armed ? dropWeights(kg ?? 0, equipment).slice(1) : [];
  const rows = finished ? (adding ? 1 : 0) : inDrop ? 1 : warmup ? pending + 1 : pending;
  const plates = equipment === 'barbell' && kg !== null && kg >= 20 && (rows > 0) ? platesPerSide(kg) : null;

  return (
    <View style={{ gap: space.xs }}>
      {/* Stays after the first set: a line that vanishes would move the next tick under the finger. */}
      {suggestion && !finished ? <Body muted style={{ fontSize: 13 }}>{suggestion.reason}</Body> : null}
      <SetHeader />
      {logged}
      {Array.from({ length: rows }, (_, i) => {
        const index = hard.length + i - (warmup && i > 0 ? 1 : 0);
        const next = i === 0;
        const number = inDrop ? '↓' : warmup && next ? t('W') : String(index + 1);
        return (
          <View key={`todo-${inDrop ? stepsLeft : i}`}>
            <SetRow
              number={number}
              previous={inDrop || (warmup && next) ? '' : previous(index)}
              kg={next ? weightText : num(weightText || '–')}
              reps={repsText}
              edit={next ? edit : undefined}
              done={false}
              quiet={!turn}
              tickLabel={next ? (inDrop ? t('Log drop step, {name}', { name }) : warmup ? t('Log warm-up, {name}', { name }) : t('Log set {n}, {name}', { n: number, name })) : t('Set {n} to come', { n: number })}
              onTick={next && values ? logNext : undefined}
            />
            {next
              ? stepPreview.map((w, j) => (
                  <SetRow key={j} number="↓" previous="" kg={num(w)} reps={repsText} done={false} tickLabel={t('Drop step {n} to come', { n: j + 2 })} />
                ))
              : null}
          </View>
        );
      })}
      {plates && plates.plates.length > 0 ? (
        <Body muted style={{ fontSize: 13 }}>
          {t('Per side: {plates}', { plates: plates.plates.map((x) => num(x)).join(' + ') })}
          {plates.rest ? ` ${t('(+{kg} kg unmatched)', { kg: num(plates.rest) })}` : ''}
        </Body>
      ) : null}
      {finished ? (
        <TextAction label={adding ? t('Cancel the forgotten set, {name}', { name }) : t('Add a forgotten set, {name}', { name })} text={adding ? t('Cancel') : t('Add a forgotten set')} onPress={() => setAdding(!adding)} />
      ) : (
        <Row style={{ justifyContent: 'space-between' }}>
          <TextAction label={t('Add set, {name}', { name })} text={t('Add set')} disabled={Math.max(plan.sets, hard.length) >= 10} onPress={onAddSet} />
          {warmup ? (
            <TextAction label={t('No warm-up, {name}', { name })} text={t('No warm-up')} onPress={onCancelWarmup} />
          ) : inDrop ? (
            <TextAction label={t('Stop the drop set here')} text={t('Stop here')} onPress={() => onDrop(false)} />
          ) : armed ? (
            <TextAction label={t('Normal set, {name}', { name })} text={t('Normal set')} onPress={() => onDrop(false)} />
          ) : pending > 0 ? (
            <TextAction label={t('Drop set, {name}', { name })} text={t('Drop set')} onPress={() => onDrop(true)} />
          ) : null}
        </Row>
      )}
    </View>
  );
}

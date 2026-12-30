import {
  dropStepsLeft,
  dropWeights,
  exerciseById,
  exerciseHistory,
  lighterKg,
  platesPerSide,
  prefill,
  RPE_CHOICES,
  rpeOf,
  suggestNext,
  type PlannedExercise,
  type Workout,
  type WorkoutSet,
} from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { useRef, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Appear } from './Appear';
import { Chip } from './Chips';
import { SetHeader, SetRow, type Typed } from './SetRow';
import { Tap } from './Tap';
import { TextAction } from '@/components/TextAction';
import { Body, Row } from './ui';
import { describeError } from '@/lib/errors';
import { num, t } from '@/lib/i18n';
import { LIMITS } from '@/lib/limits';
import { nameOfExercise } from '@/lib/names';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { radius, space, usePalette } from '@/lib/theme';

export type SetInput = Omit<WorkoutSet, 'at' | 'workoutId' | 'routineId'>;
/** What I typed in a row before ticking it. */
export type Draft = { weight?: string; reps?: string; rir?: number | null };

const MAX_SETS = 10;
const justLogged = (s: WorkoutSet) => Date.now() - Date.parse(s.at) < 800;

interface Props {
  plan: PlannedExercise;
  /** Planned sets of the routine followed, for the progression. */
  routineSets: number | undefined;
  workout: Workout | null;
  history: Workout[];
  drafts: Record<string, Draft>;
  onDrafts: (change: Record<string, Draft>) => void;
  /** null = normal sets; headId null = asked but not started. */
  drop: { headId: string | null } | null;
  onDrop: (on: boolean) => void;
  onLog: (set: SetInput) => Promise<void>;
  /** Several sets ticked at once. */
  onLogAll: (sets: SetInput[]) => Promise<void>;
  onEdit: (set: SetInput) => Promise<void>;
  onDelete: (setId: string) => Promise<void>;
  /** Another planned number of sets. */
  onSets: (sets: number) => Promise<void>;
  /** The next set ticked is a warm-up. */
  warmup: boolean;
  onWarmup: (on: boolean) => void;
  /** Whether this exercise is the one to do now (in a superset, only one of the two is). */
  turn: boolean;
  /** A past workout: no planned rows; a forgotten set is added on purpose. */
  finished: boolean;
  /** Whether effort is noted. */
  rpe: boolean;
  /** Back into a drop set, when its last step is unticked. headId null = its first step. */
  onReopenDrop: (headId: string | null) => void;
}

/** The set table of one exercise: done sets, then the ones to come. Every value can be typed in place. */
export function ExerciseSets({ plan, routineSets, workout, history, drafts, onDrafts, drop, onDrop, onLog, onLogAll, onEdit, onDelete, onSets, warmup, onWarmup, turn, finished, rpe, onReopenDrop }: Props) {
  const p = usePalette();
  const id = plan.exerciseId;
  const equipment = exerciseById(id)?.equipment ?? null;
  const name = nameOfExercise(id);
  const bodyweight = equipment === 'body only';
  const kgRules = { ...LIMITS.setKg, optional: bodyweight };
  const mine = workout?.sets.filter((s) => s.exerciseId === id) ?? [];
  const hard = mine.filter((s) => !s.warmup && !s.dropOf);
  const past = exerciseHistory(history, id).filter((s) => s.workoutId !== workout?.workoutId);
  const suggestion = suggestNext(past[0], { repMin: plan.repMin, repMax: plan.repMax, sets: routineSets });
  /** The row whose actions or effort are open: one at a time. */
  const [open, setOpen] = useState<{ row: string; what: 'set' | 'rpe' } | null>(null);
  const [adding, setAdding] = useState(false);
  const toggle = (row: string, what: 'set' | 'rpe') => setOpen(open?.row === row && open.what === what ? null : { row, what });
  const isOpen = (row: string, what: 'set' | 'rpe') => open?.row === row && open.what === what;

  const read = (weight: string, reps: string) => {
    const w = checkNumber(weight, kgRules);
    const kg = w.value ?? (bodyweight && w.error === null ? 0 : null);
    const r = checkNumber(reps, LIMITS.setReps).value;
    return { kg, reps: r, kgError: weight !== '' && kg === null };
  };

  const stepsLeft = drop?.headId ? dropStepsLeft(workout, drop.headId) : 0;
  const inDrop = !finished && stepsLeft > 0;
  const lastStep = inDrop ? mine.filter((s) => s.setId === drop?.headId || s.dropOf === drop?.headId).at(-1) : undefined;
  const pending = Math.max(0, plan.sets - hard.length);
  const armed = !finished && !warmup && !inDrop && drop !== null && drop.headId === null && pending > 0;

  // Rows still to do. A warm-up or a drop step comes first, with typed values of its own.
  const rowKey = (i: number) => `${id}:${i}`;
  const special = finished ? null : inDrop ? 'drop' : warmup ? 'warm' : null;
  const specialKey = `${id}:${special === 'drop' ? `${drop?.headId}:${stepsLeft}` : `warm:${hard.length}`}`;
  const base = prefill(hard.at(-1), suggestion, plan.repMin);
  const baseKg = base.weightKg === null ? (bodyweight ? '0' : '') : num(base.weightKg);
  const count = finished ? (adding ? 1 : 0) : pending;
  const todo: { key: string; number: string; index: number | null; weight: string; reps: string; rir: number | null }[] = [];
  if (special) {
    const d = drafts[specialKey] ?? {};
    const kg = lastStep ? num(lighterKg(lastStep.weightKg, equipment)) : baseKg;
    todo.push({ key: specialKey, number: special === 'drop' ? '↓' : t('W'), index: null, weight: d.weight ?? kg, reps: d.reps ?? String(lastStep?.reps ?? base.reps), rir: null });
  }
  let carried = baseKg;
  for (let i = hard.length; i < hard.length + count; i++) {
    const d = drafts[rowKey(i)] ?? {};
    // A weight typed in one row fills the next ones too.
    carried = d.weight ?? carried;
    todo.push({ key: rowKey(i), number: String(i + 1), index: i, weight: carried, reps: d.reps ?? String(base.reps), rir: d.rir ?? null });
  }
  const setOf = (row: (typeof todo)[number]): SetInput | null => {
    const { kg, reps } = read(row.weight, row.reps);
    if (kg === null || reps === null) return null;
    return { setId: randomUUID(), exerciseId: id, weightKg: kg, reps, rir: row.rir, warmup: row.index === null && special === 'warm', ...(row.index === null && special === 'drop' && drop?.headId ? { dropOf: drop.headId } : {}) };
  };

  const log = async (row: (typeof todo)[number]) => {
    const set = setOf(row);
    if (!set) return;
    setOpen(null);
    await onLog(set);
    // A row ticked before the ones above it takes the next place: what was typed above moves down.
    if (row.index !== null) {
      const shifted: Record<string, Draft> = { [rowKey(hard.length)]: {} };
      for (let i = hard.length; i < row.index; i++) shifted[rowKey(i + 1)] = drafts[rowKey(i)] ?? {};
      onDrafts(shifted);
    } else onDrafts({ [row.key]: {} });
    setAdding(false);
  };

  // The next rows with values, together: not while a drop set or a warm-up is under way.
  const allSets = finished || special || pending === 0 ? [] : todo.map(setOf);
  const ready = allSets.length > 0 && allSets.every((s) => s !== null);
  const allDone = hard.length >= plan.sets && hard.length > 0 && !inDrop;

  const previous = (i: number) => {
    const s = past[0]?.sets[i];
    return s ? `${num(s.weightKg)}×${s.reps}` : '–';
  };

  /** Takes a set back, its values ready to be ticked again. */
  const untick = async (s: WorkoutSet) => {
    // A double tap on the tick must not log the set and take it back.
    if (justLogged(s)) return;
    const values: Draft = { weight: num(s.weightKg), reps: String(s.reps), rir: s.rir };
    const key = s.dropOf ? `${id}:${s.dropOf}:${dropStepsLeft(workout, s.dropOf) + 1}` : s.warmup ? `${id}:warm:${hard.length}` : rowKey(hard.length - 1);
    setOpen(null);
    onDrafts({ [key]: values });
    await onDelete(s.setId);
    if (s.warmup) onWarmup(true);
    else if (s.dropOf) onReopenDrop(s.dropOf);
    else if (drop?.headId === s.setId) onReopenDrop(null);
  };

  /** One planned set less: what was typed in the rows after it moves up. */
  const dropRow = async (index: number) => {
    const moved: Record<string, Draft> = {};
    for (let i = index; i < plan.sets; i++) moved[rowKey(i)] = drafts[rowKey(i + 1)] ?? {};
    onDrafts(moved);
    await onSets(Math.max(1, plan.sets - 1));
  };

  const removeSet = async (s: WorkoutSet) => {
    setOpen(null);
    // Its lighter steps go with it.
    for (const step of mine.filter((x) => x.dropOf === s.setId)) await onDelete(step.setId);
    await onDelete(s.setId);
    if (!finished && !s.dropOf && !s.warmup && plan.sets > 1) await dropRow(hard.length - 1);
  };

  const actions = (children: ReactNode) => (
    <Appear style={{ borderLeftWidth: 2, borderLeftColor: p.accent, paddingLeft: space.md, marginVertical: space.xs }}>
      <Row style={{ flexWrap: 'wrap', columnGap: space.lg, rowGap: 0 }}>{children}</Row>
    </Appear>
  );
  const effort = (rir: number | null, onPick: (rir: number | null) => unknown) => (
    <Appear style={{ gap: space.sm, borderLeftWidth: 2, borderLeftColor: p.accent, paddingLeft: space.md, marginVertical: space.sm }}>
      <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{t('RPE: how hard the set was. 10 = nothing left, 8 = two more reps possible.')}</Body>
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        {RPE_CHOICES.map((x) => (
          <Chip key={x} label={num(x)} selected={rir !== null && rpeOf(rir) === x} onPress={() => void onPick(rir !== null && rpeOf(rir) === x ? null : 10 - x)} />
        ))}
      </Row>
    </Appear>
  );

  let hardCount = 0;
  const logged = mine.map((s) => {
    const index = s.warmup || s.dropOf ? null : hardCount++;
    const number = s.warmup ? t('W') : s.dropOf ? '↓' : String(hardCount);
    const steps = mine.some((x) => x.dropOf === s.setId);
    const input = { setId: s.setId, exerciseId: id, weightKg: s.weightKg, reps: s.reps, rir: s.rir, warmup: s.warmup, ...(s.dropOf ? { dropOf: s.dropOf } : {}) };
    return (
      <View key={s.setId}>
        <DoneRow
          set={s}
          read={read}
          onSave={(weightKg, reps) => onEdit({ ...input, weightKg, reps })}
          at={s.at}
          number={number}
          name={name}
          onNumber={() => toggle(s.setId, 'set')}
          numberOpen={isOpen(s.setId, 'set')}
          previous={index === null ? '' : previous(index)}
          rpe={rpe ? { text: s.rir === null ? '' : num(rpeOf(s.rir)), label: t('Effort of set {n}, {name}', { n: number, name }), open: isOpen(s.setId, 'rpe'), onPress: s.warmup || s.dropOf ? undefined : () => toggle(s.setId, 'rpe') } : undefined}
          tickLabel={finished ? t('Set {n} done, {name}', { n: number, name }) : t('Untick set {n}, {name}', { n: number, name })}
          onTick={finished || steps ? undefined : () => untick(s)}
        />
        {isOpen(s.setId, 'set')
          ? actions(
              <>
                {s.dropOf || steps ? null : (
                  <TextAction label={s.warmup ? t('Count as a working set') : t('Count as a warm-up')} onPress={async () => { setOpen(null); await onEdit({ ...input, warmup: !s.warmup, rir: s.warmup ? s.rir : null }); }} />
                )}
                <TextAction label={t('Delete set {n}, {name}', { n: number, name })} text={t('Delete set')} danger onPress={() => removeSet(s)} />
              </>,
            )
          : null}
        {isOpen(s.setId, 'rpe') ? effort(s.rir, async (rir) => { setOpen(null); await onEdit({ ...input, rir }); }) : null}
      </View>
    );
  });

  // Lighter steps still to show under the first row to tick.
  const first = todo[0];
  const firstKg = first ? (read(first.weight, first.reps).kg ?? 0) : 0;
  const steps = inDrop ? dropWeights(firstKg, equipment).slice(1, stepsLeft) : armed ? dropWeights(firstKg, equipment).slice(1) : [];
  const plates = equipment === 'barbell' && first && firstKg >= 20 ? platesPerSide(firstKg) : null;
  const fixed = (value: string, label: string): Typed => ({ value, label, error: false, onChange: () => undefined });

  return (
    <View style={{ gap: space.xs }}>
      {suggestion && !finished ? <Body muted style={{ fontSize: 13, lineHeight: 18 }}>{suggestion.reason}</Body> : null}
      <SetHeader rpe={rpe} all={finished ? undefined : { label: t('Tick every set of {name}', { name }), done: allDone, onPress: ready ? () => onLogAll(allSets.flatMap((s) => s ?? [])) : undefined }} />
      {logged}
      {todo.map((row, i) => {
        const at = read(row.weight, row.reps);
        const d = drafts[row.key] ?? {};
        const type = (more: Draft) => onDrafts({ [row.key]: { ...d, ...more } });
        // The steps of a drop set follow one another: nothing else is ticked in between.
        const blocked = at.kg === null || at.reps === null || (special !== null && i > 0);
        return (
          <View key={row.key}>
            <SetRow
              number={row.number}
              numberLabel={t('Options of set {n}, {name}', { n: row.number, name })}
              onNumber={() => toggle(row.key, 'set')}
              numberOpen={isOpen(row.key, 'set')}
              previous={row.index === null ? '' : previous(row.index)}
              kg={{ value: row.weight, label: t('Kilos, set {n}, {name}', { n: row.number, name }), error: at.kgError, onChange: (weight) => type({ weight }) }}
              reps={{ value: row.reps, label: t('Reps, set {n}, {name}', { n: row.number, name }), error: at.reps === null, onChange: (reps) => type({ reps }) }}
              rpe={rpe ? { text: row.rir === null ? '' : num(rpeOf(row.rir)), label: t('Effort of set {n}, {name}', { n: row.number, name }), open: isOpen(row.key, 'rpe'), onPress: row.index === null ? undefined : () => toggle(row.key, 'rpe') } : undefined}
              done={false}
              next={i === 0 && turn}
              tickLabel={special === 'drop' && i === 0 ? t('Log drop step, {name}', { name }) : special === 'warm' && i === 0 ? t('Log warm-up, {name}', { name }) : t('Log set {n}, {name}', { n: row.number, name })}
              onTick={blocked ? undefined : () => log(row)}
            />
            {isOpen(row.key, 'set')
              ? actions(
                  special === 'warm' && i === 0 ? (
                    <TextAction label={t('No warm-up')} onPress={() => { setOpen(null); onWarmup(false); }} />
                  ) : special === 'drop' && i === 0 ? (
                    <TextAction label={t('Stop the drop set here')} onPress={() => { setOpen(null); onDrop(false); }} />
                  ) : (
                    <>
                      {i === 0 && !finished ? <TextAction label={t('Warm-up')} onPress={() => { setOpen(null); onWarmup(true); }} /> : null}
                      {i === 0 && !finished ? <TextAction label={armed ? t('Normal set') : t('Drop set')} onPress={() => { setOpen(null); onDrop(!armed); }} /> : null}
                      <TextAction
                        label={t('Remove set {n}, {name}', { n: row.number, name })}
                        text={t('Remove set')}
                        danger
                        disabled={!finished && plan.sets <= 1}
                        onPress={() => { setOpen(null); return finished || row.index === null ? setAdding(false) : dropRow(row.index); }}
                      />
                    </>
                  ),
                )
              : null}
            {isOpen(row.key, 'rpe') ? effort(row.rir, (rir) => { setOpen(null); type({ rir }); }) : null}
            {i === 0
              ? steps.map((w, j) => (
                  <SetRow key={j} number="↓" previous="" kg={fixed(num(w), t('Drop step {n} to come', { n: j + 2 }))} reps={fixed(row.reps, t('Reps of drop step {n}', { n: j + 2 }))} rpe={rpe ? { text: '', label: '', open: false } : undefined} done={false} tickLabel={t('Drop step {n} to come', { n: j + 2 })} />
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
      {inDrop ? <TextAction label={t('Stop the drop set here')} onPress={() => onDrop(false)} /> : null}
      {finished ? (
        <TextAction label={adding ? t('Cancel the forgotten set, {name}', { name }) : t('Add a forgotten set, {name}', { name })} text={adding ? t('Cancel') : t('Add a forgotten set')} onPress={() => setAdding(!adding)} />
      ) : (
        <Tap
          accessibilityLabel={t('Add set, {name}', { name })}
          disabled={Math.max(plan.sets, hard.length) >= MAX_SETS}
          onPress={() => onSets(Math.min(MAX_SETS, Math.max(plan.sets, hard.length) + 1))}
          style={{ minHeight: 44, marginTop: space.xs, borderRadius: radius.sm, borderWidth: 1, borderColor: p.line, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: p.accentInk, fontSize: 16, fontWeight: '600' }}>+ {t('Add a set')}</Text>
        </Tap>
      )}
    </View>
  );
}

type DoneProps = Omit<Parameters<typeof SetRow>[0], 'kg' | 'reps' | 'done' | 'next'> & {
  set: WorkoutSet;
  name: string;
  read: (weight: string, reps: string) => { kg: number | null; reps: number | null; kgError: boolean };
  onSave: (weightKg: number, reps: number) => Promise<void>;
};

/** A ticked set: its values stay open to correction, saved when I leave the field. */
function DoneRow({ set, name, read, onSave, ...row }: DoneProps) {
  /** What was typed here; null shows the saved value. */
  const [typedKg, setWeight] = useState<string | null>(null);
  const [typedReps, setReps] = useState<string | null>(null);
  /** Kilos then reps, left one after the other: each save waits for the one before. */
  const saving = useRef(Promise.resolve());
  const weight = typedKg ?? num(set.weightKg);
  const reps = typedReps ?? String(set.reps);
  const now = read(weight, reps);
  const end = () => {
    const { kg, reps: count } = now;
    if (kg === null) setWeight(null);
    if (count === null) setReps(null);
    if (kg === null || count === null || (kg === set.weightKg && count === set.reps)) return;
    saving.current = saving.current.then(() => onSave(kg, count)).catch((error: unknown) => notify(describeError(error), 'error'));
  };
  return (
    <SetRow
      {...row}
      numberLabel={t('Options of set {n}, {name}', { n: row.number, name })}
      kg={{ value: weight, label: t('Kilos, set {n}, {name}', { n: row.number, name }), error: now.kg === null, onChange: setWeight, onEnd: end }}
      reps={{ value: reps, label: t('Reps, set {n}, {name}', { n: row.number, name }), error: now.reps === null, onChange: setReps, onEnd: end }}
      done
    />
  );
}

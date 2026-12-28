import type { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Tap } from './Tap';
import { radius, space, usePalette } from '@/lib/theme';
import { t } from '@/lib/i18n';

const Cell = ({ children, style }: { children: ReactNode; style: object }) => <View style={[styles.cell, style]}>{children}</View>;

export function SetHeader() {
  const p = usePalette();
  const head = (text: string, style: object) => (
    <Cell style={style}>
      <Text style={{ color: p.muted, fontSize: 12, fontWeight: '600' }}>{text}</Text>
    </Cell>
  );
  return (
    <View style={styles.row}>
      {head(t('Set'), styles.number)}
      {head(t('Previous'), styles.previous)}
      {head('kg', styles.kg)}
      {head(t('Reps'), styles.reps)}
      <View style={styles.tickCell} />
    </View>
  );
}

interface Props {
  /** "1", "W" for a warm-up, "↓" for a lighter step. */
  number: string;
  previous: string;
  kg: string;
  reps: string;
  /** Inputs of the row about to be done; a logged or later row is plain text. */
  edit?: { onKg: (v: string) => void; onReps: (v: string) => void; kgError: boolean; repsError: boolean; name: string };
  done: boolean;
  /** The other half of a superset: it can be ticked, but it isn't its turn. */
  quiet?: boolean;
  tickLabel: string;
  onTick?: () => unknown;
  /** Tap on the numbers of a logged set. */
  onOpen?: () => unknown;
  openLabel?: string;
}

export function SetRow({ number, previous, kg, reps, edit, done, quiet, tickLabel, onTick, onOpen, openLabel }: Props) {
  const p = usePalette();
  const text = (value: string, dim = false) => <Text style={{ color: dim ? p.muted : p.text, fontSize: 16, fontVariant: ['tabular-nums'] }}>{value}</Text>;
  const input = (label: string, value: string, onChange: (v: string) => void, error: boolean, keyboard: 'decimal-pad' | 'number-pad') => (
    <TextInput
      accessibilityLabel={label}
      aria-invalid={error}
      value={value}
      onChangeText={onChange}
      keyboardType={keyboard}
      selectTextOnFocus
      placeholder="–"
      placeholderTextColor={p.muted}
      style={[styles.input, { color: p.text, borderColor: error ? p.danger : p.border, backgroundColor: p.card }]}
    />
  );
  const values = (
    <>
      <Cell style={styles.kg}>{edit ? input('kg', kg, edit.onKg, edit.kgError, 'decimal-pad') : text(kg, !done)}</Cell>
      <Cell style={styles.reps}>{edit ? input(t('reps'), reps, edit.onReps, edit.repsError, 'number-pad') : text(reps, !done)}</Cell>
    </>
  );
  return (
    <View style={styles.row}>
      <Cell style={styles.number}>{text(number, !done && !edit)}</Cell>
      <Cell style={styles.previous}>
        <Text numberOfLines={1} style={{ color: p.muted, fontSize: 13 }}>{previous}</Text>
      </Cell>
      {onOpen ? (
        <Tap accessibilityLabel={openLabel} onPress={onOpen} style={styles.values}>
          {values}
        </Tap>
      ) : (
        <View style={styles.values}>{values}</View>
      )}
      <Tap accessibilityLabel={tickLabel} accessibilityState={{ checked: done, disabled: !onTick }} disabled={!onTick} onPress={() => onTick?.()} style={styles.tickCell}>
        <View style={[styles.tick, { borderColor: done ? p.done : edit && onTick ? (quiet ? p.line : p.accent) : p.border, backgroundColor: done ? p.done : 'transparent' }]}>
          <Text style={{ color: done ? p.bg : edit && onTick ? (quiet ? p.line : p.accent) : p.border, fontSize: 18, fontWeight: '700' }}>✓</Text>
        </View>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 28 },
  cell: { justifyContent: 'center', alignItems: 'center' },
  number: { width: 28 },
  previous: { flex: 1, minWidth: 0 },
  values: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44 },
  kg: { width: 68 },
  reps: { width: 52 },
  input: { width: '100%', height: 44, borderWidth: 1, borderRadius: radius.sm, textAlign: 'center', fontSize: 16, padding: 0 },
  tickCell: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  tick: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});

import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { Tap } from './Tap';
import { t } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { radius, space, usePalette } from '@/lib/theme';

/** Below this width the previous values leave room for the ones to type. */
const NARROW = 350;

const Cell = ({ children, style }: { children: ReactNode; style: object }) => <View style={[styles.cell, style]}>{children}</View>;

/** Ticked this recently, the row is new on screen because of that tap. */
const JUST_MS = 1500;

/** The square tick, empty or full. */
function Tick({ done, on, strong, at }: { done: boolean; on: boolean; strong: boolean; at?: string }) {
  const p = usePalette();
  const color = done ? p.done : strong ? p.accent : p.line;
  const [just] = useState(() => at !== undefined && Date.now() - Date.parse(at) < JUST_MS);
  const fill = useTween(done ? 1 : 0, { ms: 260, from: done && !just ? 1 : 0 });
  // Swells and settles as it fills.
  const swell = 1 + 0.18 * Math.sin(Math.PI * fill);
  return (
    <View style={[styles.tick, { borderColor: color, backgroundColor: done ? p.done : 'transparent', opacity: done || on ? 1 : 0.45, transform: [{ scale: swell }] }]}>
      <Text style={{ color: done ? p.bg : color, fontSize: 16, lineHeight: 20, fontWeight: '700' }}>✓</Text>
    </View>
  );
}

export function SetHeader({ rpe, all }: { rpe: boolean; all?: { label: string; done: boolean; onPress?: () => unknown } }) {
  const p = usePalette();
  const narrow = useWindowDimensions().width < NARROW;
  const head = (text: string, style: object) => (
    <Cell style={style}>
      <Text style={{ color: p.muted, fontSize: 12, fontWeight: '600' }}>{text}</Text>
    </Cell>
  );
  return (
    <View style={styles.row}>
      {head(t('Set'), styles.number)}
      {narrow ? <View style={styles.previous} /> : head(t('Previous'), styles.previous)}
      {head('kg', styles.kg)}
      {head(t('Reps'), styles.reps)}
      {rpe ? head('RPE', styles.rpe) : null}
      {all ? (
        <Tap accessibilityLabel={all.label} accessibilityState={{ checked: all.done, disabled: !all.onPress }} disabled={!all.onPress} onPress={() => all.onPress?.()} style={styles.tickCell}>
          <Tick done={all.done} on={Boolean(all.onPress)} strong={false} />
        </Tap>
      ) : (
        <View style={styles.tickCell} />
      )}
    </View>
  );
}

export interface Typed {
  value: string;
  label: string;
  error: boolean;
  onChange: (text: string) => void;
  /** Leaving the field: a set already done saves its new value. */
  onEnd?: () => void;
}

interface Props {
  /** "1", "W" for a warm-up, "↓" for a lighter step. */
  number: string;
  /** Opens what can be done with this set. */
  onNumber?: () => void;
  numberLabel?: string;
  numberOpen?: boolean;
  previous: string;
  kg: Typed;
  reps: Typed;
  /** Absent when effort isn't tracked. */
  rpe?: { text: string; label: string; open: boolean; onPress?: () => void };
  done: boolean;
  /** When it was ticked. */
  at?: string;
  /** The row to do now. */
  next?: boolean;
  tickLabel: string;
  onTick?: () => unknown;
}

export function SetRow({ number, onNumber, numberLabel, numberOpen, previous, kg, reps, rpe, done, at, next, tickLabel, onTick }: Props) {
  const p = usePalette();
  const narrow = useWindowDimensions().width < NARROW;
  const [focus, setFocus] = useState<'kg' | 'reps' | null>(null);
  const frame = { borderColor: p.border, backgroundColor: p.bg };
  const input = (field: 'kg' | 'reps', { value, label, error, onChange, onEnd }: Typed) => (
    <TextInput
      accessibilityLabel={label}
      aria-invalid={error}
      value={value}
      onChangeText={onChange}
      onFocus={() => setFocus(field)}
      onBlur={() => {
        setFocus(null);
        onEnd?.();
      }}
      keyboardType={field === 'kg' ? 'decimal-pad' : 'number-pad'}
      selectTextOnFocus
      placeholder="–"
      placeholderTextColor={p.muted}
      style={[styles.input, { color: done || next ? p.text : p.muted }, frame, { borderColor: error ? p.danger : focus === field ? p.accent : done ? p.done : p.border }]}
    />
  );
  return (
    <View style={styles.row}>
      <Tap accessibilityLabel={numberLabel} accessibilityState={{ expanded: numberOpen }} disabled={!onNumber} onPress={() => onNumber?.()} style={styles.numberTap}>
        <View style={[styles.box, frame, { borderColor: numberOpen || next ? p.accent : done ? p.done : p.border }]}>
          <Text style={{ color: done || next ? p.text : p.muted, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{number}</Text>
        </View>
      </Tap>
      <Cell style={styles.previous}>
        {narrow ? null : (
          <Text numberOfLines={1} style={{ color: p.muted, fontSize: 13, fontVariant: ['tabular-nums'] }}>
            {previous}
          </Text>
        )}
      </Cell>
      <Cell style={styles.kg}>{input('kg', kg)}</Cell>
      <Cell style={styles.reps}>{input('reps', reps)}</Cell>
      {rpe ? (
        <Tap accessibilityLabel={rpe.label} accessibilityState={{ expanded: rpe.open }} disabled={!rpe.onPress} onPress={() => rpe.onPress?.()} style={[styles.rpe, styles.box, frame, { borderColor: rpe.open ? p.accent : p.border }]}>
          <Text style={{ color: rpe.text ? p.text : p.muted, fontSize: 15, fontVariant: ['tabular-nums'] }}>{rpe.text || '–'}</Text>
        </Tap>
      ) : null}
      <Tap accessibilityLabel={tickLabel} accessibilityState={{ checked: done, disabled: !onTick }} disabled={!onTick} onPress={() => onTick?.()} style={styles.tickCell}>
        <Tick done={done} on={Boolean(onTick)} strong={Boolean(next)} at={at} />
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cell: { justifyContent: 'center', alignItems: 'center' },
  number: { width: 32 },
  numberTap: { width: 32, minHeight: 48, justifyContent: 'center' },
  box: { height: 40, borderWidth: 1, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  previous: { flex: 1, minWidth: 0 },
  kg: { width: 60 },
  reps: { width: 46 },
  rpe: { width: 42 },
  input: { width: '100%', height: 40, borderWidth: 1, borderRadius: radius.sm, textAlign: 'center', fontSize: 16, padding: 0, fontVariant: ['tabular-nums'] },
  tickCell: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -space.xs },
  tick: { width: 30, height: 30, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});

import { ScrollView, TextInput, View } from 'react-native';

import { Chip } from './Chips';
import { Tap } from './Tap';
import { Body, Row } from './ui';
import type { Portion } from '@/lib/food';
import { num, t } from '@/lib/i18n';
import { LIMITS } from '@/lib/limits';
import { checkNumber } from '@/lib/number';
import { radius, space, usePalette } from '@/lib/theme';

interface Props {
  /** The food, for the labels read aloud. */
  name: string;
  /** As typed; the parent reads it with `gramsOf`. */
  value: string;
  onChange: (typed: string) => void;
}

const STEP = 10;
export const gramsOf = (typed: string): number | null => checkNumber(typed, LIMITS.grams).value;

/** An amount set without the keyboard: less, more, or typed. */
export function Stepper({ name, value, onChange }: Props) {
  const p = usePalette();
  const grams = gramsOf(value);
  const shift = (by: number) => {
    const next = (grams ?? 0) + by;
    onChange(num(next > 0 ? Math.min(LIMITS.grams.max, next) : (grams ?? STEP)));
  };
  const side = (label: string, sign: string, by: number) => (
    <Tap accessibilityLabel={label} onPress={() => shift(by)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Body style={{ color: p.accentInk, fontSize: 24, lineHeight: 28 }}>{sign}</Body>
    </Tap>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.sm, borderColor: grams === null ? p.danger : p.line, backgroundColor: p.bg }}>
      {side(t('Less {name}', { name }), '−', -STEP)}
      <TextInput
        accessibilityLabel={t('Grams of {name}', { name })}
        aria-invalid={grams === null}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        selectTextOnFocus
        style={{ width: 52, height: 44, padding: 0, color: p.text, fontSize: 18, fontWeight: '600', textAlign: 'center' }}
      />
      <Body muted>g</Body>
      {side(t('More {name}', { name }), '+', STEP)}
    </View>
  );
}

/** Usual portions in one tap. */
export function Portions({ portions, value, onChange }: { portions: Portion[]; value: string; onChange: (typed: string) => void }) {
  const grams = gramsOf(value);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <Row style={{ gap: space.sm }}>
        {portions.map((o) => (
          <Chip key={o.grams} label={o.label.endsWith(' g') ? o.label : `${o.label} · ${num(o.grams)} g`} selected={o.grams === grams} onPress={() => onChange(num(o.grams))} />
        ))}
      </Row>
    </ScrollView>
  );
}

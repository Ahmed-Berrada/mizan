import { useState } from 'react';
import { Text, View } from 'react-native';

import { Appear } from './Appear';
import { Chip } from './Chips';
import { NumberField } from './NumberField';
import { clock } from './RestBar';
import { Tap } from './Tap';
import { TextAction } from '@/components/TextAction';
import { Row } from './ui';
import { t } from '@/lib/i18n';
import { LIMITS } from '@/lib/limits';
import { checkNumber } from '@/lib/number';
import { radius, space, usePalette } from '@/lib/theme';

const CHOICES = [0, 60, 90, 120, 150, 180, 240];

/** The rest of one exercise, under its name: tap to change it. */
export function RestPicker({ name, seconds, onChange }: { name: string; seconds: number; onChange: (seconds: number) => Promise<void> }) {
  const p = usePalette();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const typed = checkNumber(text, { ...LIMITS.restSeconds, optional: false }).value;
  const pick = async (value: number) => {
    await onChange(value);
    setText('');
    setOpen(false);
  };
  return (
    <View style={{ gap: space.sm }}>
      <Tap accessibilityLabel={t('Rest of {name}: {time}. Change', { name, time: clock(seconds) })} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
        <View style={{ borderWidth: 1, borderColor: open ? p.accent : p.line, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: 5 }}>
          <Text style={{ color: p.accentInk, fontSize: 14, fontWeight: '600' }}>{seconds === 0 ? t('No rest') : t('Rest {time}', { time: clock(seconds) })}</Text>
        </View>
      </Tap>
      {open ? (
        <Appear style={{ gap: space.sm }}>
          <Row style={{ flexWrap: 'wrap', gap: 6 }}>
            {CHOICES.map((x) => (
              <Chip key={x} label={x === 0 ? t('None') : clock(x)} selected={x === seconds} onPress={() => void pick(x)} />
            ))}
          </Row>
          <Row style={{ alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <NumberField label={t('Another rest, in seconds')} rules={{ ...LIMITS.restSeconds, optional: true }} value={text} placeholder={String(seconds)} onChangeText={setText} />
            </View>
            <TextAction label={t('Set (rest)')} text={t('OK')} disabled={typed === null} onPress={() => (typed === null ? undefined : pick(typed))} />
          </Row>
        </Appear>
      ) : null}
    </View>
  );
}

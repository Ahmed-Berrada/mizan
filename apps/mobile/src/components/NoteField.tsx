import { useEffect, useRef, useState } from 'react';
import { TextInput } from 'react-native';

import { TextAction } from './TextAction';
import { t } from '@/lib/i18n';
import { radius, space, usePalette } from '@/lib/theme';
import { useAction } from '@/lib/useAction';
import { useSaveOnLeave } from '@/lib/useSaveOnLeave';

/** An optional note on how an exercise went. Saved by itself, shortly after the last letter. */
export function NoteField({ name, saved, onSave }: { name: string; saved: string; onSave: (text: string) => Promise<void> }) {
  const p = usePalette();
  const [text, setText] = useState<string | null>(null);
  const { run } = useAction();
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  const waiting = text !== null && text.trim() !== saved;
  useSaveOnLeave(waiting ? text : null, onSave);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => void run(() => save.current(text ?? '')), 900);
    return () => clearTimeout(timer);
  }, [waiting, text, run]);
  if (text === null && !saved) return <TextAction label={t('Add a note, {name}', { name })} text={t('Add a note')} onPress={() => setText('')} />;
  return (
    <TextInput
      accessibilityLabel={t('Note, {name}', { name })}
      value={text ?? saved}
      onChangeText={setText}
      onBlur={() => {
        if (waiting) void run(() => onSave(text ?? ''));
        else if (!text) setText(null);
      }}
      autoFocus={text === '' && !saved}
      multiline
      maxLength={500}
      placeholder={t('How did it go?')}
      placeholderTextColor={p.muted}
      style={{ color: p.text, fontSize: 16, lineHeight: 21, borderWidth: 1, borderColor: p.border, borderRadius: radius.sm, backgroundColor: p.bg, paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: 44 }}
    />
  );
}

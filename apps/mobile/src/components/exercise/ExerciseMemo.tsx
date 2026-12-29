import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { t } from '@/lib/i18n';
import { radius, space, usePalette } from '@/lib/theme';
import { useAction } from '@/lib/useAction';
import { useExerciseMemo } from '@/lib/useExerciseMemo';

/** The standing note of an exercise, edited in place and saved when the field is left. */
export function ExerciseMemo({ exerciseId }: { exerciseId: string }) {
  const p = usePalette();
  const { memo, save, ready } = useExerciseMemo(exerciseId);
  const [draft, setDraft] = useState<string | null>(null);
  const { run } = useAction();
  const leave = () => {
    if (draft === null) return;
    if (draft.trim() === memo) return setDraft(null);
    void run(async () => {
      await save(draft);
      setDraft(null);
    });
  };
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: p.muted, fontSize: 13, fontWeight: '600' }}>{t('My note')}</Text>
      <TextInput
        accessibilityLabel={t('My note')}
        placeholder={t('Seat height, grip, cue…')}
        placeholderTextColor={p.muted}
        value={draft ?? memo}
        editable={ready}
        maxLength={500}
        returnKeyType="done"
        onChangeText={setDraft}
        onBlur={leave}
        onSubmitEditing={leave}
        style={{ minHeight: 48, borderWidth: 1, borderColor: p.border, backgroundColor: p.card, borderRadius: radius.sm, paddingHorizontal: space.md, color: p.text, fontSize: 16 }}
      />
    </View>
  );
}

import { offImageUrl, type CareProduct } from '@mizan/core';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Paired } from '@/components/Paired';
import { Body, Button, Field, Screen } from '@/components/ui';
import { ApiError, type CareResponse } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useApi } from '@/lib/connection';
import { describeError } from '@/lib/errors';
import { notify } from '@/lib/notify';
import { photosSupported, pickPhoto, READING_SIDE } from '@/lib/photo';
import { space, usePalette } from '@/lib/theme';
import { sheetQuery, useCareItem, useSaveCare } from '@/lib/useCare';
import { msg, t, tn } from '@/lib/i18n';

export default function GuardedEdit() {
  const { id, code } = useLocalSearchParams<{ id?: string; code?: string }>();
  return (
    <Paired>
      {id || code ? <Existing id={id ?? code ?? ''} /> : <Form mine={null} found={null} code={null} />}
    </Paired>
  );
}

function Existing({ id }: { id: string }) {
  const { mine, found, code, isLoading } = useCareItem(id);
  if (isLoading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  return <Form key={mine?.productId ?? code} mine={mine} found={found} code={code} />;
}

const PHOTO_PROBLEM: Record<string, string> = {
  bad_photo: msg('This photo can’t be read. Try another one.'),
  body_too_large: msg('This photo is too large.'),
  unreadable: msg('No text found. Try closer, flat and well lit.'),
  busy: msg('Already reading a photo. Try again in a moment.'),
  no_reader: msg('Your server can’t read photos yet: it needs its update.'),
  rate_limited: msg('Too many photos in a row. Wait a minute.'),
};

function Form({ mine, found, code }: { mine: CareProduct | null; found: CareResponse['product'] | null; code: string | null }) {
  const api = useApi();
  const p = usePalette();
  const save = useSaveCare();
  const start = mine ?? found;
  const [name, setName] = useState(start?.name ?? '');
  const [brand, setBrand] = useState(start?.brand ?? '');
  const [text, setText] = useState(start?.ingredients ?? '');
  const [fromPhoto, setFromPhoto] = useState(false);
  const [reading, setReading] = useState(false);

  // What Milon understands of the list, while I correct it.
  const [checked, setChecked] = useState(text.trim());
  useEffect(() => {
    const timer = setTimeout(() => setChecked(text.trim()), 600);
    return () => clearTimeout(timer);
  }, [text]);
  const { data: sheet } = useQuery({ ...sheetQuery(api, checked), enabled: checked.length > 2 });
  const unknown = sheet?.ingredients.filter((i) => i.status === 'unknown') ?? [];

  const readPhoto = () =>
    pickPhoto(async (picked) => {
      const jpeg = await picked.catch(() => null);
      if (!jpeg) return notify(t('This photo can’t be opened.'), 'error');
      setReading(true);
      try {
        const { text: read } = await api.carePhoto(jpeg);
        if (!read.trim()) return notify(t(PHOTO_PROBLEM.unreadable ?? ''), 'error');
        const now = text.trim();
        // A second photo adds to the first: a long list often needs two.
        if (now && !fromPhoto && !(await confirm(t('Replace the list?'), t('The text of the photo takes the place of what is written.'), t('Replace')))) return;
        setText(now && fromPhoto ? `${now}\n${read}` : read);
        setFromPhoto(true);
      } catch (error) {
        const known = error instanceof ApiError ? PHOTO_PROBLEM[error.code] : undefined;
        notify(known ? t(known) : describeError(error), 'error');
      } finally {
        setReading(false);
      }
    }, READING_SIDE);

  const list = text.trim();
  const listImage = !start?.ingredients ? found?.listImage : null;
  return (
    <Screen>
      <Field label={t('Name')} value={name} onChangeText={setName} placeholder={t('Day cream')} maxLength={200} autoCapitalize="sentences" />
      <Field label={t('Brand (optional)')} value={brand} onChangeText={setBrand} maxLength={100} autoCapitalize="words" />

      {found && listImage ? (
        <View style={{ gap: space.xs }}>
          <Image
            source={offImageUrl(found.code, listImage.key, listImage.rev, 'full', 'beauty')}
            style={{ width: '100%', aspectRatio: 1.4, borderRadius: 10, backgroundColor: p.card }}
            contentFit="contain"
            accessibilityLabel={t('Photo of the ingredient list')}
          />
          <Body muted>{t('Photo by a contributor. Check that it matches your pack.')}</Body>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Field
          label={t('Ingredients')}
          value={text}
          onChangeText={setText}
          placeholder={t('AQUA, GLYCERIN, PARFUM…')}
          multiline
          maxLength={10_000}
          spellCheck={false}
          style={{ minHeight: 160, textAlignVertical: 'top' }}
        />
        <Body muted>{t('On iPhone: photograph the list, hold a finger on its text in Photos, tap Copy, then paste it here. Or let your server read a photo: only the list, flat and well lit.')}</Body>
        {photosSupported ? <Button label={reading ? t('Reading the photo…') : t('Read from a photo')} kind="secondary" busy={reading} onPress={readPhoto} /> : null}
      </View>

      {fromPhoto ? <Body style={{ fontWeight: '600' }}>{t('Compare each name with the pack. Photos are often misread.')}</Body> : null}
      {list && sheet && sheet.ingredients.length > 0 ? (
        <View style={{ gap: space.xs }}>
          <Body muted>{tn(sheet.ingredients.length, 'One name read.', '{n} names read.')}</Body>
          {unknown.length > 0 ? <Body>{t('Not recognised: {names}', { names: unknown.map((i) => i.label).join(', ') })}</Body> : null}
        </View>
      ) : null}

      <Button
        label={fromPhoto ? t('I checked it, save') : t('Save to my products')}
        disabled={!name.trim() || reading}
        onPress={async () => {
          const same = list === (start?.ingredients ?? '').trim();
          const from = mine ? mine.ingredientsFrom : 'database';
          const id = await save({
            productId: mine?.productId,
            code,
            name: name.trim(),
            brand: brand.trim() || null,
            ingredients: list || null,
            ingredientsFrom: !list ? null : same ? from : fromPhoto ? 'photo' : 'pasted',
            onShelf: true,
          });
          // The sheet replaces this form, and the barcode page it may come from.
          router.dismissTo({ pathname: '/care/[id]', params: { id } });
        }}
      />
      {name.trim() ? null : <Body muted>{t('Give it a name to save it.')}</Body>}
    </Screen>
  );
}

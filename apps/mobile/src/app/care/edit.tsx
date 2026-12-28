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
  bad_photo: 'This photo can’t be read. Try another one.',
  body_too_large: 'This photo is too large.',
  unreadable: 'No text found. Try closer, flat and well lit.',
  busy: 'Already reading a photo. Try again in a moment.',
  no_reader: 'Your server can’t read photos yet: it needs its update.',
  rate_limited: 'Too many photos in a row. Wait a minute.',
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
    const t = setTimeout(() => setChecked(text.trim()), 600);
    return () => clearTimeout(t);
  }, [text]);
  const { data: sheet } = useQuery({ ...sheetQuery(api, checked), enabled: checked.length > 2 });
  const unknown = sheet?.ingredients.filter((i) => i.status === 'unknown') ?? [];

  const readPhoto = () =>
    pickPhoto(async (picked) => {
      const jpeg = await picked.catch(() => null);
      if (!jpeg) return notify('This photo can’t be opened.', 'error');
      setReading(true);
      try {
        const { text: read } = await api.carePhoto(jpeg);
        if (!read.trim()) return notify(PHOTO_PROBLEM.unreadable ?? '', 'error');
        const now = text.trim();
        // A second photo adds to the first: a long list often needs two.
        if (now && !fromPhoto && !(await confirm('Replace the list?', 'The text of the photo takes the place of what is written.', 'Replace'))) return;
        setText(now && fromPhoto ? `${now}\n${read}` : read);
        setFromPhoto(true);
      } catch (error) {
        notify((error instanceof ApiError && PHOTO_PROBLEM[error.code]) || describeError(error), 'error');
      } finally {
        setReading(false);
      }
    }, READING_SIDE);

  const list = text.trim();
  const listImage = !start?.ingredients ? found?.listImage : null;
  return (
    <Screen>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Day cream" maxLength={200} autoCapitalize="sentences" />
      <Field label="Brand (optional)" value={brand} onChangeText={setBrand} maxLength={100} autoCapitalize="words" />

      {found && listImage ? (
        <View style={{ gap: space.xs }}>
          <Image
            source={offImageUrl(found.code, listImage.key, listImage.rev, 'full', 'beauty')}
            style={{ width: '100%', aspectRatio: 1.4, borderRadius: 10, backgroundColor: p.card }}
            contentFit="contain"
            accessibilityLabel="Photo of the ingredient list"
          />
          <Body muted>Photo by a contributor. Check that it matches your pack.</Body>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Field
          label="Ingredients"
          value={text}
          onChangeText={setText}
          placeholder="AQUA, GLYCERIN, PARFUM…"
          multiline
          maxLength={10_000}
          spellCheck={false}
          style={{ minHeight: 160, textAlignVertical: 'top' }}
        />
        <Body muted>On iPhone: photograph the list, hold a finger on its text in Photos, tap Copy, then paste it here. Or let your server read a photo: only the list, flat and well lit.</Body>
        {photosSupported ? <Button label={reading ? 'Reading the photo…' : 'Read from a photo'} kind="secondary" busy={reading} onPress={readPhoto} /> : null}
      </View>

      {fromPhoto ? <Body style={{ fontWeight: '600' }}>Compare each name with the pack. Photos are often misread.</Body> : null}
      {list && sheet && sheet.ingredients.length > 0 ? (
        <View style={{ gap: space.xs }}>
          <Body muted>{sheet.ingredients.length === 1 ? 'One name read.' : `${sheet.ingredients.length} names read.`}</Body>
          {unknown.length > 0 ? <Body>Not recognised: {unknown.map((i) => i.label).join(', ')}</Body> : null}
        </View>
      ) : null}

      <Button
        label={fromPhoto ? 'I checked it, save' : 'Save to my products'}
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
      {name.trim() ? null : <Body muted>Give it a name to save it.</Body>}
    </Screen>
  );
}

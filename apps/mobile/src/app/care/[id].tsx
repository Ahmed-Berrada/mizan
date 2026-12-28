import { offImageUrl } from '@mizan/core';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { CareSheet } from '@/components/CareSheet';
import { Paired } from '@/components/Paired';
import { Body, Button, Row, Screen, Title } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { describeError } from '@/lib/errors';
import { notify } from '@/lib/notify';
import { space, usePalette } from '@/lib/theme';
import { useCareItem, useSaveCare } from '@/lib/useCare';
import { useRecord } from '@/lib/useEvents';

export default function GuardedCare() {
  return (
    <Paired>
      <Care />
    </Paired>
  );
}

function Care() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = usePalette();
  const save = useSaveCare();
  const record = useRecord();
  const { mine, found, code, sheet, isLoading, error, refetch } = useCareItem(id);

  if (isLoading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  const product = mine ?? found;
  if (!product) {
    return (
      <Screen>
        <Title>Unknown product</Title>
        <Body muted>{error ? describeError(error) : 'This cosmetic isn’t in the database or in your products.'}</Body>
        {error?.locked ? <Button label="Unlock" onPress={() => router.push('/unlock')} /> : null}
        {error ? <Button label="Retry" kind="secondary" onPress={refetch} /> : null}
        <Button label="Add a cosmetic" kind="secondary" onPress={() => router.push({ pathname: '/care/edit', params: code ? { code } : {} })} />
      </Screen>
    );
  }

  const edit = () => router.push({ pathname: '/care/edit', params: mine ? { id: mine.productId } : { code: code ?? '' } });
  const missing = !product.ingredients;
  const image = found?.image;
  return (
    <Screen>
      <Stack.Screen options={{ title: product.brand ?? '' }} />
      <Row>
        {found && image ? (
          <Image
            source={offImageUrl(found.code, image.key, image.rev, 200, 'beauty')}
            style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: p.card }}
            contentFit="contain"
            accessibilityLabel={product.name}
          />
        ) : null}
        <View style={{ flex: 1, gap: space.xs }}>
          <Body style={{ fontWeight: '600' }}>{product.name}</Body>
          <Body muted>{[product.brand, found?.quantity].filter(Boolean).join(' · ')}</Body>
        </View>
      </Row>

      {sheet ? <CareSheet sheet={sheet} /> : missing ? <Title>No ingredient list yet, so no verdict.</Title> : null}
      {!sheet && error ? (
        <View style={{ gap: space.md }}>
          <Body muted>{describeError(error)}</Body>
          <Button label="Retry" kind="secondary" onPress={refetch} />
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        {missing ? <Button label="Add the ingredient list" onPress={edit} /> : null}
        {mine?.onShelf ? null : (
          <Button
            label={mine ? 'Back in my products' : 'Add to my products'}
            kind={missing ? 'secondary' : 'primary'}
            onPress={async () => {
              if (mine) await save({ ...mine, onShelf: true });
              else if (found) {
                const { name, brand, ingredients } = found;
                await save({ code: code ?? found.code, name, brand, ingredients, ingredientsFrom: ingredients ? 'database' : null, onShelf: true });
              }
              notify('In your products.');
            }}
          />
        )}
        {missing ? null : <Button label="Correct the list" kind="secondary" onPress={edit} />}
        {mine?.onShelf ? (
          <Button
            label="I finished it"
            kind="secondary"
            onPress={async () => {
              await save({ ...mine, onShelf: false });
              notify('Moved to finished products.');
            }}
          />
        ) : null}
        {mine && !mine.onShelf ? (
          <Button
            label="Delete"
            kind="danger"
            onPress={async () => {
              if (!(await confirm('Delete this product?', 'Its ingredient list goes too.', 'Delete'))) return;
              await record({ type: 'care_product_delete', payload: { productId: mine.productId } });
              router.back();
            }}
          />
        ) : null}
      </View>

      <Body muted>
        {!mine || mine.ingredientsFrom === 'database' ? 'List: Open Beauty Facts contributors (ODbL). It can be old: the pack is right. ' : ''}
        Being on a list says nothing of the dose here. Information, not medical advice.
      </Body>
    </Screen>
  );
}

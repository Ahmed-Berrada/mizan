import { offImageUrl } from '@mizan/core';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { CareOptions, CareScoreCard } from '@/components/CareScore';
import { CareSheet } from '@/components/CareSheet';
import { Paired } from '@/components/Paired';
import { Body, Button, Row, Screen, Title } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { describeError } from '@/lib/errors';
import { notify } from '@/lib/notify';
import { space, usePalette } from '@/lib/theme';
import { useCareItem, useSaveCare } from '@/lib/useCare';
import { useRecord } from '@/lib/useEvents';
import { t } from '@/lib/i18n';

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
        <Title>{t('Unknown product')}</Title>
        <Body muted>{error ? describeError(error) : t('This cosmetic isn’t in the database or in your products.')}</Body>
        {error?.locked ? <Button label={t('Unlock')} onPress={() => router.push('/unlock')} /> : null}
        {error ? <Button label={t('Retry')} kind="secondary" onPress={refetch} /> : null}
        <Button label={t('Add a cosmetic')} kind="secondary" onPress={() => router.push({ pathname: '/care/edit', params: code ? { code } : {} })} />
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

      {sheet ? (
        <>
          <CareScoreCard sheet={sheet} />
          {missing ? null : <CareOptions code={code} ingredients={mine?.ingredients ?? null} />}
          <CareSheet sheet={sheet} />
        </>
      ) : missing ? <Title>{t('No ingredient list yet, so no verdict.')}</Title> : null}
      {!sheet && error ? (
        <View style={{ gap: space.md }}>
          <Body muted>{describeError(error)}</Body>
          <Button label={t('Retry')} kind="secondary" onPress={refetch} />
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        {missing ? <Button label={t('Add the ingredient list')} onPress={edit} /> : null}
        {mine?.onShelf ? null : (
          <Button
            label={mine ? t('Back in my products') : t('Add to my products')}
            kind={missing ? 'secondary' : 'primary'}
            onPress={async () => {
              if (mine) await save({ ...mine, onShelf: true });
              else if (found) {
                const { name, brand, ingredients } = found;
                await save({ code: code ?? found.code, name, brand, ingredients, ingredientsFrom: ingredients ? 'database' : null, onShelf: true });
              }
              notify(t('In your products.'));
            }}
          />
        )}
        {missing ? null : <Button label={t('Correct the list')} kind="secondary" onPress={edit} />}
        {mine?.onShelf ? (
          <Button
            label={t('I finished it')}
            kind="secondary"
            onPress={async () => {
              await save({ ...mine, onShelf: false });
              notify(t('Moved to finished products.'));
            }}
          />
        ) : null}
        {mine && !mine.onShelf ? (
          <Button
            label={t('Delete')}
            kind="danger"
            onPress={async () => {
              if (!(await confirm(t('Delete this product?'), t('Its ingredient list goes too.'), t('Delete')))) return;
              await record({ type: 'care_product_delete', payload: { productId: mine.productId } });
              router.back();
            }}
          />
        ) : null}
      </View>

      <Body muted>
        {!mine || mine.ingredientsFrom === 'database' ? `${t('List: Open Beauty Facts contributors (ODbL). It can be old: the pack is right.')} ` : ''}
        {t('Being on a list says nothing of the dose here. Information, not medical advice.')}
      </Body>
    </Screen>
  );
}

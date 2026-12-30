import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Paired } from '@/components/Paired';
import { useProductPage } from '@/components/product/useProductPage';
import { Screen } from '@/components/ui';
import { useProduct } from '@/lib/useProduct';
import { space, usePalette } from '@/lib/theme';

export default function GuardedProductScreen() {
  return (
    <Paired>
      <ProductScreen />
    </Paired>
  );
}

function ProductScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const p = usePalette();
  const { redirect, top, details, footer } = useProductPage(code);
  const brand = useProduct(code).data?.data?.product.brand;

  if (redirect) return <Redirect href={redirect} />;

  return (
    <Screen
      footer={
        footer ? <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', padding: space.lg, borderTopWidth: 1, borderTopColor: p.border }}>{footer}</View> : null
      }
    >
      <Stack.Screen options={{ title: brand ?? '' }} />
      {top}
      {details}
    </Screen>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView } from 'react-native';

import { Chip } from './Chips';
import { ProductRow } from './ProductRow';
import { Body, Button, Card, Section } from './ui';
import { useApi } from '@/lib/connection';
import { notify } from '@/lib/notify';
import { useRecord } from '@/lib/useEvents';
import { space } from '@/lib/theme';
import { t } from '@/lib/i18n';

const STORES = ['lidl', 'aldi', 'carrefour', 'auchan', 'leclerc', 'systeme-u', 'intermarche', 'monoprix', 'casino', 'picard'];
const STORE_NAME: Record<string, string> = { 'systeme-u': 'U', intermarche: 'Intermarché' };
const storeName = (s: string) => STORE_NAME[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

/** Healthier products from the same category, optionally at one store. */
export function Alternatives({ code, stores }: { code: string; stores: string[] }) {
  const api = useApi();
  const [store, setStore] = useState<string | undefined>(undefined);
  const save = useRecord();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['alternatives', code, store],
    queryFn: () => api.alternatives(code, store),
  });

  const chips = [...new Set([...stores.filter((s) => STORES.includes(s)), ...STORES])];

  return (
    <Section title={t('Better alternatives')}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {[undefined, ...chips].map((s) => (
          <Chip key={s ?? 'all'} label={s ? storeName(s) : t('Anywhere')} selected={s === store} onPress={() => setStore(s)} />
        ))}
      </ScrollView>
      <Card>
        {isLoading ? <Body muted>{t('Looking…')}</Body> : null}
        {error ? (
          <>
            <Body muted>{t('Alternatives need the server.')}</Body>
            <Button label={t('Retry')} kind="secondary" onPress={() => refetch()} />
          </>
        ) : null}
        {data && data.alternatives.length === 0 ? (
          <Body muted>{store ? t('Nothing clearly better at {store} with reliable data.', { store: storeName(store) }) : t('Nothing clearly better with reliable data.')}</Body>
        ) : null}
        {data?.alternatives.map((a) => (
          <ProductRow
            key={a.product.code}
            product={a.product}
            health={a.health}
            detail={a.reasons.slice(1, 4).join(', ')}
            onOpen={() =>
              void save({ type: 'alternative_opened', payload: { from: code, to: a.product.code, store: store ?? null } }).catch(() =>
                notify(t('Couldn’t save this choice.'), 'error'),
              )
            }
          />
        ))}
      </Card>
    </Section>
  );
}

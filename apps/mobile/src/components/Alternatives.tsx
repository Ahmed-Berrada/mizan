import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { ProductRow } from './ProductRow';
import { Body, Card, Section } from './ui';
import { useApi } from '@/lib/connection';
import { useRecord } from '@/lib/useEvents';
import { space, usePalette } from '@/lib/theme';

const STORES = ['lidl', 'aldi', 'carrefour', 'auchan', 'leclerc', 'systeme-u', 'intermarche', 'monoprix', 'casino', 'picard'];
const STORE_NAME: Record<string, string> = { 'systeme-u': 'U', intermarche: 'Intermarché' };
const storeName = (s: string) => STORE_NAME[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

/** Healthier products from the same category, optionally at one store. */
export function Alternatives({ code, stores }: { code: string; stores: string[] }) {
  const api = useApi();
  const p = usePalette();
  const [store, setStore] = useState<string | undefined>(undefined);
  const save = useRecord();
  const { data, isLoading, error } = useQuery({
    queryKey: ['alternatives', code, store],
    queryFn: () => api.alternatives(code, store),
  });

  const chips = [...new Set([...stores.filter((s) => STORES.includes(s)), ...STORES])];

  return (
    <Section title="Better alternatives">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {[undefined, ...chips].map((s) => {
          const selected = s === store;
          return (
            <Pressable
              key={s ?? 'all'}
              onPress={() => setStore(s)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: selected ? p.accent : p.border,
                backgroundColor: selected ? p.accent : 'transparent',
              }}
            >
              <Text style={{ color: selected ? p.accentText : p.text, fontWeight: '600' }}>{s ? storeName(s) : 'Anywhere'}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Card>
        {isLoading ? <Body muted>Looking…</Body> : null}
        {error ? <Body muted>Alternatives need the server.</Body> : null}
        {data && data.alternatives.length === 0 ? (
          <Body muted>Nothing clearly better{store ? ` at ${storeName(store)}` : ''} with reliable data.</Body>
        ) : null}
        {data?.alternatives.map((a) => (
          <ProductRow
            key={a.product.code}
            product={a.product}
            health={a.health}
            detail={a.reasons.slice(1, 4).join(', ')}
            onOpen={() => void save({ type: 'alternative_opened', payload: { from: code, to: a.product.code, store: store ?? null } })}
          />
        ))}
      </Card>
    </Section>
  );
}

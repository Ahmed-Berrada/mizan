import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { ProductRow } from '@/components/ProductRow';
import { SearchStatus } from '@/components/SearchStatus';
import { Paired } from '@/components/Paired';
import { Button, Field, Screen } from '@/components/ui';
import { useApi } from '@/lib/connection';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function GuardedSearch() {
  return (
    <Paired>
      <Search />
    </Paired>
  );
}

function Search() {
  const api = useApi();
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim(), 300);
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: ['search', query],
    queryFn: () => api.search(query),
    enabled: query.length >= 2,
  });

  return (
    <Screen>
      <Field label="Product, brand or barcode" value={q} onChangeText={setQ} placeholder="skyr, Milbona, pain complet…" autoFocus />
      <SearchStatus query={query} isFetching={isFetching} error={error} count={data?.products.length} onRetry={refetch} />
      {/^\d{8,14}$/.test(query) ? (
        <Button label={`Open barcode ${query}`} onPress={() => router.push({ pathname: '/product/[code]', params: { code: query } })} />
      ) : null}
      {data?.products.length === 0 ? <Button label="Quick add" kind="secondary" onPress={() => router.push('/add')} /> : null}
      {data?.products.map((hit) => (
        <ProductRow key={hit.product.code} product={hit.product} health={hit.health} detail={hit.product.quantity ?? undefined} />
      ))}
    </Screen>
  );
}

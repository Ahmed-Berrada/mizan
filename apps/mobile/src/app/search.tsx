import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { CareRow } from '@/components/CareSheet';
import { Chips } from '@/components/Chips';
import { ProductRow } from '@/components/ProductRow';
import { SearchStatus } from '@/components/SearchStatus';
import { Paired } from '@/components/Paired';
import { Button, Field, Screen } from '@/components/ui';
import { useApi } from '@/lib/connection';
import { t } from '@/lib/i18n';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setV(value), ms);
    return () => clearTimeout(timer);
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

  // Cosmetics are a second answer: a server without them just finds none.
  const care = useQuery({
    queryKey: ['care-search', query],
    queryFn: async () => (await api.careSearch(query)).products,
    enabled: query.length >= 2,
  });
  const [wanted, setWanted] = useState<'food' | 'care'>('food');
  const food = data?.products ?? [];
  const cosmetics = care.data ?? [];
  const both = food.length > 0 && cosmetics.length > 0;
  const kind = both ? wanted : cosmetics.length > 0 ? 'care' : 'food';

  return (
    <Screen>
      <Field label={t('Product, brand or barcode')} value={q} onChangeText={setQ} placeholder={t('skyr, Milbona, pain complet…')} autoFocus />
      <SearchStatus query={query} isFetching={isFetching || care.isFetching} error={error} count={data ? food.length + cosmetics.length : undefined} onRetry={refetch} />
      {/^\d{8,14}$/.test(query) ? (
        <Button label={t('Open barcode {code}', { code: query })} onPress={() => router.push({ pathname: '/product/[code]', params: { code: query } })} />
      ) : null}
      {data && !care.isFetching && food.length + cosmetics.length === 0 ? (
        <>
          <Button label={t('Quick add')} kind="secondary" onPress={() => router.push('/add')} />
          <Button label={t('Add a cosmetic')} kind="secondary" onPress={() => router.push('/care/edit')} />
        </>
      ) : null}
      {both ? (
        <Chips
          options={[
            { value: 'food', label: t('Food') },
            { value: 'care', label: t('Cosmetics') },
          ]}
          value={wanted}
          onChange={setWanted}
        />
      ) : null}
      {kind === 'food' ? food.map((hit) => (
        <ProductRow key={hit.product.code} product={hit.product} health={hit.health} detail={hit.product.quantity ?? undefined} />
      )) : cosmetics.map((c) => (
        <CareRow key={c.code} id={c.code} name={c.name} brand={c.brand} detail={c.quantity ?? undefined} />
      ))}
    </Screen>
  );
}

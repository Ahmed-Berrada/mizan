import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { ProductRow } from '@/components/ProductRow';
import { Paired } from '@/components/Paired';
import { Body, Field, Screen } from '@/components/ui';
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
  const { data, isFetching, error } = useQuery({
    queryKey: ['search', query],
    queryFn: () => api.search(query),
    enabled: query.length >= 2,
  });

  return (
    <Screen>
      <Field label="Product or brand" value={q} onChangeText={setQ} placeholder="skyr, Milbona, pain complet…" autoFocus />
      {isFetching ? <Body muted>Searching…</Body> : null}
      {error ? <Body muted>Search needs the server.</Body> : null}
      {data?.products.map((hit) => (
        <ProductRow key={hit.product.code} product={hit.product} health={hit.health} detail={hit.product.quantity ?? undefined} />
      ))}
    </Screen>
  );
}

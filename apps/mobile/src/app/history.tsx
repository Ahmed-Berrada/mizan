import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { ProductRow } from '@/components/ProductRow';
import { Body, Button, Screen } from '@/components/ui';
import { cachedProducts, eventsOfType } from '@/lib/localdb';

interface ScanPayload {
  code: string;
}

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function History() {
  const { data, refetch, isError, isPending } = useQuery({
    queryKey: ['history'],
    queryFn: async () => {
      const scans = await eventsOfType(['scan'], undefined, 200);
      const products = await cachedProducts([...new Set(scans.map((s) => (s.payload as ScanPayload).code))]);
      return scans.map((s) => ({ scan: s, product: products.get((s.payload as ScanPayload).code) ?? null }));
    },
  });

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  return (
    <Screen>
      {isError ? (
        <>
          <Body muted>Couldn’t read the history on this phone.</Body>
          <Button label="Retry" kind="secondary" onPress={() => refetch()} />
        </>
      ) : null}
      {isPending ? <Body muted>Loading…</Body> : null}
      {data && data.length === 0 ? <Body muted>Nothing scanned yet.</Body> : null}
      {data?.map(({ scan, product }) => {
        const code = (scan.payload as ScanPayload).code;
        return (
          <ProductRow
            key={scan.id}
            product={product?.product ?? { code, name: `Barcode ${code}`, brand: null }}
            health={product?.health ?? null}
            detail={`${time(scan.occurredAt)}${scan.synced ? '' : ' · not synced'}`}
          />
        );
      })}
    </Screen>
  );
}

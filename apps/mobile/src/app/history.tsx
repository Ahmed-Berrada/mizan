import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { CareRow } from '@/components/CareSheet';
import { ProductRow } from '@/components/ProductRow';
import { Body, Button, Screen } from '@/components/ui';
import type { CareResponse } from '@/lib/api';
import { cachedCare, cachedProducts, eventsOfType } from '@/lib/localdb';
import { locale, t } from '@/lib/i18n';

interface ScanPayload {
  code: string;
}

const time = (iso: string) =>
  new Date(iso).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function History() {
  const { data, refetch, isError, isPending } = useQuery({
    queryKey: ['history'],
    queryFn: async () => {
      const scans = await eventsOfType(['scan'], undefined, 200);
      const codes = [...new Set(scans.map((s) => (s.payload as ScanPayload).code))];
      const products = await cachedProducts(codes);
      const care = await cachedCare<CareResponse>(codes.map((code) => `code:${code}`));
      return scans.map((s) => {
        const { code } = s.payload as ScanPayload;
        return { scan: s, code, product: products.get(code) ?? null, cosmetic: care.get(`code:${code}`)?.product ?? null };
      });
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
          <Body muted>{t('Couldn’t read the history on this phone.')}</Body>
          <Button label={t('Retry')} kind="secondary" onPress={() => refetch()} />
        </>
      ) : null}
      {isPending ? <Body muted>{t('Loading…')}</Body> : null}
      {data && data.length === 0 ? <Body muted>{t('Nothing scanned yet.')}</Body> : null}
      {data?.map(({ scan, code, product, cosmetic }) => {
        const detail = `${time(scan.occurredAt)}${scan.synced ? '' : ` · ${t('not synced')}`}`;
        if (!product && cosmetic) return <CareRow key={scan.id} id={code} name={cosmetic.name} brand={cosmetic.brand} detail={detail} />;
        return (
          <ProductRow
            key={scan.id}
            product={product?.product ?? { code, name: t('Barcode {code}', { code }), brand: null }}
            health={product?.health ?? null}
            detail={detail}
          />
        );
      })}
    </Screen>
  );
}

import { careProducts, type CareProduct, type CareSheet, type EventType, type WatchAlert, type WatchReport } from '@mizan/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useCallback, useMemo } from 'react';

import { ApiError, type Api, type CareResponse } from './api';
import { useApi, useConnection } from './connection';
import { cacheCare, cachedCare } from './localdb';
import { useEvents, useRecord } from './useEvents';

const CARE_TYPES: EventType[] = ['care_product', 'care_product_delete'];
const READ_TYPES: EventType[] = ['watch_read'];

/** Every cosmetic I kept, newest first, including the finished ones. */
export function useMyCare(): { products: CareProduct[]; isLoading: boolean } {
  const { data, isLoading } = useEvents(CARE_TYPES);
  return { products: useMemo(() => careProducts(data ?? []), [data]), isLoading };
}

/** 12 and 13 digit codes are the same product: the extra digit is a leading zero. */
const sameCode = (a: string | null, b: string) => a !== null && a.replace(/^0+/, '') === b.replace(/^0+/, '');

/** Server first, last answer kept on the phone when it is offline or locked. */
async function kept<T>(key: string, read: () => Promise<T>): Promise<T> {
  try {
    const body = await read();
    await cacheCare(key, body);
    return body;
  } catch (error) {
    if (error instanceof ApiError && (error.offline || error.locked)) {
      const saved = (await cachedCare<T>([key])).get(key);
      if (saved) return saved;
    }
    throw error;
  }
}

/** The database's page of a barcode, or null when it doesn't know it. */
const codeQuery = (api: Api, code: string) => ({
  queryKey: ['care', 'code', code],
  queryFn: () =>
    kept(`code:${code}`, () => api.careProduct(code)).catch((error: unknown): CareResponse | null => {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }),
});

/** The sheet of a list. Lists change once a week at most, so an answer is good for the day. */
export const sheetQuery = (api: Api, text: string) => ({
  queryKey: ['care', 'text', text],
  queryFn: async (): Promise<CareSheet> => (await kept(`text:${text}`, () => api.careCheck(text))).sheet,
  staleTime: 12 * 3600_000,
});

/** Better products of the same kind. Asked of my server only, like everything about my products. */
export function useBetterCare(code: string | null, ingredients: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: ['care', 'better', code, ingredients],
    queryFn: () => kept(`better:${code}:${ingredients ?? ''}`, () => api.careBetter(code ?? '', ingredients)),
    enabled: code !== null,
  });
}

/** Is this barcode a cosmetic? Asked only when it isn't a food. */
export function useCareByCode(code: string, enabled: boolean): { known: boolean; isLoading: boolean } {
  const api = useApi();
  const mine = useMyCare();
  const query = useQuery({ ...codeQuery(api, code), enabled });
  return {
    known: enabled && (Boolean(query.data) || mine.products.some((p) => sameCode(p.code, code))),
    isLoading: enabled && (query.isLoading || mine.isLoading),
  };
}

/** A cosmetic by barcode or by my own id: my version first, completed by the database. */
export function useCareItem(id: string) {
  const api = useApi();
  const { products, isLoading } = useMyCare();
  const byCode = /^\d+$/.test(id);
  const mine = products.find((p) => p.productId === id || (byCode && sameCode(p.code, id))) ?? null;
  const code = mine?.code ?? (byCode ? id : null);
  const found = useQuery({ ...codeQuery(api, code ?? ''), enabled: !isLoading && code !== null });
  // The list I kept is the one that counts: a contributor may have changed the other since.
  const text = mine ? mine.ingredients : null;
  const own = useQuery({ ...sheetQuery(api, text ?? ''), enabled: text !== null });
  return {
    mine,
    found: found.data?.product ?? null,
    code,
    sheet: (text !== null ? own.data : found.data?.sheet) ?? null,
    isLoading: isLoading || (text !== null ? own.isLoading : found.isLoading),
    error: (text !== null ? own.error : found.error) as ApiError | null,
    refetch: () => (text !== null ? own.refetch() : found.refetch()),
  };
}

/** Keep, change or finish a cosmetic. Returns its id. */
export function useSaveCare() {
  const save = useRecord();
  return useCallback(
    async (product: Omit<CareProduct, 'productId'> & { productId?: string }): Promise<string> => {
      const productId = product.productId ?? randomUUID();
      await save({ type: 'care_product', payload: { ...product, productId } });
      return productId;
    },
    [save],
  );
}

export function useWatch(): { report: WatchReport | null; unread: WatchAlert[]; markRead: (alertId: string) => Promise<void> } {
  const api = useApi();
  const { conn } = useConnection();
  const queryClient = useQueryClient();
  const save = useRecord();
  const { data: read } = useEvents(READ_TYPES);
  const { data } = useQuery({ queryKey: ['care', 'watch'], queryFn: () => kept('watch', () => api.careWatch()), enabled: conn !== null });
  const unread = useMemo(() => {
    if (!read || !data) return [];
    const done = new Set(read.map((e) => (e.payload as { alertId: string }).alertId));
    return data.alerts.filter((a) => !done.has(a.id));
  }, [data, read]);
  const markRead = useCallback(
    async (alertId: string) => {
      await save({ type: 'watch_read', payload: { alertId } });
      await queryClient.invalidateQueries({ queryKey: ['care', 'watch'] });
    },
    [save, queryClient],
  );
  return { report: data ?? null, unread, markRead };
}

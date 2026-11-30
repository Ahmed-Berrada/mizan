import { useQuery } from '@tanstack/react-query';

import { ApiError, type ProductResponse } from './api';
import { useApi } from './connection';
import { cachedProduct, cacheProduct } from './localdb';

export interface ProductResult {
  data: ProductResponse | null;
  /** True when shown from the phone's cache because the server is unreachable or locked. */
  fromCache: boolean;
}

/** Server first, phone cache when offline or locked. 404 means the product isn't known. */
export function useProduct(code: string) {
  const api = useApi();
  return useQuery<ProductResult, ApiError>({
    queryKey: ['product', code],
    queryFn: async () => {
      try {
        const data = await api.product(code);
        await cacheProduct(data);
        return { data, fromCache: false };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return { data: null, fromCache: false };
        const cached = await cachedProduct(code);
        if (cached && error instanceof ApiError && (error.offline || error.locked)) return { data: cached, fromCache: true };
        throw error;
      }
    },
  });
}

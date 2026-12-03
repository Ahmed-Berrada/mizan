import type { Confidence, HealthScore, MizanEvent, Product, ScoreLabel } from '@mizan/core';

/** Typed client for the Mizan server (apps/server). Pure: `fetch` is injectable for tests. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
    this.name = 'ApiError';
  }

  /** The server is unreachable (no network, Tailscale off, server down). */
  get offline(): boolean {
    return this.status === 0;
  }

  /** The vault is locked after a restart: the passphrase is needed. */
  get locked(): boolean {
    return this.status === 423;
  }
}

export interface Connection {
  serverUrl: string;
  token?: string;
}

export interface Status {
  initialized: boolean;
  unlocked: boolean;
  foods: { productCount: number; builtAt: string | null };
}

export interface ProductResponse {
  product: Product;
  health: HealthScore;
}

export interface SearchHit {
  product: Product;
  health: { score: number | null; label: ScoreLabel | null; confidence: Confidence };
}

export interface Alternative extends SearchHit {
  /** Why it was suggested, for display. */
  reasons: string[];
}

export interface StoredEvent {
  id: string;
  seq: number;
  type: string;
  occurredAt: string;
  payload: unknown;
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * https:// is required: the passphrase and the device token travel in requests. Plain http is
 * only allowed for local development hosts.
 */
export function normalizeServerUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withScheme);
  const local = ['localhost', '127.0.0.1', '10.0.2.2'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && local)) {
    throw new Error('The server address must use https://');
  }
  return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
}

export function createApi(conn: Connection, fetchImpl: Fetch = fetch) {
  const base = normalizeServerUrl(conn.serverUrl);

  async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<T> {
    const headers = new Headers(init.headers);
    if (conn.token) headers.set('authorization', `Bearer ${conn.token}`);
    if (init.body) headers.set('content-type', 'application/json');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, { ...init, headers, signal: controller.signal });
    } catch {
      throw new ApiError(0, 'offline');
    } finally {
      clearTimeout(timer);
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new ApiError(res.status, body.error ?? 'error');
    return body as T;
  }

  const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) });

  return {
    status: () => request<Status>('/api/status'),
    init: (passphrase: string) => post<{ ok: true }>('/api/init', { passphrase }),
    unlock: (passphrase: string) => post<{ ok: true }>('/api/unlock', { passphrase }),
    pair: (passphrase: string, name: string) =>
      post<{ token: string; device: { id: string; name: string } }>('/api/devices', { passphrase, name }),
    me: () => request<{ device: { id: string; name: string } }>('/api/me'),
    product: (code: string) => request<ProductResponse>(`/api/products/${encodeURIComponent(code)}`),
    alternatives: (code: string, store?: string) =>
      request<{ alternatives: Alternative[] }>(
        `/api/products/${encodeURIComponent(code)}/alternatives${store ? `?store=${encodeURIComponent(store)}` : ''}`,
      ),
    search: (q: string, limit = 20) =>
      request<{ products: SearchHit[] }>(`/api/search?q=${encodeURIComponent(q)}&limit=${limit}`),
    pushEvents: (events: MizanEvent[]) =>
      post<{ received: number; added: number; rejected?: string[] }>('/api/events', { events }),
    pullEvents: (since: number, limit = 500) =>
      request<{ events: StoredEvent[]; next: number }>(`/api/events?since=${since}&limit=${limit}`),
  };
}

export type Api = ReturnType<typeof createApi>;

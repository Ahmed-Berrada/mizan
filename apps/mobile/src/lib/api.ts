import type { BeautyProduct, CareAlternatives, CareSheet, Confidence, HealthScore, MizanEvent, Product, PushSettings, Question, QuestionSetting, ScoreLabel, WatchReport } from '@mizan/core';

// Also reads the phone's language: every request says it.
import { language } from './i18n';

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

const lockedListeners = new Set<() => void>();

/** Told whenever any request is answered \"locked\" (423). */
export function onServerLocked(listener: () => void): () => void {
  lockedListeners.add(listener);
  return () => void lockedListeners.delete(listener);
}

export interface Connection {
  serverUrl: string;
  token?: string;
}

/** Sent with every sync answer. Servers before 2026-12-28 don't send it. */
export interface ServerOrigin {
  /** Changes when a snapshot is restored on the server: everything must be sent again. */
  dbId: string;
  /** Changes when the server or the shared rules do: rejected events are worth a retry. */
  version: string;
}

export interface Status {
  initialized: boolean;
  unlocked: boolean;
  /** Server files are missing: it needs a restore. Neither init nor unlock will work. */
  damaged?: boolean;
  version?: string;
  foods: { productCount: number; builtAt: string | null };
}

export interface ProductResponse {
  product: Product;
  health: HealthScore;
}

/** A cosmetic from the server's database, with what the official lists say of its ingredients. */
export interface CareResponse {
  product: BeautyProduct;
  sheet: CareSheet;
}

export interface SearchHit {
  product: Product;
  /** Usable calories per 100 g, corrected or estimated; null when unknown. */
  kcal: number | null;
  health: { score: number | null; label: ScoreLabel | null; confidence: Confidence };
  /** The one to take when nobody chooses. */
  preferred?: boolean;
  /** Its energy can't be right: never chosen for me. */
  doubtful?: boolean;
}

export interface Alternative extends Omit<SearchHit, 'kcal' | 'preferred' | 'doubtful'> {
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

/** The iPhone Shortcut's token, as far as the app may know it. */
export interface HealthLink {
  createdAt: string;
  last: { at: string; days: number; nights: number; workouts?: number; ignored: string[] } | null;
}

/** Where the browser of this phone receives notifications. */
export interface PushAddress {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  /** The times of the questions are read on this clock. */
  zone: string;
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

export function createApi(conn: Connection, fetchImpl: Fetch = fetch, signal?: AbortSignal) {
  const base = normalizeServerUrl(conn.serverUrl);

  async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 15_000, read: (res: Response) => Promise<unknown> = (res) => res.json()): Promise<T> {
    const headers = new Headers(init.headers);
    if (conn.token) headers.set('authorization', `Bearer ${conn.token}`);
    // The server writes its sentences in this language.
    headers.set('accept-language', language());
    if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, timeoutMs);
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort);
    let res: Response;
    let body: { error?: string };
    try {
      res = await fetchImpl(`${base}${path}`, { ...init, headers, signal: controller.signal });
      // A success that can't be read whole didn't come whole from the server: never trust it.
      body = (await (res.ok ? read(res) : res.json().catch(() => ({})))) as { error?: string };
    } catch {
      throw new ApiError(0, 'offline');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    if (res.status === 423) lockedListeners.forEach((listener) => listener());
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
    me: () => request<{ device: { id: string; name: string } } & Partial<ServerOrigin>>('/api/me'),
    product: (code: string) => request<ProductResponse>(`/api/products/${encodeURIComponent(code)}`),
    alternatives: (code: string, store?: string) =>
      request<{ alternatives: Alternative[] }>(
        `/api/products/${encodeURIComponent(code)}/alternatives${store ? `?store=${encodeURIComponent(store)}` : ''}`,
      ),
    search: (q: string, limit = 20) =>
      request<{ products: SearchHit[] }>(`/api/search?q=${encodeURIComponent(q)}&limit=${limit}`),
    careProduct: (code: string) => request<CareResponse>(`/api/care/products/${encodeURIComponent(code)}`),
    careSearch: (q: string) => request<{ products: BeautyProduct[] }>(`/api/care/search?q=${encodeURIComponent(q)}&limit=20`),
    careCheck: (ingredients: string) => post<{ sheet: CareSheet }>('/api/care/check', { ingredients }),
    /** Better cosmetics of the same kind. `ingredients`: my own list, when it isn't the database's. */
    careBetter: (code: string, ingredients: string | null) => post<CareAlternatives>('/api/care/better', ingredients === null ? { code } : { code, ingredients }),
    /** The text of a photographed ingredient list, read on my server. */
    carePhoto: (jpeg: Blob) =>
      request<{ text: string }>('/api/care/photo', { method: 'POST', body: jpeg, headers: { 'content-type': 'image/jpeg' } }, 60_000),
    /** A dictated meal as text, read on my server. */
    speech: (sound: Uint8Array<ArrayBuffer>) =>
      request<{ text: string }>('/api/speech', { method: 'POST', body: sound, headers: { 'content-type': 'application/octet-stream' } }, 60_000),
    careWatch: () => request<WatchReport>('/api/care/watch'),
    pushEvents: (events: MizanEvent[]) =>
      post<{ received: number; added: number; rejected?: string[] } & Partial<ServerOrigin>>('/api/events', { events }),
    pullEvents: (since: number, limit = 500) =>
      request<{ events: StoredEvent[]; next: number } & Partial<ServerOrigin>>(`/api/events?since=${since}&limit=${limit}`),
    healthLink: () => request<{ link: HealthLink | null }>('/api/health-token'),
    createHealthToken: (zone: string) => post<{ token: string }>('/api/health-token', { zone }),
    revokeHealthToken: () => request<{ ok: true }>('/api/health-token', { method: 'DELETE' }),
    push: () => request<PushSettings>('/api/push'),
    savePushAddress: (address: PushAddress) => request<{ ok: true }>('/api/push/address', { method: 'PUT', body: JSON.stringify(address) }),
    deletePushAddress: () => request<{ ok: true }>('/api/push/address', { method: 'DELETE' }),
    saveQuestion: (question: Question, setting: QuestionSetting & { zone: string }) =>
      request<{ ok: true }>(`/api/push/questions/${question}`, { method: 'PUT', body: JSON.stringify(setting) }),
    /** Any answer: a phone that couldn't be reached is no longer asked. */
    answerQuestion: (question: Question, date: string) => post<{ ok: true }>('/api/push/answer', { question, date }),
    photo: (id: string) => request<Blob>(`/api/photos/${id}`, { cache: 'no-store' }, 60_000, (res) => res.blob()),
    savePhoto: (id: string, jpeg: Blob) =>
      request<{ ok: true }>(`/api/photos/${id}`, { method: 'PUT', body: jpeg, headers: { 'content-type': 'image/jpeg' } }, 60_000),
    deletePhoto: (id: string) => request<{ ok: true; unreadableSnapshots: number }>(`/api/photos/${id}`, { method: 'DELETE' }, 60_000),
  };
}

export type Api = ReturnType<typeof createApi>;

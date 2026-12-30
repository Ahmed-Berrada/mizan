import { ApiError, createApi, onServerLocked, normalizeServerUrl, type Fetch } from '../api';

const json = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

describe('normalizeServerUrl', () => {
  it('adds https and trims slashes', () => {
    expect(normalizeServerUrl(' box.tail.ts.net:10000/ ')).toBe('https://box.tail.ts.net:10000');
    expect(normalizeServerUrl('http://localhost:8795')).toBe('http://localhost:8795');
  });

  it('refuses cleartext and odd schemes for real servers', () => {
    expect(() => normalizeServerUrl('http://box.tail.ts.net:10000')).toThrow('https');
    expect(() => normalizeServerUrl('javascript://alert(1)')).toThrow('https');
  });
});

describe('createApi', () => {
  it('sends the bearer token and parses JSON', async () => {
    const calls: { url: string; auth: string | null }[] = [];
    const fetchImpl: Fetch = async (url, init) => {
      calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
      return json(200, { device: { id: '1', name: 'phone' } });
    };
    const api = createApi({ serverUrl: 'box:10000', token: 'mzn_x' }, fetchImpl);
    await expect(api.me()).resolves.toEqual({ device: { id: '1', name: 'phone' } });
    expect(calls).toEqual([{ url: 'https://box:10000/api/me', auth: 'Bearer mzn_x' }]);
  });

  it('maps server errors and network failures', async () => {
    const locked = createApi({ serverUrl: 'box' }, async () => json(423, { error: 'locked' }));
    await expect(locked.me()).rejects.toMatchObject({ status: 423, code: 'locked', locked: true });
    const down = createApi({ serverUrl: 'box' }, async () => {
      throw new TypeError('Network request failed');
    });
    const err = await down.me().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).offline).toBe(true);
  });

  it('encodes search queries and store filters', async () => {
    const urls: string[] = [];
    const api = createApi({ serverUrl: 'box' }, async (url) => {
      urls.push(url);
      return json(200, { products: [], alternatives: [] });
    });
    await api.search('pâte & co');
    await api.alternatives('3017620422003', 'lidl');
    expect(urls).toEqual([
      'https://box/api/search?q=p%C3%A2te%20%26%20co&limit=20',
      'https://box/api/products/3017620422003/alternatives?store=lidl',
    ]);
  });

  it('never takes a success without readable JSON for an answer', async () => {
    const broken = { ok: true, status: 200, json: async () => JSON.parse('<html>') } as unknown as Response;
    await expect(createApi({ serverUrl: 'box' }, async () => broken).pushEvents([])).rejects.toMatchObject({ offline: true });
  });

  it('can be cancelled from outside', async () => {
    const controller = new AbortController();
    const hang: Fetch = (_url, init) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const call = createApi({ serverUrl: 'box' }, hang, controller.signal).me();
    controller.abort();
    await expect(call).rejects.toMatchObject({ offline: true });
  });
});

it('tells of every locked answer, and of nothing else, until unsubscribed', async () => {
  const heard = jest.fn();
  const stop = onServerLocked(heard);
  const answering = (status: number) => createApi({ serverUrl: 'https://box' }, async () => new Response('{}', { status }));
  for (const status of [200, 401, 500]) await answering(status).me().catch(() => undefined);
  expect(heard).not.toHaveBeenCalled();
  await answering(423).me().catch(() => undefined);
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
  await answering(423).me().catch(() => undefined);
  expect(heard).toHaveBeenCalledTimes(1);
});

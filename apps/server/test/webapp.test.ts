import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { webApp } from '../src/webapp';

function site() {
  const root = mkdtempSync(join(tmpdir(), 'mizan-web-'));
  const dir = join(root, 'web');
  mkdirSync(join(dir, '_expo'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<html>app</html>');
  writeFileSync(join(dir, '_expo', '[id]-1.js'), 'code');
  writeFileSync(join(root, 'secret.txt'), 'secret');
  const app = new Hono();
  app.get('/api/x', (c) => c.text('api'));
  app.use('*', webApp(dir));
  return app;
}

describe('web app', () => {
  it('serves files, client routes and leaves the API alone', async () => {
    const app = site();
    expect(await (await app.request('/')).text()).toContain('app');
    expect(await (await app.request('/product/3017620422003')).text()).toContain('app');
    expect(await (await app.request('/api/x')).text()).toBe('api');
    const js = await app.request('/_expo/%5Bid%5D-1.js');
    expect(js.headers.get('content-type')).toContain('javascript');
    expect(js.headers.get('cache-control')).toContain('immutable');
    expect((await app.request('/')).headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('never leaves its folder and reports missing assets', async () => {
    const app = site();
    for (const p of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/_expo/..%2f..%2fsecret.txt', '/missing.js', '/%zz.js'])
      expect((await app.request(p)).status).toBe(404);
  });
});

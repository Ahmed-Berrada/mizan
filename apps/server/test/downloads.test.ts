import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { setup } from './helpers';

describe('downloads', () => {
  it('serves only release APKs, only to the allowlisted identity', async () => {
    const t = setup();
    mkdirSync(t.releasesDir, { recursive: true });
    writeFileSync(join(t.releasesDir, 'mizan-1.0.0.apk'), 'apk-bytes');
    writeFileSync(join(t.releasesDir, 'secret.txt'), 'nope');

    expect((await t.request('/download', { login: null })).status).toBe(403);
    const page = await t.request('/download');
    expect(await page.text()).toContain('mizan-1.0.0.apk');

    const apk = await t.request('/download/mizan-1.0.0.apk');
    expect(apk.status).toBe(200);
    expect(apk.headers.get('content-type')).toBe('application/vnd.android.package-archive');
    expect(await apk.text()).toBe('apk-bytes');

    for (const bad of ['secret.txt', '..%2Fdata%2Fvault.json', 'mizan-1.0.0.apk%00.txt']) {
      expect((await t.request(`/download/${bad}`)).status).toBe(404);
    }
  });
});

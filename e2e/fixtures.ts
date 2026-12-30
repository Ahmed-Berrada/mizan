import { expect, test as base, type Page } from '@playwright/test';

import { startServer, type Server } from './server';

/** Made up for these tests; the vault it opens is thrown away with them. */
export const PASSPHRASE = 'made up passphrase for browser tests';

interface Fixtures {
  server: Server;
  /** The app, paired with a new vault, on the Today tab. */
  app: Page;
}

export const test = base.extend<Fixtures>({
  server: async ({}, use) => {
    const server = await startServer();
    await use(server);
    await server.close();
  },
  app: async ({ page, server }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(server.url);
    await page.getByLabel('New passphrase (12+ characters)').fill(PASSPHRASE);
    await page.getByLabel('Repeat passphrase').fill(PASSPHRASE);
    await page.getByRole('button', { name: 'Create vault and pair' }).click();
    await expect(page.getByRole('tab', { name: /Today/ })).toBeVisible();
    await use(page);
    expect(errors, 'errors thrown by the page').toEqual([]);
  },
});

/** What reached the server, which is what counts: the screen alone could be the phone's copy. */
export async function events<T>(page: Page, server: Server, type: string): Promise<T[]> {
  const token = await page.evaluate(() => localStorage.getItem('mizan.token'));
  const res = await page.request.get(`${server.url}/api/events?limit=1000`, { headers: { authorization: `Bearer ${token}` } });
  const body = (await res.json()) as { events: { type: string; payload: T }[] };
  return body.events.filter((e) => e.type === type).map((e) => e.payload);
}

export { expect };

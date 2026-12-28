import { t } from '@mizan/core';
import { Hono } from 'hono';
import { expect, it } from 'vitest';

import { requestLanguage } from '../src/language';

const ask = (app: Hono, language?: string) => app.request('/', { headers: language ? { 'accept-language': language } : {} });

it('gives two requests at once their own language', async () => {
  let arrived = 0;
  let release = () => {};
  const both = new Promise<void>((done) => (release = done));
  const app = new Hono();
  app.use('*', requestLanguage);
  app.get('/', async (c) => {
    // Neither answers before the other is inside too.
    if (++arrived === 2) release();
    await both;
    return c.text(t('more protein'));
  });
  const [fr, en] = await Promise.all([ask(app, 'fr-FR,fr;q=0.9'), ask(app, 'en-US,fr;q=0.5')]);
  expect([await fr.text(), await en.text()]).toEqual(['plus de protéines', 'more protein']);
  expect(t('more protein')).toBe('more protein');
});

it('answers in English without a header or for another language', async () => {
  const app = new Hono();
  app.use('*', requestLanguage);
  app.get('/', (c) => c.text(t('more protein')));
  for (const language of [undefined, 'de-DE', 'frr']) expect(await (await ask(app, language)).text()).toBe('more protein');
});

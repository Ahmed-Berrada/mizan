import { careProducts, careSheet } from '@mizan/core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import type { BeautyDb } from './beauty';
import type { CareOptions } from './careoptions';
import { MAX_PHOTO_BYTES, type PhotoReader } from './ocr';
import { RateLimiter } from './ratelimit';
import { eventsOfTypes } from './userdb';
import type { Vault } from './vault';
import type { CareWatch } from './watch';

export const PHOTO_PATH = '/api/care/photo';

interface CareDeps {
  vault: Vault;
  beauty: BeautyDb;
  watch: CareWatch;
  options: CareOptions;
  readPhoto: PhotoReader;
}

const checkSchema = z.object({ ingredients: z.string().max(10_000) });
const betterSchema = checkSchema.partial().extend({ code: z.string().regex(/^\d{6,14}$/) });
const searchSchema = z.object({ q: z.string().trim().min(1).max(100), limit: z.coerce.number().int().min(1).max(50).default(10) });

const PHOTO_STATUS = { bad_photo: 400, unreadable: 422, busy: 503, no_reader: 501 } as const;

/** Cosmetics. Mounted on /api/care behind the identity and device checks. */
export function careRoutes({ vault, beauty, watch, options, readPhoto }: CareDeps): Hono {
  const app = new Hono();
  // Reading a photo is the only heavy work a request can ask for.
  const photos = new RateLimiter(10, 60_000);

  app.get('/products/:code', (c) => {
    const code = c.req.param('code');
    if (!/^\d{6,14}$/.test(code)) return c.json({ error: 'invalid_code' }, 400);
    const product = beauty.product(code);
    if (!product) return c.json({ error: 'not_found' }, 404);
    return c.json({ product, sheet: careSheet(product.ingredients, watch.index) });
  });

  app.get('/search', (c) => {
    const parsed = searchSchema.safeParse(c.req.query());
    if (!parsed.success) return c.json({ error: 'invalid_query' }, 400);
    return c.json({ products: beauty.search(parsed.data.q, parsed.data.limit) });
  });

  // The sheet of a list I typed, pasted or photographed.
  app.post('/check', async (c) => {
    const parsed = checkSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: 'invalid_body' }, 400);
    return c.json({ sheet: careSheet(parsed.data.ingredients, watch.index) });
  });

  // Better products of the same kind, for the database's list or for mine.
  app.post('/better', async (c) => {
    const parsed = betterSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: 'invalid_body' }, 400);
    return c.json(await options.better(parsed.data.code, parsed.data.ingredients ?? null));
  });

  app.post('/photo', bodyLimit({ maxSize: MAX_PHOTO_BYTES, onError: (c) => c.json({ error: 'body_too_large' }, 413) }), async (c) => {
    const wait = photos.hit('photo');
    if (wait > 0) {
      c.header('Retry-After', String(wait));
      return c.json({ error: 'rate_limited' }, 429);
    }
    const result = await readPhoto(new Uint8Array(await c.req.arrayBuffer()));
    return result.ok ? c.json({ text: result.text }) : c.json({ error: result.reason }, PHOTO_STATUS[result.reason]);
  });

  app.get('/watch', (c) => c.json(watch.report(careProducts(eventsOfTypes(vault.database, ['care_product', 'care_product_delete'])))));

  return app;
}

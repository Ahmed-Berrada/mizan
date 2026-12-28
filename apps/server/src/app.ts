import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';

import { healthScore, looseEventBatchSchema, splitValidEvents, rankAlternatives, type Per100g, type Product } from '@mizan/core';

import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';

import { downloadPage, listReleases, releasePath } from './downloads';
import { careRoutes, PHOTO_PATH } from './care';
import type { BeautyDb } from './beauty';
import type { FoodDb } from './foods';
import type { PhotoReader } from './ocr';
import { RateLimiter } from './ratelimit';
import {
  allCorrections,
  createDevice,
  dbId,
  deviceForToken,
  eventsSince,
  insertEvents,
  listDevices,
  revokeDevice,
  type Device,
} from './userdb';
import { SERVER_VERSION } from './version';
import { MIN_PASSPHRASE, VaultError, type UnlockResult, type Vault } from './vault';
import type { CareWatch } from './watch';
import { webApp } from './webapp';

/** Header set by `tailscale serve` for requests from a tailnet user. */
export const TAILSCALE_LOGIN_HEADER = 'tailscale-user-login';

export interface AppDeps {
  vault: Vault;
  foods: FoodDb;
  beauty: BeautyDb;
  /** Official lists for cosmetics, and their weekly refresh. */
  watch: CareWatch;
  readPhoto: PhotoReader;
  /** Lower-cased Tailscale logins allowed in. Empty = no identity check (local dev only). */
  allowedLogins: string[];
  /** Folder with release APKs offered on /download. */
  releasesDir?: string;
  /** Folder with the web build of the app, served at /. */
  webDir?: string;
}

type Env = { Variables: { device: Device; identity: string } };

const passphraseSchema = z.object({ passphrase: z.string().min(MIN_PASSPHRASE).max(1024) });
const pairSchema = passphraseSchema.extend({ name: z.string().trim().min(1).max(60) });
const searchSchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const alternativesSchema = z.object({
  store: z
    .string()
    .regex(/^[a-z-]{2,30}$/)
    .optional(),
});
const sinceSchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});

const error = (c: Context, status: 400 | 401 | 403 | 404 | 409 | 413 | 423 | 429 | 500 | 503, code: string) =>
  c.json({ error: code }, status);

function unlockFailure(c: Context, result: Exclude<UnlockResult, { ok: true }>) {
  if (result.reason === 'locked_out') {
    c.header('Retry-After', String(result.retryAfterSeconds));
    return error(c, 429, 'locked_out');
  }
  if (result.reason === 'not_initialized') return error(c, 409, 'not_initialized');
  if (result.reason === 'vault_damaged') return error(c, 500, 'vault_damaged');
  if (result.reason === 'storage_error') return error(c, 503, 'storage_error');
  return error(c, 401, 'wrong_passphrase');
}

async function readJson<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  const body: unknown = await c.req.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

/** Apply my own label corrections over the source data. */
function corrector(vault: Vault): (product: Product) => Product {
  const corrections = allCorrections(vault.database);
  return (product) => {
    const values = corrections.get(product.code) ?? {};
    const keys = Object.keys(values) as (keyof Per100g)[];
    if (keys.length === 0) return product;
    return { ...product, per100g: { ...product.per100g, ...values }, corrected: keys };
  };
}

export function createApp({ vault, foods, beauty, watch, readPhoto, allowedLogins, releasesDir, webDir }: AppDeps): Hono<Env> {
  const app = new Hono<Env>();
  /** Lets a phone notice a restored database (resend everything) or an updated server (retry rejects). */
  const origin = () => ({ dbId: dbId(vault.database), version: SERVER_VERSION });
  const general = new RateLimiter(300, 60_000);
  const sensitive = new RateLimiter(10, 60_000);

  app.use('*', secureHeaders());
  const smallBody = bodyLimit({ maxSize: 256 * 1024, onError: (c) => error(c, 413, 'body_too_large') });
  // A photo is larger: its route has its own limit, checked after the device token.
  app.use('*', (c, next) => (c.req.path === PHOTO_PATH ? next() : smallBody(c, next)));

  // Liveness for the container healthcheck: no data, no identity needed.
  app.get('/healthz', (c) => c.text('ok'));

  // Layer 2a: only allowlisted Tailscale identities get in (API and app downloads).
  const identity: MiddlewareHandler<Env> = async (c, next) => {
    const login = (c.req.header(TAILSCALE_LOGIN_HEADER) ?? '').toLowerCase();
    if (allowedLogins.length > 0 && !allowedLogins.includes(login)) return error(c, 403, 'forbidden');
    c.set('identity', login || 'local');
    const wait = general.hit(login || 'local');
    if (wait > 0) {
      c.header('Retry-After', String(wait));
      return error(c, 429, 'rate_limited');
    }
    await next();
  };
  app.use('/api/*', identity);
  app.use('/download', identity);
  app.use('/download/*', identity);

  // The app itself, for installing on a phone that isn't paired yet (tailnet identity only).
  app.get('/download', (c) => c.html(downloadPage(releasesDir ? listReleases(releasesDir) : [])));
  app.get('/download/:file', (c) => {
    const path = releasesDir ? releasePath(releasesDir, c.req.param('file')) : null;
    if (!path) return error(c, 404, 'not_found');
    c.header('content-type', 'application/vnd.android.package-archive');
    c.header('content-disposition', `attachment; filename="${c.req.param('file')}"`);
    return c.body(Readable.toWeb(createReadStream(path)) as ReadableStream);
  });

  const sensitiveLimit: MiddlewareHandler<Env> = async (c, next) => {
    const wait = sensitive.hit(c.get('identity'));
    if (wait > 0) {
      c.header('Retry-After', String(wait));
      return error(c, 429, 'rate_limited');
    }
    await next();
  };

  // Layer 2b: every data route needs an unlocked vault and a valid device token.
  const requireDevice: MiddlewareHandler<Env> = async (c, next) => {
    if (!vault.unlocked) return error(c, 423, 'locked');
    const auth = c.req.header('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const device = token ? deviceForToken(vault.database, token) : null;
    if (!device) return error(c, 401, 'unauthorized');
    c.set('device', device);
    await next();
  };

  app.get('/api/status', (c) =>
    c.json({
      initialized: vault.initialized,
      unlocked: vault.unlocked,
      damaged: vault.damaged,
      version: SERVER_VERSION,
      foods: foods.meta(),
    }),
  );

  app.post('/api/init', sensitiveLimit, async (c) => {
    if (vault.initialized) return error(c, 409, 'already_initialized');
    const body = await readJson(c, passphraseSchema);
    if (!body) return error(c, 400, 'invalid_body');
    try {
      await vault.init(body.passphrase);
    } catch (err) {
      if (err instanceof VaultError) return error(c, 500, 'vault_damaged');
      if (vault.initialized) return error(c, 409, 'already_initialized');
      throw err;
    }
    return c.json({ ok: true }, 201);
  });

  app.post('/api/unlock', sensitiveLimit, async (c) => {
    const body = await readJson(c, passphraseSchema);
    if (!body) return error(c, 400, 'invalid_body');
    const result = await vault.unlock(body.passphrase);
    return result.ok ? c.json({ ok: true }) : unlockFailure(c, result);
  });

  app.post('/api/devices', sensitiveLimit, async (c) => {
    const body = await readJson(c, pairSchema);
    if (!body) return error(c, 400, 'invalid_body');
    const result = await vault.unlock(body.passphrase);
    if (!result.ok) return unlockFailure(c, result);
    const { device, token } = createDevice(vault.database, body.name);
    return c.json({ device, token }, 201);
  });

  app.delete('/api/devices/:id', sensitiveLimit, async (c) => {
    const body = await readJson(c, passphraseSchema);
    if (!body) return error(c, 400, 'invalid_body');
    const result = await vault.unlock(body.passphrase);
    if (!result.ok) return unlockFailure(c, result);
    return revokeDevice(vault.database, c.req.param('id')) ? c.json({ ok: true }) : error(c, 404, 'not_found');
  });

  app.get('/api/devices', requireDevice, (c) => c.json({ devices: listDevices(vault.database) }));

  app.get('/api/me', requireDevice, (c) => c.json({ device: c.get('device'), ...origin() }));

  app.get('/api/products/:code', requireDevice, (c) => {
    const code = c.req.param('code');
    if (!/^\d{6,14}$/.test(code)) return error(c, 400, 'invalid_code');
    const found = foods.product(code);
    const product = found ? corrector(vault)(found) : null;
    return product
      ? c.json({ product, health: healthScore(product, foods.categoryStats(product.category)) })
      : error(c, 404, 'not_found');
  });

  app.get('/api/products/:code/alternatives', requireDevice, (c) => {
    const code = c.req.param('code');
    const parsed = alternativesSchema.safeParse(c.req.query());
    if (!/^\d{6,14}$/.test(code) || !parsed.success) return error(c, 400, 'invalid_query');
    const found = foods.product(code);
    if (!found) return error(c, 404, 'not_found');
    const correct = corrector(vault);
    const product = correct(found);
    if (!product.category) return c.json({ alternatives: [] });
    const store = parsed.data.store;
    const candidates = foods.candidates(product.category, store, 400).map(correct);
    const stats = foods.categoryStats(product.category);
    const alternatives = rankAlternatives(product, candidates, { store, limit: 10, stats }).map((a) => ({
      product: a.product,
      health: { score: a.health.score, label: a.health.label, confidence: a.health.confidence },
      reasons: a.reasons,
    }));
    return c.json({ alternatives });
  });

  app.get('/api/search', requireDevice, (c) => {
    const parsed = searchSchema.safeParse(c.req.query());
    if (!parsed.success) return error(c, 400, 'invalid_query');
    const products = foods.search(parsed.data.q, parsed.data.limit).map(corrector(vault));
    return c.json({
      products: products.map((product) => {
        const health = healthScore(product, foods.categoryStats(product.category));
        return { product, health: { score: health.score, label: health.label, confidence: health.confidence } };
      }),
    });
  });

  app.use('/api/care/*', requireDevice);
  app.route('/api/care', careRoutes({ vault, beauty, watch, readPhoto }));

  app.post('/api/events', requireDevice, async (c) => {
    const body = await readJson(c, looseEventBatchSchema);
    if (!body) return error(c, 400, 'invalid_body');
    const { valid, rejected } = splitValidEvents(body.events);
    const added = valid.length ? insertEvents(vault.database, c.get('device').id, valid) : 0;
    return c.json({ received: body.events.length, added, rejected, ...origin() });
  });

  app.get('/api/events', requireDevice, (c) => {
    const parsed = sinceSchema.safeParse(c.req.query());
    if (!parsed.success) return error(c, 400, 'invalid_query');
    const events = eventsSince(vault.database, parsed.data.since, parsed.data.limit);
    return c.json({ events, next: events.at(-1)?.seq ?? parsed.data.since, ...origin() });
  });

  // The app itself, for the phone's browser. Same identity check, separate from the API's rate
  // limit: opening the app loads dozens of files at once.
  if (webDir) {
    app.use('*', async (c, next) => {
      if (/^\/(api|download|healthz)(\/|$)/.test(c.req.path)) return next();
      const login = (c.req.header(TAILSCALE_LOGIN_HEADER) ?? '').toLowerCase();
      if (allowedLogins.length > 0 && !allowedLogins.includes(login)) return error(c, 403, 'forbidden');
      await next();
    });
    const serveApp = webApp(webDir);
    app.use('*', (c, next) => (/^\/(api|download|healthz)(\/|$)/.test(c.req.path) ? next() : serveApp(c, next)));
  }

  app.notFound((c) => error(c, 404, 'not_found'));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: 'internal' }, 500);
  });

  return app;
}

import type { CareAlternatives } from '@mizan/core';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { jpegSize, MAX_PHOTO_BYTES, photoReader, type PhotoReader } from '../src/ocr';
import { setup } from './helpers';

/** The start of a JPEG: headers only, enough for the size check. */
function jpeg(width: number, height: number, padding = 0): Uint8Array<ArrayBuffer> {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0];
  return new Uint8Array([...head, ...new Array<number>(padding).fill(0)]);
}

type World = ReturnType<typeof setup>;
const post = (t: World, token: string | undefined, body: Uint8Array<ArrayBuffer>) =>
  t.request('/api/care/photo', { method: 'POST', body, headers: { 'content-type': 'image/jpeg', ...(token ? { authorization: `Bearer ${token}` } : {}) } });

describe('cosmetics routes', () => {
  it('need a paired phone', async () => {
    const t = setup();
    await t.pair();
    for (const path of ['products/3600551119922', 'search?q=mixa', 'watch']) expect((await t.request(`/api/care/${path}`)).status).toBe(401);
    expect((await t.json('/api/care/check', 'POST', { ingredients: 'AQUA' })).status).toBe(401);
    expect((await t.json('/api/care/better', 'POST', { code: '3600551119922' })).status).toBe(401);
    expect((await post(t, undefined, jpeg(100, 100))).status).toBe(401);
    t.vault.lock();
    expect((await t.request('/api/care/watch')).status).toBe(423);
  });

  it('give the sheet of a scanned product', async () => {
    const t = setup();
    const token = await t.pair();
    const res = await t.request('/api/care/products/3600551119922', { token });
    expect(await res.json()).toMatchObject({
      product: { name: 'Lait de toilette', brand: 'Mixa', image: { key: 'front_fr', rev: 4 }, listImage: { key: 'ingredients_fr', rev: 7 } },
      sheet: { state: 'complete', verdict: 'banned', headline: 'Contains an ingredient banned in the EU.' },
    });
    // No list, no verdict; and a strange photo name is dropped.
    expect(await (await t.request('/api/care/products/3600000000017', { token })).json()).toMatchObject({ product: { image: null }, sheet: { state: 'missing', verdict: null } });
    expect((await t.request('/api/care/products/3017620422003', { token })).status).toBe(404);
    expect((await t.request('/api/care/products/abc', { token })).status).toBe(400);
  });

  it('search by name and brand', async () => {
    const t = setup();
    const token = await t.pair();
    const search = async (q: string) => ((await (await t.request(`/api/care/search?q=${encodeURIComponent(q)}`, { token })).json()) as { products: { code: string }[] }).products?.map((p) => p.code);
    expect(await search('karite')).toEqual(['3600000000017']);
    expect(await search('mix lait')).toEqual(['3600551119922']);
    expect(await search('" OR 1=1 --')).toEqual([]);
    expect((await t.request('/api/care/search?q=', { token })).status).toBe(400);
  });

  it('check a typed list, within limits', async () => {
    const t = setup();
    const token = await t.pair();
    const check = (body: unknown) => t.json('/api/care/check', 'POST', body, { token });
    expect(await (await check({ ingredients: 'AQUA, GLYCERIN, <b>PARFUM</b>' })).json()).toMatchObject({ sheet: { state: 'complete' } });
    expect((await check({ ingredients: 'A'.repeat(10_001) })).status).toBe(400);
    expect((await check({})).status).toBe(400);
  });
});

describe('better products', () => {
  const ask = async (t: World, body: unknown, headers: Record<string, string> = {}) => {
    const token = await t.pair();
    const res = await t.request('/api/care/better', { method: 'POST', body: JSON.stringify(body), token, headers: { 'content-type': 'application/json', ...headers } });
    return [res.status, await res.json()] as [number, CareAlternatives];
  };

  it('are of the same kind, sold in France first', async () => {
    const [status, body] = await ask(setup(), { code: '3600551119922' });
    expect([status, body.none, body.compared]).toEqual([200, null, 3]);
    expect(body.alternatives.map((a) => a.code)).toEqual(['3600000000024', '3600000000031']);
    expect(body.alternatives[0]).toEqual({
      code: '3600000000024', name: 'Lait corps doux', brand: 'Marque A', score: 100, label: 'excellent', local: true,
      image: { key: 'front_fr', rev: 3 }, reason: 'Without BUTYLPHENYL METHYLPROPIONAL',
    });
  });

  it('answer in the language of the phone, also from kept scores', async () => {
    const [, body] = await ask(setup(), { code: '3600551119922' }, { 'accept-language': 'fr' });
    expect(body.alternatives[0]?.reason).toBe('Sans BUTYLPHENYL METHYLPROPIONAL');
  });

  it('start from my own list when I send it', async () => {
    const [, body] = await ask(setup(), { code: '3600551119922', ingredients: 'AQUA, GLYCERIN, CETEARYL ALCOHOL, DIMETHICONE, PANTHENOL' });
    expect([body.none, body.alternatives]).toEqual(['already_good', []]);
    // No list in the database, but I typed it.
    const [, typed] = await ask(setup(), { code: '3600000000017', ingredients: 'AQUA, GLYCERIN, PARFUM, DIMETHICONE, BUTYLPARABEN' });
    expect(typed.alternatives.map((a) => a.code)).toEqual(['3600000000048']);
  });

  it('say why there is none', async () => {
    expect((await ask(setup(), { code: '3600000000017' }))[1]).toEqual({ alternatives: [], compared: 0, none: 'no_score' });
    expect((await ask(setup(), { code: '20000000', ingredients: 'AQUA, GLYCERIN, PARFUM, DIMETHICONE, BUTYLPARABEN' }))[1].none).toBe('no_kind');
    expect((await ask(setup(), { code: 'abc' }))[0]).toBe(400);
  });

  it('do without a database built before kinds existed', async () => {
    const t = setup(undefined, { kinds: false });
    expect((await ask(t, { code: '3600551119922' }))[1]).toEqual({ alternatives: [], compared: 0, none: 'no_kind' });
  });
});

describe('photo of a list', () => {
  const score = () => 0;
  const read: PhotoReader = () => Promise.resolve({ ok: true, text: 'AQUA, GLYCERIN' });

  it('returns the text, and nothing else is stored', async () => {
    const t = setup(undefined, { readPhoto: read });
    const token = await t.pair();
    // Larger than the 256 KB allowed elsewhere.
    const res = await post(t, token, jpeg(2000, 1500, 600_000));
    expect([res.status, await res.json()]).toEqual([200, { text: 'AQUA, GLYCERIN' }]);
    expect((await post(t, token, jpeg(2000, 1500, MAX_PHOTO_BYTES))).status).toBe(413);
  });

  it('keeps the reading with the most ingredients', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mizan-ocr-'));
    const program = join(dir, 'reader');
    writeFileSync(program, '#!/bin/sh\ncat > /dev/null\ncase "$*" in *thresholding*) echo "AQUA, GLYCERIN";; *) echo "A9UA";; esac\n', { mode: 0o755 });
    expect(await photoReader(program, { score: (text) => text.split(',').length })(jpeg(100, 100))).toEqual({ ok: true, text: 'AQUA, GLYCERIN' });
  });

  it('is limited to ten a minute', async () => {
    const t = setup(undefined, { readPhoto: read });
    const token = await t.pair();
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await post(t, token, jpeg(100, 100))).status);
    expect(codes.slice(9)).toEqual([200, 429]);
  });

  it('says when the server has no reader', async () => {
    const t = setup();
    const token = await t.pair();
    expect((await post(t, token, jpeg(100, 100))).status).toBe(501);
  });

  it('only hands plain JPEG of a sane size to the program', async () => {
    expect(jpegSize(jpeg(1200, 800))).toEqual({ width: 1200, height: 800 });
    const reader = photoReader('/bin/cat', { score });
    const bad = [new Uint8Array(), new TextEncoder().encode('<svg/>'), new Uint8Array([0x89, 0x50, 0x4e, 0x47]), jpeg(30_000, 30_000), jpeg(10, 10), jpeg(100, 100).slice(0, 12), new Uint8Array(MAX_PHOTO_BYTES + 1)];
    for (const photo of bad) expect(await reader(photo)).toEqual({ ok: false, reason: 'bad_photo' });
  });

  it('kills a slow program, takes one photo at a time, and reports a missing one', async () => {
    expect(await photoReader('/nonexistent/tesseract', { score })(jpeg(100, 100))).toEqual({ ok: false, reason: 'no_reader' });
    // `yes` never stops by itself: stopped by the output limit or the clock.
    const reader = photoReader('/usr/bin/yes', { score, timeoutMs: 300 });
    const first = reader(jpeg(100, 100));
    expect(await reader(jpeg(100, 100))).toEqual({ ok: false, reason: 'busy' });
    expect(await first).toEqual({ ok: false, reason: 'unreadable' });
  });
});

it('the watch looks at the shelf stored in the vault', async () => {
  const t = setup();
  const token = await t.pair();
  const res = await t.request('/api/care/watch', { token });
  expect(await res.json()).toMatchObject({ on: false, alerts: [], readings: [], sources: expect.arrayContaining([expect.objectContaining({ id: 'sccs' })]) as unknown[] });
});

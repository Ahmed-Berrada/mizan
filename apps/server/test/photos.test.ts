import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { cleanJpeg, readPhoto } from '../src/photos';
import { writeSnapshot } from '../src/snapshots';
import { PASS, setup } from './helpers';

const segment = (marker: number, body: Buffer | string) => {
  const b = Buffer.from(body as string, 'latin1');
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(b.length + 2, 2);
  return Buffer.concat([head, b]);
};
const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);
const frame = (w = 900, h = 1200) => segment(0xc0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]));
const scan = (data = 'pixels') => Buffer.concat([segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from(data), Buffer.from([0xff, 0x00, 7, 0xff, 0xd0, 9])]);
const EXIF = segment(0xe1, 'Exif\0\0GPS 48.85 2.35');
const jpeg = (data?: string) => Buffer.concat([SOI, segment(0xe0, 'JFIF\0'), EXIF, segment(0xe2, 'ICC_PROFILE\0colours'), segment(0xe2, 'MPF\0'), segment(0xfe, 'comment'), frame(), scan(data), EOI]);

describe('cleanJpeg', () => {
  it('keeps the picture and its colours, drops metadata and whatever follows the end', () => {
    const clean = cleanJpeg(Buffer.concat([jpeg(), jpeg()])) as Buffer;
    expect(clean).toEqual(Buffer.concat([SOI, segment(0xe0, 'JFIF\0'), segment(0xe2, 'ICC_PROFILE\0colours'), frame(), scan(), EOI]));
    expect(cleanJpeg(clean)).toEqual(clean);
  });

  it('judges the content, not the name', () => {
    const bad = [
      Buffer.from('<html><script>alert(1)</script></html>'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]),
      Buffer.alloc(0),
      SOI,
      jpeg().subarray(0, -2), // cut
      Buffer.concat([SOI, scan(), EOI]), // no size
      Buffer.concat([SOI, frame(), EOI]), // no picture
      Buffer.concat([SOI, frame(9000, 10), scan(), EOI]),
      Buffer.concat([SOI, Buffer.from([0xff, 0xe1, 0xff, 0xff]), EOI]),
      Buffer.concat([SOI, Buffer.from('hello'), jpeg()]),
    ];
    for (const b of bad) expect(cleanJpeg(b)).toBeNull();
  });
});

async function paired() {
  const t = setup();
  const token = await t.pair();
  const put = (id: string, body: Buffer = jpeg()) => t.request(`/api/photos/${id}`, { method: 'PUT', body: new Uint8Array(body), token, headers: { 'content-type': 'image/jpeg' } });
  const remove = (id: string) => t.request(`/api/photos/${id}`, { method: 'DELETE', token });
  const forget = (id: string) => t.json('/api/events', 'POST', { events: [{ id: randomUUID(), type: 'body_photo_delete', occurredAt: new Date().toISOString(), payload: { photoId: id } }] }, { token });
  return { ...t, token, put, remove, forget, dataDir: join(t.dir, 'data') };
}

const holds = (t: Awaited<ReturnType<typeof paired>>, name: string, id: string) => {
  const db = t.vault.openCopy(join(t.dataDir, 'snapshots', name));
  try {
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    return readPhoto(db, id) !== null;
  } finally {
    db.close();
  }
};
const snapshots = (t: { dataDir: string }) => readdirSync(join(t.dataDir, 'snapshots')).filter((f) => f.endsWith('.db')).sort();

describe('photos', () => {
  it('saves, reads back without metadata and without caching, never overwrites', async () => {
    const t = await paired();
    const id = randomUUID();
    expect((await t.put(id)).status).toBe(201);
    expect((await t.put(id)).status).toBe(201);
    expect((await t.put(id, jpeg('another'))).status).toBe(409);
    const res = await t.request(`/api/photos/${id}`, { token: t.token });
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(cleanJpeg(jpeg()));
  });

  it('needs a paired phone, an open vault, a real picture and a reasonable size', async () => {
    const t = await paired();
    const id = randomUUID();
    await t.put(id);
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const body = method === 'PUT' ? { body: new Uint8Array(jpeg()) } : {};
      expect((await t.request(`/api/photos/${id}`, { method, ...body })).status).toBe(401);
      expect((await t.request(`/api/photos/${id}`, { method, ...body, token: t.token, login: 'other@example.com' })).status).toBe(403);
    }
    expect((await t.put(randomUUID(), Buffer.from('<svg/>'))).status).toBe(400);
    expect((await t.put('..%2Fx')).status).toBe(400);
    expect((await t.put(randomUUID(), Buffer.alloc(3 * 1024 * 1024 + 1))).status).toBe(413);
    // Bigger than an ordinary request, still fine.
    expect((await t.put(randomUUID(), jpeg('p'.repeat(600_000)))).status).toBe(201);
    t.vault.lock();
    expect((await t.request(`/api/photos/${id}`, { token: t.token })).status).toBe(423);
  });

  it('is encrypted on disk', async () => {
    const t = await paired();
    await t.put(randomUUID(), jpeg('SECRET-PIXELS'.repeat(500)));
    writeSnapshot(t.vault, t.dataDir);
    for (const f of ['mizan.db', 'mizan.db-wal', join('snapshots', snapshots(t)[0] as string)]) expect(readFileSync(join(t.dataDir, f)).includes('SECRET-PIXELS')).toBe(false);
  });

  it('deleting removes it from the database and from every snapshot, and it cannot come back', async () => {
    const t = await paired();
    const [gone, kept] = [randomUUID(), randomUUID()];
    writeSnapshot(t.vault, t.dataDir, new Date(Date.now() - 3000));
    await t.put(gone, jpeg('g'.repeat(400_000)));
    await t.put(kept);
    expect(writeSnapshot(t.vault, t.dataDir, new Date(Date.now() - 2000))).not.toBeNull();
    const withPhoto = snapshots(t).at(-1) as string;
    const before = statSync(join(t.dataDir, 'snapshots', withPhoto)).size;
    expect(holds(t, withPhoto, gone)).toBe(true);

    expect((await t.forget(gone)).status).toBe(200);
    expect((await t.request(`/api/photos/${gone}`, { token: t.token })).status).toBe(404);
    expect(holds(t, withPhoto, gone)).toBe(false);
    expect(holds(t, withPhoto, kept)).toBe(true);
    expect(before - statSync(join(t.dataDir, 'snapshots', withPhoto)).size).toBeGreaterThan(390_000);
    expect((await t.put(gone)).status).toBe(409);
    expect((await t.remove(gone)).status).toBe(404);
    expect((await t.remove(kept)).status).toBe(200);
    expect(holds(t, withPhoto, kept)).toBe(false);
  });

  it('a damaged snapshot does not keep the photo in the others', async () => {
    const t = await paired();
    const id = randomUUID();
    await t.put(id);
    // Oldest, so it comes first; every other snapshot holds the photo.
    writeSnapshot(t.vault, t.dataDir, new Date(Date.now() - 3000));
    const [damaged = ''] = snapshots(t);
    await t.put(randomUUID());
    writeSnapshot(t.vault, t.dataDir, new Date(Date.now() - 2000));
    writeFileSync(join(t.dataDir, 'snapshots', damaged), 'not a database at all'.repeat(400));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const res = await t.remove(id);
      expect([res.status, await res.json()]).toEqual([200, { ok: true, unreadableSnapshots: 1 }]);
      expect(String(log.mock.calls[0]?.[0])).toContain(damaged);
    } finally {
      log.mockRestore();
    }
    expect(snapshots(t)).toHaveLength(2);
    expect(holds(t, snapshots(t)[1] as string, id)).toBe(false);
    expect(readdirSync(join(t.dataDir, 'snapshots')).filter((f) => f.includes('.tmp'))).toEqual([]);
  });

  it('a snapshot put back does not bring deleted photos back for long', async () => {
    const t = await paired();
    const id = randomUUID();
    await t.put(id);
    writeSnapshot(t.vault, t.dataDir);
    const [name] = snapshots(t);
    mkdirSync(join(t.dir, 'elsewhere'));
    const copy = join(t.dir, 'elsewhere', 'copy.db');
    copyFileSync(join(t.dataDir, 'snapshots', name as string), copy);
    t.vault.lock();
    copyFileSync(copy, join(t.dataDir, 'mizan.db'));
    await t.json('/api/unlock', 'POST', { passphrase: PASS });
    expect(readPhoto(t.vault.database, id)).not.toBeNull();
    // The phone sends its history again after a restore, deletions included.
    const { token } = (await (await t.json('/api/devices', 'POST', { passphrase: PASS, name: 'phone' })).json()) as { token: string };
    await t.json('/api/events', 'POST', { events: [{ id: randomUUID(), type: 'body_photo_delete', occurredAt: new Date().toISOString(), payload: { photoId: id } }] }, { token });
    expect(readPhoto(t.vault.database, id)).toBeNull();
  });
});

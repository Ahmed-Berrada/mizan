import { describe, expect, it, vi } from 'vitest';

import { MAX_SPEECH_BYTES, samplesOf, speechReader } from '../src/speech';
import { setup } from './helpers';

const second = new Uint8Array(32_000);
const answering = (status: number, body: unknown) => vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));

describe('speechReader', () => {
  it('sends the sound and cleans the text', async () => {
    const fetchImpl = answering(200, { text: ' 200 g de\u0000poulet ' });
    expect(await speechReader('http://speech', fetchImpl)(second)).toEqual({ ok: true, text: '200 g de poulet' });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('http://speech/transcribe');
  });

  it('refuses a sound that is too short, too long or cut', async () => {
    const fetchImpl = answering(200, { text: 'x' });
    for (const size of [0, 100, 32_001, MAX_SPEECH_BYTES + 2]) {
      expect(await speechReader('http://speech', fetchImpl)(new Uint8Array(size))).toEqual({ ok: false, reason: 'bad_sound' });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('says why there is no text', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await speechReader('')(second)).toEqual({ ok: false, reason: 'no_reader' });
    expect(await speechReader('http://s', answering(503, {}))(second)).toEqual({ ok: false, reason: 'busy' });
    expect(await speechReader('http://s', answering(200, {}))(second)).toEqual({ ok: false, reason: 'no_reader' });
    expect(await speechReader('http://s', () => Promise.reject(new Error('down')))(second)).toEqual({ ok: false, reason: 'no_reader' });
  });

  it('reads little-endian samples', () => {
    expect([...samplesOf(new Uint8Array([0, 0x40, 0, 0x80]))]).toEqual([0.5, -1]);
  });
});

describe('POST /api/speech', () => {
  it('needs a paired phone, and a body of a sane size', async () => {
    const readSpeech = vi.fn(() => Promise.resolve({ ok: true as const, text: 'une banane' }));
    const s = setup(undefined, { readSpeech });
    const token = await s.pair();
    const send = (body: Uint8Array<ArrayBuffer>, extra = {}) => s.request('/api/speech', { method: 'POST', body, ...extra });
    expect((await send(second)).status).toBe(401);
    expect((await send(new Uint8Array(MAX_SPEECH_BYTES + 2), { token })).status).toBe(413);
    expect(readSpeech).not.toHaveBeenCalled();
    // More than the 256 KB of the other routes.
    const res = await send(new Uint8Array(1_000_000), { token });
    expect([res.status, await res.json()]).toEqual([200, { text: 'une banane' }]);
  });
});

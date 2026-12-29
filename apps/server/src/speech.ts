/**
 * Dictated meals. The phone sends plain sound (16-bit, 16 kHz, one channel) and a second container
 * without network nor data turns it into text (speech-main.ts). Nothing is written to disk.
 */

export const SPEECH_RATE = 16_000;
const MAX_SECONDS = 60;
export const MAX_SPEECH_BYTES = SPEECH_RATE * 2 * (MAX_SECONDS + 2);
const MIN_BYTES = SPEECH_RATE * 2 * 0.2;
const TIMEOUT_MS = 40_000;
const MAX_TEXT = 1000;

export type SpeechResult = { ok: true; text: string } | { ok: false; reason: 'bad_sound' | 'busy' | 'no_reader' };
export type SpeechReader = (sound: Uint8Array) => Promise<SpeechResult>;

/** Raw samples only: there is no file format to get wrong. */
export const isSound = (sound: Uint8Array): boolean => sound.length >= MIN_BYTES && sound.length <= MAX_SPEECH_BYTES && sound.length % 2 === 0;

/** 16-bit little-endian samples as the recogniser wants them, between -1 and 1. */
export function samplesOf(sound: Uint8Array): Float32Array {
  const view = new DataView(sound.buffer, sound.byteOffset, sound.byteLength);
  return Float32Array.from({ length: sound.byteLength >> 1 }, (_, i) => view.getInt16(i * 2, true) / 32768);
}

/** `url`: the speech container; empty when there is none. */
export function speechReader(url: string, fetchImpl: typeof fetch = fetch): SpeechReader {
  return async (sound) => {
    if (!isSound(sound)) return { ok: false, reason: 'bad_sound' };
    if (!url) return { ok: false, reason: 'no_reader' };
    try {
      const res = await fetchImpl(`${url}/transcribe`, { method: 'POST', body: new Uint8Array(sound), redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 503) return { ok: false, reason: 'busy' };
      if (!res.ok) throw new Error(`the speech container answered ${res.status}`);
      const { text } = (await res.json()) as { text?: unknown };
      if (typeof text !== 'string') throw new Error('the speech container sent no text');
      return { ok: true, text: text.replace(/\p{C}/gu, ' ').trim().slice(0, MAX_TEXT) };
    } catch (error) {
      console.error('speech', error instanceof Error ? error.message : 'failed');
      return { ok: false, reason: 'no_reader' };
    }
  };
}

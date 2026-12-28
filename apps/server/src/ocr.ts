import { execFile } from 'node:child_process';

/**
 * Reads the text of a photo with Tesseract, on this server. The picture is hostile input: only
 * JPEG, small, one at a time, passed through a pipe (never written to disk), no shell, no
 * environment, killed after a few seconds. Nothing is sent outside.
 */

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;
const TIMEOUT_MS = 25_000;
const MAX_TEXT = 10_000;

/** Width and height from the JPEG headers, or null when it isn't a JPEG we accept. */
export function jpegSize(data: Uint8Array): { width: number; height: number } | null {
  if (data[0] !== 0xff || data[1] !== 0xd8) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 2; i + 9 < data.length; ) {
    if (data[i] !== 0xff) return null;
    const marker = data[i + 1] ?? 0;
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    // Baseline, extended or progressive frame.
    if (marker >= 0xc0 && marker <= 0xc2) return { height: view.getUint16(i + 5), width: view.getUint16(i + 7) };
    if (marker === 0xda || marker === 0xd9) return null;
    const length = view.getUint16(i + 2);
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

export type PhotoResult = { ok: true; text: string } | { ok: false; reason: 'bad_photo' | 'busy' | 'no_reader' | 'unreadable' };

export type PhotoReader = (photo: Uint8Array) => Promise<PhotoResult>;

/**
 * Two readings of the same photo, for even and uneven light. On 24 photos of real packs, keeping
 * the one with the most known ingredients found 39% of the names against 33% for one reading.
 */
const PASSES = [
  ['--psm', '6'],
  ['--psm', '6', '-c', 'thresholding_method=2'],
];

export interface ReaderOptions {
  /** How good a text is: the number of ingredients recognised in it. */
  score: (text: string) => number;
  timeoutMs?: number;
}

export function photoReader(command: string, { score, timeoutMs = TIMEOUT_MS }: ReaderOptions): PhotoReader {
  const pass = (photo: Uint8Array, options: string[]) =>
    new Promise<PhotoResult>((resolve) => {
      const child = execFile(
        command,
        ['stdin', 'stdout', '-l', 'eng', ...options],
        { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 256 * 1024, env: { PATH: process.env.PATH ?? '', OMP_THREAD_LIMIT: '1' }, encoding: 'utf8' },
        (error, stdout) => {
          if (!error) return resolve({ ok: true, text: stdout.replace(/[^\P{C}\n]/gu, ' ').trim().slice(0, MAX_TEXT) });
          resolve({ ok: false, reason: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no_reader' : 'unreadable' });
        },
      );
      // A reader that stops early closes the pipe: the callback above reports it.
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(photo);
    });

  let busy = false;
  return async (photo) => {
    const size = photo.length <= MAX_PHOTO_BYTES ? jpegSize(photo) : null;
    if (!size || size.width < 50 || size.height < 50 || size.width * size.height > MAX_PIXELS) return { ok: false, reason: 'bad_photo' };
    if (busy) return { ok: false, reason: 'busy' };
    busy = true;
    try {
      const results = await Promise.all(PASSES.map((options) => pass(photo, options)));
      const texts = results.flatMap((r) => (r.ok ? [{ text: r.text, score: score(r.text) }] : []));
      const best = texts.sort((a, b) => b.score - a.score)[0];
      return best ? { ok: true, text: best.text } : (results[0] ?? { ok: false, reason: 'unreadable' });
    } finally {
      busy = false;
    }
  };
}
